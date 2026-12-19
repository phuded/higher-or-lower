import React, {useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState} from "react";
import {createRoot} from "react-dom/client";
import {accessHeaders, inviteLink, ownerToken, saveAccess, seatToken, takeInviteToken} from "./access";
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Beer,
  Check,
  ChevronRight,
  ChevronsUpDown,
  Coins,
  Copy,
  Crown,
  GlassWater,
  Layers,
  LayoutGrid,
  ListOrdered,
  Loader2,
  LogIn,
  LogOut,
  Martini,
  Play,
  Plus,
  RefreshCw,
  Share2,
  Spade,
  Trash2,
  Trophy,
  UserPlus,
  Users,
  Wine,
  X
} from "lucide-react";
import "@fontsource-variable/inter";
import "@fontsource-variable/outfit";
import "./styles.css";
import {Button} from "./components/button";
import {cn} from "./lib/utils";
import {useLiveGame} from "./live";

const drinkOptions = [
  {id: "drink_beer_draught", label: "Draft Beer", value: "finger"},
  {id: "drink_beer_bottle", label: "Bottled Beer", value: "swig"},
  {id: "drink_spirit_mixed", label: "Mixed Spirit", value: "finger"},
  {id: "drink_spirit_pure", label: "Pure Spirit", value: "shot"},
  {id: "drink_wine", label: "Wine", value: "sip"}
];

const defaultOptions = {
  playAsAnyone: false,
  betAnyCard: false,
  removeCards: true,
  limitBetsToOne: false,
  wholePack: false
};

// How long a wrong card stays in view, after it has landed, before the drink pop-up
const WRONG_CARD_PAUSE_MS = 1500;

const initialSetup = {
  playerName: "",
  selectedGameId: "",
  selectedGameName: "",
  mode: "idle",
  gameName: "",
  extraPlayers: [],
  drinkChoice: "drink_beer_draught",
  drinkType: "finger",
  options: defaultOptions
};

function App() {
  const [activeTab, setActiveTab] = useState("game");
  const [setupView, setSetupView] = useState("form");
  const [setup, setSetup] = useState(initialSetup);
  const [game, setGame] = useState(null);
  const [showMenu, setShowMenu] = useState(false);
  const [loggedInPlayer, setLoggedInPlayer] = useState("");
  const [currentBet, setCurrentBet] = useState(0);
  const [cardAnimation, setCardAnimation] = useState(null);
  const [cardLane, setCardLane] = useState({left: null, current: null});
  const [players, setPlayers] = useState([]);
  const [games, setGames] = useState([]);
  const [drinkers, setDrinkers] = useState({players: [], total: 0, start: 0, orderBy: "maxFingers", dir: "desc"});
  const [selectedStatsPlayer, setSelectedStatsPlayer] = useState(null);
  const [loading, setLoading] = useState({players: false, games: false, drinkers: false, game: false});
  const [notice, setNotice] = useState(null);
  const [drinkDialog, setDrinkDialog] = useState(null);
  const [online, setOnline] = useState([]);
  const [recentlyJoined, setRecentlyJoined] = useState([]);
  const animationTimersRef = useRef([]);
  const gameRef = useRef(null);
  const meRef = useRef("");
  const latestUpdateRef = useRef(null);
  const onlineRef = useRef(null);
  const noticeIdRef = useRef(0);
  const turnInFlightRef = useRef(false);
  const heldUpdateRef = useRef(null);

  const currentCard = game?.currentCard;
  const currentPlayer = game?.currentPlayerName;
  const isGameActive = Boolean(game);
  const gameOver = game?.cardsLeft === 0;
  // In secured games you can only play from a device that holds your seat
  const hasSeat = Boolean(game) && (!game.secured || Boolean(seatToken(game._id, loggedInPlayer)));
  const canPlay = isGameActive && !gameOver && !cardAnimation && hasSeat && (game.playAsAnyone || currentPlayer === loggedInPlayer);
  const canBet = canPlay && (game.betAnyCard || (currentCard?.value > 5 && currentCard?.value < 11));
  const maxBet = game?.limitBetsToOne ? 1 : 4;

  const sortedGamePlayers = useMemo(() => {
    return [...(game?.players || [])].sort((a, b) => (a.rank || 999) - (b.rank || 999));
  }, [game]);

  const showNotice = useCallback((message, tone = "default", duration = 2600) => {
    const id = ++noticeIdRef.current;
    setNotice({id, message, tone});
    window.setTimeout(() => setNotice((current) => (current?.id === id ? null : current)), duration);
  }, []);

  useEffect(() => {
    gameRef.current = game;
  }, [game]);

  // Apply a game state pushed by the server or fetched on reconnect. Older states are ignored,
  // so a late or repeated message can never roll the table back.
  const applyRemoteGame = useCallback((next) => {
    // While our own move is in flight, hold updates so the next card isn't revealed before it flips
    if (turnInFlightRef.current) {
      if (isNewerGame(next, heldUpdateRef.current?.updatedAt)) heldUpdateRef.current = next;
      return;
    }
    if (!isNewerGame(next, latestUpdateRef.current)) return;
    latestUpdateRef.current = next.updatedAt || latestUpdateRef.current;
    const previous = gameRef.current;
    const me = meRef.current;

    setGame(next);
    gameRef.current = next;
    setCurrentBet(0);
    setCardLane((lane) => {
      if (!next.currentCard) return {left: null, current: null};
      if (!lane.current || sameCard(lane.current, next.currentCard)) {
        return {...lane, current: next.currentCard};
      }
      return {left: lane.current, current: next.currentCard};
    });

    const turnTaken = previous && guessCount(next) > guessCount(previous);
    if (turnTaken && next.status === false && next.fingersToDrink > 0) {
      showNotice(`${previous.currentPlayerName} drinks ${drinkText(next.fingersToDrink, next.drinkType)}.`, "default", 3500);
    } else if (turnTaken && next.cardsLeft > 0 && next.currentPlayerName === me && previous.currentPlayerName !== me) {
      showNotice("Your turn!", "turn", 3000);
      navigator.vibrate?.(120);
    }
  }, [showNotice]);

  const markJoined = useCallback((names) => {
    if (!names.length) return;
    setRecentlyJoined((list) => [...new Set([...list, ...names])]);
    window.setTimeout(() => setRecentlyJoined((list) => list.filter((name) => !names.includes(name))), 6000);
  }, []);

  const exitGame = useCallback(() => {
    live.disconnect();
    setGame(null);
    gameRef.current = null;
    latestUpdateRef.current = null;
    onlineRef.current = null;
    setOnline([]);
    setCardLane({left: null, current: null});
    setShowMenu(false);
    setCurrentBet(0);
    setSetup((state) => ({...state, mode: "new", selectedGameId: "", selectedGameName: ""}));
    history.replaceState({}, "", "/");
  // live is stable enough: connect/disconnect are memoised callbacks
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleLiveMessage = useCallback((data) => {
    const me = meRef.current;
    if (data.deleted) {
      exitGame();
      showNotice("This game was deleted.", "error", 4000);
      return;
    }
    if (data.presence) {
      const before = onlineRef.current;
      onlineRef.current = data.presence;
      setOnline(data.presence);
      // The first list after connecting is just who's already here: only announce arrivals after that
      if (before) {
        const arrived = data.presence.filter((name) => name !== me && !before.includes(name));
        if (arrived.length) {
          showNotice(`${arrived.join(", ")} ${arrived.length === 1 ? "is" : "are"} at the table.`, "join");
          markJoined(arrived);
        }
      }
    }
    if (data.playerUpdates) {
      const added = (data.playerUpdates.added || []).filter((name) => name !== me);
      const removed = (data.playerUpdates.removed || []).filter((name) => name !== me);
      if (added.length) {
        showNotice(`${added.join(", ")} joined the game.`, "join", 3500);
        markJoined(added);
      }
      removed.forEach((name) => showNotice(`${name} left the game.`));
    }
    if (data.game) {
      applyRemoteGame(data.game);
    }
  }, [applyRemoteGame, exitGame, markJoined, showNotice]);

  // After a dropped connection, fetch the game so turns missed while offline show up
  const resync = useCallback(async () => {
    const current = gameRef.current;
    if (!current) return;
    try {
      applyRemoteGame(await api(`/api/games/${current._id}`));
    } catch (error) {
      if (error.status === 404) {
        exitGame();
        showNotice("This game has ended.", "error", 4000);
      }
    }
  }, [applyRemoteGame, exitGame, showNotice]);

  const live = useLiveGame({onMessage: handleLiveMessage, onReconnected: resync});

  const loadPlayers = useCallback(async () => {
    setLoading((state) => ({...state, players: true}));
    try {
      const data = await api("/api/players");
      setPlayers(data.players || []);
    } finally {
      setLoading((state) => ({...state, players: false}));
    }
  }, []);

  const loadGames = useCallback(async () => {
    setLoading((state) => ({...state, games: true}));
    try {
      const data = await api("/api/games?order-by=_id&dir=asc");
      setGames(data.games || []);
    } finally {
      setLoading((state) => ({...state, games: false}));
    }
  }, []);

  const loadDrinkers = useCallback(async (next = {}) => {
    const state = {...drinkers, ...next};
    setLoading((value) => ({...value, drinkers: true}));
    try {
      const data = await api(`/api/players?order-by=${state.orderBy}&dir=${state.dir}&num=15&start=${state.start}`);
      setDrinkers({...state, players: data.players || [], total: data.total || 0});
    } finally {
      setLoading((value) => ({...value, drinkers: false}));
    }
  }, [drinkers]);

  useEffect(() => {
    preload(["/images/drink1.jpg", "/images/drink2.jpg", "/images/drink3.jpg", "/images/drink4.jpg", "/images/drink5.jpg", "/images/drink6.jpg"]);
    const storedPlayer = getCookie("user");
    if (storedPlayer) {
      setSetup((state) => ({...state, playerName: storedPlayer}));
    }

    const parts = window.location.pathname.split("/").filter(Boolean);
    if (parts.length === 1 || parts.length === 2) {
      const [gameId, pathPlayer] = parts;
      const playerName = pathPlayer || storedPlayer;
      if (playerName) {
        takeInviteToken(gameId, playerName.toLowerCase());
        void resumeGame(gameId, playerName);
      } else {
        history.replaceState({}, "", "/");
      }
    }
  }, []);

  useEffect(() => {
    if (activeTab === "drinkers" && drinkers.players.length === 0 && !loading.drinkers) {
      void loadDrinkers({start: 0, orderBy: "maxFingers", dir: "desc"});
    }
  }, [activeTab, drinkers.players.length, loadDrinkers, loading.drinkers]);

  useEffect(() => {
    return () => {
      animationTimersRef.current.forEach(window.clearTimeout);
    };
  }, []);

  async function resumeGame(gameId, playerName) {
    try {
      const [loadedGame] = await Promise.all([
        api(`/api/games/${gameId}`),
        api(`/api/players/${playerName.toLowerCase()}`)
      ]);
      setSetup((state) => ({
        ...state,
        playerName: playerName.toLowerCase(),
        selectedGameId: gameId,
        selectedGameName: gameLabel(loadedGame),
        mode: "existing"
      }));
      await joinGame(gameId, playerName.toLowerCase());
    } catch {
      history.replaceState({}, "", "/");
    }
  }

  function openPlayerList() {
    setSetupView("players");
    void loadPlayers();
  }

  function openGamePlayerList() {
    setSetupView("gamePlayers");
    void loadPlayers();
  }

  function openGameList() {
    setSetupView("games");
    void loadGames();
  }

  async function createPlayer(event) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const name = String(form.get("name") || "").trim().toLowerCase();
    if (!name || name.includes("player ")) {
      showNotice("Choose a valid username.", "error");
      return;
    }

    try {
      const player = await api("/api/players", {
        method: "POST",
        body: formBody({
          name,
          firstName: form.get("firstName"),
          surname: form.get("surname")
        })
      });
      selectPlayer(player.name);
      setSetupView("form");
      showNotice(`${player.name} created.`, "success");
    } catch {
      showNotice("That username is already in use or invalid.", "error");
    }
  }

  function selectPlayer(name) {
    setCookie(name);
    setSetup((state) => ({...state, playerName: name, extraPlayers: []}));
  }

  function chooseNewGame() {
    setSetup((state) => ({
      ...state,
      mode: "new",
      selectedGameId: "",
      selectedGameName: "",
      gameName: ""
    }));
  }

  function chooseExistingGame(gameToJoin) {
    setSetup((state) => ({
      ...state,
      mode: "existing",
      selectedGameId: gameToJoin._id,
      selectedGameName: gameLabel(gameToJoin),
      extraPlayers: []
    }));
    setSetupView("form");
  }

  async function startGame() {
    if (!setup.playerName) {
      showNotice("Select or create a player first.", "error");
      return;
    }

    setLoading((state) => ({...state, game: true}));
    try {
      if (setup.mode !== "existing") {
        const name = setup.gameName.trim() || new Date().toLocaleString([], {dateStyle: "short", timeStyle: "short"});
        const createdGame = await api("/api/games", {
          method: "POST",
          body: formBody({
            name: name.replace(/'/g, ""),
            owner: setup.playerName,
            players: [setup.playerName, ...setup.extraPlayers],
            drinkType: setup.drinkType,
            playAsAnyone: setup.options.playAsAnyone,
            removeCards: setup.options.removeCards,
            wholePack: setup.options.wholePack,
            betAnyCard: setup.options.betAnyCard,
            limitBetsToOne: setup.options.limitBetsToOne
          })
        });
        saveAccess(createdGame._id, createdGame.access);
        enterGame(createdGame, setup.playerName);
      } else if (setup.selectedGameId) {
        await joinGame(setup.selectedGameId, setup.playerName);
      } else {
        showNotice("Create or select a game first.", "error");
      }
    } finally {
      setLoading((state) => ({...state, game: false}));
    }
  }

  async function joinGame(gameId, playerName) {
    let joinedGame;
    try {
      joinedGame = await api(`/api/games/${gameId}/players`, {
        method: "PUT",
        headers: accessHeaders(gameId, playerName),
        body: formBody({players: [playerName]})
      });
      saveAccess(gameId, joinedGame.access);
    } catch (error) {
      if (error.status !== 409) throw error;
      // Someone is already sitting in this seat on another device: watch, but don't play
      joinedGame = await api(`/api/games/${gameId}`);
      showNotice(`${playerName} is already playing on another device. Ask ${joinedGame.owner} for your invite link.`, "error", 6000);
    }

    enterGame(joinedGame, playerName);
  }

  function enterGame(nextGame, playerName) {
    meRef.current = playerName;
    gameRef.current = nextGame;
    latestUpdateRef.current = nextGame.updatedAt || null;
    onlineRef.current = null;
    setOnline([]);
    setGame(nextGame);
    setCardLane({left: null, current: nextGame.currentCard || null});
    setShowMenu(false);
    setLoggedInPlayer(playerName);
    setCurrentBet(0);
    setSelectedStatsPlayer(null);
    // Watchers without a seat get no live feed (the server would refuse it); they can refresh
    if (!nextGame.secured || seatToken(nextGame._id, playerName)) {
      live.connect(nextGame._id, playerName, seatToken(nextGame._id, playerName));
    } else {
      live.disconnect();
    }
    history.replaceState({}, "", `/${nextGame._id}/${playerName}/`);
    setActiveTab("game");
  }

  async function playTurn(guess) {
    if (!game) return;
    const previousPlayer = game.currentPlayerName;
    const previousCard = game.currentCard;
    const previousLeftCard = cardLane.current && sameCard(cardLane.current, previousCard) ? cardLane.left : null;
    let nextGame;
    turnInFlightRef.current = true;
    heldUpdateRef.current = null;
    try {
      nextGame = await api(`/api/games/${game._id}`, {
        method: "PUT",
        headers: accessHeaders(game._id, loggedInPlayer),
        body: formBody({
          bet: currentBet,
          guess,
          playerName: game.currentPlayerName,
          loggedInPlayerName: loggedInPlayer,
          cardsLeft: game.cardsLeft
        })
      });
    } catch (error) {
      // Usually someone else moved first or the connection blipped: catch up and try again
      turnInFlightRef.current = false;
      showNotice(error.status === 409 ? "Someone else just played. Catching up…" : "That move didn't go through. Catching up…", "error");
      void resync();
      return;
    }
    // Our own move: ignore the copy of it the server also pushes to this device
    latestUpdateRef.current = nextGame.updatedAt || latestUpdateRef.current;

    setCardAnimation({left: previousLeftCard, from: previousCard, to: nextGame.currentCard, status: nextGame.status, revealing: false});
    setCurrentBet(0);

    queueAnimationTimer(() => {
      setCardAnimation((animation) => animation ? {...animation, revealing: true} : animation);
    }, 1800);

    queueAnimationTimer(() => {
      // Someone may already have played the next turn while the card was flipping
      if (!isNewerGame(gameRef.current, nextGame.updatedAt)) {
        setGame(nextGame);
        gameRef.current = nextGame;
        setCardLane({left: previousCard, current: nextGame.currentCard});
      }
      setCardAnimation(null);
      turnInFlightRef.current = false;
      // Apply anything that arrived during the flip and is newer than our move
      const held = heldUpdateRef.current;
      heldUpdateRef.current = null;
      if (held) applyRemoteGame(held);

      if (nextGame.status === false) {
        // Leave the wrong card on screen before the drink pop-up covers it
        queueAnimationTimer(() => {
          setDrinkDialog({
            playerName: previousPlayer,
            amount: nextGame.fingersToDrink,
            type: nextGame.drinkType,
            image: `/images/drink${Math.floor(Math.random() * 6) + 1}.jpg`
          });
        }, WRONG_CARD_PAUSE_MS);
      }
    }, 1800);
  }

  function queueAnimationTimer(callback, delay) {
    const timer = window.setTimeout(() => {
      animationTimersRef.current = animationTimersRef.current.filter((item) => item !== timer);
      callback();
    }, delay);
    animationTimersRef.current.push(timer);
  }

  async function leaveGame() {
    if (!game || !loggedInPlayer) return;
    await api(`/api/games/${game._id}/players`, {
      method: "PUT",
      headers: accessHeaders(game._id, loggedInPlayer),
      body: formBody({playersToRemove: [loggedInPlayer]})
    });
    exitGame();
  }

  async function deleteGame(gameId) {
    try {
      await api(`/api/games/${gameId}`, {method: "DELETE", headers: accessHeaders(gameId)});
    } catch (error) {
      showNotice(error.status === 403 ? "Only the game's creator can delete a game in progress." : "Couldn't delete that game.", "error");
    }
    await loadGames();
  }

  async function copyText(text, label) {
    await navigator.clipboard.writeText(text);
    showNotice(`${label} copied.`, "success");
  }

  const copyBase = window.location.href.split("/").slice(0, -2).join("/");
  const joinLinks = sortedGamePlayers
    .filter((player) => player.name !== loggedInPlayer)
    .map((player) => `${player.name}: ${inviteLink(copyBase, game?._id, player.name)}`)
    .join("\n");

  const tabs = [
    {id: "game", label: "Play", icon: <Spade size={18} />},
    {id: "scores", label: "Scores", icon: <ListOrdered size={18} />},
    {id: "drinkers", label: "Leaders", icon: <Trophy size={18} />}
  ];

  return (
    <div className="app-shell">
      <header className="app-header">
        <div className="app-header-inner mx-auto flex w-full max-w-6xl items-center justify-between gap-4 px-4 py-3 sm:px-6">
          <button className="flex items-center gap-3 text-left" onClick={() => setActiveTab("game")}>
            <Logo />
            <span className="leading-tight">
              <span className="block font-display text-lg font-bold tracking-tight text-white sm:text-xl">Higher <span className="text-gold">or</span> Lower</span>
              <span className="app-subtitle hidden text-xs font-medium text-emerald-100/60 sm:block">The card game for serious drinkers - by Matt Carter</span>
            </span>
          </button>
          <nav className="app-tabs hidden rounded-full border border-white/10 bg-black/20 p-1 md:flex">
            {tabs.map((tab) => (
              <TabButton key={tab.id} active={activeTab === tab.id} onClick={() => setActiveTab(tab.id)} icon={tab.icon}>{tab.label}</TabButton>
            ))}
          </nav>
          {game && (
            <div className="hidden items-center gap-2 rounded-full border border-white/10 bg-black/20 py-1 pr-3 pl-1 text-sm text-emerald-50 sm:flex">
              <Avatar name={loggedInPlayer} size="sm" />
              <span className="font-semibold">{loggedInPlayer}</span>
            </div>
          )}
        </div>
      </header>

      <main className="app-main mx-auto w-full max-w-6xl flex-1 px-4 pt-4 pb-28 sm:px-6 sm:pt-6 md:pb-10">
        {activeTab === "game" && (
          game && !showMenu ? (
            <GameScreen
              game={game}
              players={sortedGamePlayers}
              loggedInPlayer={loggedInPlayer}
              online={online}
              recentlyJoined={recentlyJoined}
              connection={live.status}
              onCopyInvite={(name) => copyText(inviteLink(copyBase, game._id, name), `${name}'s invite link`)}
              currentBet={currentBet}
              maxBet={maxBet}
              canPlay={canPlay}
              canBet={canBet}
              cardAnimation={cardAnimation}
              cardLane={cardLane}
              onBet={setCurrentBet}
              onPlay={playTurn}
              onBack={() => setShowMenu(true)}
              onLeave={leaveGame}
              onShowScores={() => setActiveTab("scores")}
            />
          ) : (
            <SetupScreen
              view={setupView}
              hasActiveGame={Boolean(game)}
              setup={setup}
              players={players}
              games={games}
              loading={loading}
              onView={setSetupView}
              onCreatePlayer={createPlayer}
              onOpenPlayerList={openPlayerList}
              onOpenGameList={openGameList}
              onOpenGamePlayerList={openGamePlayerList}
              onSelectPlayer={selectPlayer}
              onChooseNewGame={chooseNewGame}
              onChooseExistingGame={chooseExistingGame}
              onDeleteGame={deleteGame}
              onSetupChange={setSetup}
              onStart={startGame}
              onCancelMenu={() => setShowMenu(false)}
            />
          )
        )}

        {activeTab === "scores" && (
          <ScoresScreen
            game={game}
            players={sortedGamePlayers}
            selectedPlayer={selectedStatsPlayer}
            onSelectPlayer={setSelectedStatsPlayer}
            onCopyLinks={() => copyText(joinLinks, "Joining links")}
            onCopyPlayer={(name) => copyText(inviteLink(copyBase, game?._id, name), `${name} joining link`)}
            onPlay={() => setActiveTab("game")}
          />
        )}

        {activeTab === "drinkers" && (
          <DrinkersScreen
            state={drinkers}
            loading={loading.drinkers}
            onSort={(orderBy, dir) => loadDrinkers({orderBy, dir, start: 0})}
            onPage={(direction) => loadDrinkers({start: Math.max(0, drinkers.start + direction * 15)})}
            onReload={() => loadDrinkers()}
          />
        )}
      </main>

      <nav className="bottom-nav">
        {tabs.map((tab) => (
          <button key={tab.id} className={cn("bottom-nav-item", activeTab === tab.id && "is-active")} onClick={() => setActiveTab(tab.id)}>
            {tab.icon}
            <span>{tab.label}</span>
          </button>
        ))}
      </nav>

      {notice && <Toast notice={notice} />}
      {drinkDialog && <DrinkDialog details={drinkDialog} onClose={() => setDrinkDialog(null)} />}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Setup                                                               */
/* ------------------------------------------------------------------ */

const drinkIcons = {
  drink_beer_draught: Beer,
  drink_beer_bottle: Beer,
  drink_spirit_mixed: Martini,
  drink_spirit_pure: GlassWater,
  drink_wine: Wine
};

const gameOptions = [
  ["playAsAnyone", "Play as anyone", "Anyone can take any turn"],
  ["betAnyCard", "Bet on any card", "Not just the risky 6 to 10"],
  ["removeCards", "Remove played cards", "No repeats until the deck ends"],
  ["limitBetsToOne", "Limit bets to 1", "Keep it civilised"],
  ["wholePack", "Use the whole pack", "52 cards, a long night"]
];

function SetupScreen(props) {
  const {
    view,
    setup,
    hasActiveGame,
    players,
    games,
    loading,
    onView,
    onCreatePlayer,
    onOpenPlayerList,
    onOpenGameList,
    onOpenGamePlayerList,
    onSelectPlayer,
    onChooseNewGame,
    onChooseExistingGame,
    onDeleteGame,
    onSetupChange,
    onStart,
    onCancelMenu
  } = props;

  if (view === "newPlayer") {
    return (
      <Sheet title="Create player" subtitle="Pick a username up to 8 letters." onBack={() => onView("form")}>
        <form className="grid gap-4" onSubmit={onCreatePlayer}>
          <Field label="Username">
            <input className="input lowercase" name="name" maxLength="8" required autoFocus autoCapitalize="none" autoComplete="off" placeholder="e.g. matt" />
          </Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="First name">
              <input className="input" name="firstName" autoComplete="given-name" />
            </Field>
            <Field label="Surname">
              <input className="input" name="surname" autoComplete="family-name" />
            </Field>
          </div>
          <Button type="submit" size="lg"><Check size={18} /> Create player</Button>
        </form>
      </Sheet>
    );
  }

  if (view === "players") {
    return (
      <Sheet title="Who's playing?" subtitle="Choose your player." onBack={() => onView("form")} loading={loading.players}>
        <div className="grid gap-2 sm:grid-cols-2">
          {players.map((player) => (
            <button
              key={player._id}
              className={cn("list-row", setup.playerName === player.name && "is-selected")}
              onClick={() => { onSelectPlayer(player.name); onView("form"); }}
            >
              <Avatar name={player.name} />
              <PlayerName player={player} />
              {setup.playerName === player.name && <Check className="ml-auto text-gold" size={18} />}
            </button>
          ))}
        </div>
        {!loading.players && players.length === 0 && <Empty>No players yet. Create the first one.</Empty>}
      </Sheet>
    );
  }

  if (view === "games") {
    return (
      <Sheet title="Join a game" subtitle="Pick a table that still has cards." onBack={() => onView("form")} loading={loading.games}>
        <div className="grid gap-2">
          {games.map((game) => {
            const noCards = game.cardsLeft === 0;
            const canDelete = noCards || !game.secured || Boolean(ownerToken(game._id));
            const active = activePlayers(game);
            return (
              <div key={game._id} className={cn("list-row", noCards && "opacity-50")}>
                <button className="flex min-w-0 flex-1 items-center gap-3 text-left" disabled={noCards} onClick={() => onChooseExistingGame(game)}>
                  <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-gold/15 text-gold"><Spade size={18} /></span>
                  <span className="min-w-0">
                    <span className={cn("block truncate font-semibold text-white", noCards && "line-through")}>{game.name}</span>
                    <span className="block truncate text-sm text-emerald-100/60">
                      {game.owner} · {noCards ? "finished" : `${game.cardsLeft} cards left`}{active.length ? ` · ${active.join(", ")}` : ""}
                    </span>
                  </span>
                </button>
                {canDelete && (
                  <Button size="icon" variant="ghost" onClick={() => onDeleteGame(game._id)} aria-label={`Delete ${game.name}`}>
                    <Trash2 size={16} />
                  </Button>
                )}
              </div>
            );
          })}
        </div>
        {!loading.games && games.length === 0 && <Empty>No games yet. Start a new one.</Empty>}
      </Sheet>
    );
  }

  if (view === "gamePlayers") {
    const others = players.filter((player) => player.name !== setup.playerName);
    return (
      <Sheet title="Invite players" subtitle={`${setup.extraPlayers.length} selected`} onBack={() => onView("form")} backLabel="Done" loading={loading.players}>
        <div className="grid gap-2 sm:grid-cols-2">
          {others.map((player) => {
            const checked = setup.extraPlayers.includes(player.name);
            return (
              <label key={player._id} className={cn("list-row cursor-pointer", checked && "is-selected")}>
                <input
                  className="sr-only"
                  type="checkbox"
                  checked={checked}
                  onChange={(event) => onSetupChange((state) => ({
                    ...state,
                    extraPlayers: event.target.checked
                      ? [...state.extraPlayers, player.name]
                      : state.extraPlayers.filter((name) => name !== player.name)
                  }))}
                />
                <Avatar name={player.name} />
                <PlayerName player={player} />
                <span className={cn("check-dot ml-auto", checked && "is-checked")}>{checked && <Check size={14} strokeWidth={3} />}</span>
              </label>
            );
          })}
        </div>
        {!loading.players && others.length === 0 && <Empty>No one else to invite yet.</Empty>}
      </Sheet>
    );
  }

  const isNew = setup.mode !== "existing";

  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_380px] lg:items-start">
      <section className="grid gap-4">
        <Hero />

        <SetupCard step={1} title="Player" done={Boolean(setup.playerName)}>
          {setup.playerName ? (
            <div className="flex items-center gap-3">
              <Avatar name={setup.playerName} size="lg" />
              <div className="min-w-0 flex-1">
                <p className="text-sm text-emerald-100/60">Playing as</p>
                <p className="truncate font-display text-xl font-bold text-white">{setup.playerName}</p>
              </div>
              <Button variant="secondary" size="sm" onClick={onOpenPlayerList}>Change</Button>
            </div>
          ) : (
            <p className="text-sm text-emerald-100/70">Create a new player or pick an existing one.</p>
          )}
          <div className="grid grid-cols-2 gap-2">
            <Button variant="secondary" onClick={() => onView("newPlayer")}><UserPlus size={16} /> New player</Button>
            <Button variant="secondary" onClick={onOpenPlayerList}><Users size={16} /> Existing</Button>
          </div>
        </SetupCard>

        <SetupCard step={2} title="Game" done={isNew || Boolean(setup.selectedGameName)}>
          <div className="segmented">
            <button className={cn(isNew && "is-active")} onClick={onChooseNewGame}><Plus size={16} /> New game</button>
            <button className={cn(!isNew && "is-active")} onClick={onOpenGameList}><LogIn size={16} /> Join game</button>
          </div>
          {isNew ? (
            <Field label="Table name">
              <input
                className="input"
                placeholder="Optional, e.g. Friday night"
                value={setup.gameName}
                onChange={(event) => onSetupChange((state) => ({...state, gameName: event.target.value}))}
              />
            </Field>
          ) : (
            <button className="list-row is-selected" onClick={onOpenGameList}>
              <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-gold/15 text-gold"><Spade size={18} /></span>
              <span className="min-w-0 text-left">
                <span className="block text-sm text-emerald-100/60">Joining</span>
                <span className="block truncate font-semibold text-white">{setup.selectedGameName || "Choose a game"}</span>
              </span>
              <ChevronRight className="ml-auto text-emerald-100/50" size={18} />
            </button>
          )}
        </SetupCard>

        {isNew && (
          <>
            <SetupCard step={3} title="Invite players" optional>
              <button className="list-row" onClick={onOpenGamePlayerList}>
                <div className="flex -space-x-2">
                  {setup.extraPlayers.length === 0 && <span className="grid size-9 place-items-center rounded-full border border-dashed border-white/30 text-emerald-100/60"><Plus size={16} /></span>}
                  {setup.extraPlayers.slice(0, 5).map((name) => <Avatar key={name} name={name} ring />)}
                </div>
                <span className="min-w-0 truncate text-left text-sm text-emerald-50">
                  {setup.extraPlayers.length ? setup.extraPlayers.join(", ") : "Choose who's joining you"}
                </span>
                <ChevronRight className="ml-auto shrink-0 text-emerald-100/50" size={18} />
              </button>
            </SetupCard>

            <SetupCard step={4} title="What are you drinking?">
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 xl:grid-cols-5">
                {drinkOptions.map((option) => {
                  const Icon = drinkIcons[option.id] || Beer;
                  const selected = setup.drinkChoice === option.id;
                  return (
                    <label key={option.id} className={cn("drink-tile", selected && "is-selected")}>
                      <input
                        className="sr-only"
                        type="radio"
                        name="drink"
                        checked={selected}
                        onChange={() => onSetupChange((state) => ({...state, drinkChoice: option.id, drinkType: option.value}))}
                      />
                      <Icon size={26} strokeWidth={1.75} />
                      <span className="font-semibold">{option.label}</span>
                      <span className="text-xs opacity-70">by the {option.value}</span>
                    </label>
                  );
                })}
              </div>
            </SetupCard>

            <SetupCard step={5} title="House rules">
              <div className="grid gap-2 sm:grid-cols-2">
                {gameOptions.map(([key, label, hint]) => (
                  <label key={key} className="toggle-row">
                    <span className="min-w-0">
                      <span className="block font-semibold text-white">{label}</span>
                      <span className="block text-xs text-emerald-100/60">{hint}</span>
                    </span>
                    <input
                      className="switch"
                      type="checkbox"
                      role="switch"
                      checked={setup.options[key]}
                      onChange={(event) => onSetupChange((state) => ({
                        ...state,
                        options: {...state.options, [key]: event.target.checked}
                      }))}
                    />
                  </label>
                ))}
              </div>
            </SetupCard>
          </>
        )}
      </section>

      <aside className="glass z-10 grid gap-4 p-5 lg:sticky lg:top-24">
        <div className="hidden lg:block">
          <p className="eyebrow">Ready?</p>
          <h2 className="font-display text-2xl font-bold text-white">{isNew ? "Deal a new table" : "Take a seat"}</h2>
        </div>
        <dl className="hidden gap-2 text-sm lg:grid">
          <SummaryRow label="Player" value={setup.playerName || "Not chosen"} muted={!setup.playerName} />
          <SummaryRow label="Game" value={isNew ? (setup.gameName || "New game") : (setup.selectedGameName || "Not chosen")} muted={!isNew && !setup.selectedGameName} />
          {isNew && <SummaryRow label="Players" value={`${setup.extraPlayers.length + (setup.playerName ? 1 : 0)}`} />}
          {isNew && <SummaryRow label="Drinking" value={drinkOptions.find((option) => option.id === setup.drinkChoice)?.label} />}
        </dl>
        <Button size="lg" className="w-full" disabled={loading.game} onClick={onStart}>
          {loading.game ? <Loader2 className="animate-spin" size={18} /> : <Play size={18} />}
          {isNew ? "Start game" : "Join game"}
        </Button>
        {hasActiveGame && (
          <Button className="w-full" variant="secondary" onClick={onCancelMenu}>
            <ArrowLeft size={16} /> Back to current game
          </Button>
        )}
      </aside>
    </div>
  );
}

function Hero() {
  return (
    <div className="hero">
      <div className="relative z-10 max-w-md sm:w-[calc(100%-14rem)]">
        <p className="eyebrow">Drinking game</p>
        <h1 className="font-display text-3xl leading-[1.05] font-extrabold text-white sm:text-4xl">
          Guess correctly or you must <span className="text-gold">Drink!</span>
        </h1>
        <p className="mt-3 text-sm text-emerald-100/70 sm:text-base">Guess if the next card is higher or lower. Get it wrong and you drink for every card on the table.</p>
      </div>
      <div className="hero-cards" aria-hidden="true">
        <PlayingCard card={{value: 14, suit: "spades"}} className="hero-card hero-card-1" />
        <PlayingCard card={{value: 12, suit: "hearts"}} className="hero-card hero-card-2" />
        <PlayingCard card={{value: 7, suit: "diamonds"}} className="hero-card hero-card-3" />
      </div>
    </div>
  );
}

function SetupCard({step, title, done, optional, children}) {
  return (
    <section className="glass grid gap-4 p-4 sm:p-5">
      <header className="flex items-center gap-3">
        <span className={cn("step-badge", done && "is-done")}>{done ? <Check size={14} strokeWidth={3} /> : step}</span>
        <h2 className="font-display text-lg font-bold text-white">{title}</h2>
        {optional && <span className="ml-auto text-xs font-medium tracking-wide text-emerald-100/50 uppercase">Optional</span>}
      </header>
      {children}
    </section>
  );
}

function SummaryRow({label, value, muted}) {
  return (
    <div className="flex items-center justify-between gap-4 border-b border-white/5 pb-2 last:border-0">
      <dt className="text-emerald-100/60">{label}</dt>
      <dd className={cn("truncate font-semibold", muted ? "text-emerald-100/40" : "text-white")}>{value}</dd>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Game                                                                */
/* ------------------------------------------------------------------ */

function GameScreen({game, players, loggedInPlayer, online, recentlyJoined, connection, onCopyInvite, currentBet, maxBet, canPlay, canBet, cardAnimation, cardLane, onBet, onPlay, onBack, onLeave, onShowScores}) {
  const displayStatus = cardAnimation ? (cardAnimation.revealing ? cardAnimation.status : undefined) : game.status;
  const gameOver = game.cardsLeft === 0;
  const isMyTurn = game.currentPlayerName === loggedInPlayer;
  const waiting = !gameOver && !canPlay && !cardAnimation;
  const cardsPlayed = players.reduce((total, player) => total + (player.stats?.guesses?.length || 0), 0);
  const totalCards = cardsPlayed + (game.cardsLeft || 0);
  const leader = players[0];
  const isOnline = (name) => name === loggedInPlayer || online.includes(name);
  const currentAway = !gameOver && !isMyTurn && connection === "live" && !isOnline(game.currentPlayerName);
  const activePlayers = players.filter((player) => player.active);
  const onlineCount = activePlayers.filter((player) => isOnline(player.name)).length;
  const cardAreaRef = useRef(null);
  const fit = useFitCards(cardAreaRef);

  return (
    <section className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_320px] lg:gap-6">
      <div className={cn("felt", displayStatus === true && "is-win", displayStatus === false && "is-lose")}>
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="eyebrow">{game.name}</p>
            <h1 className="truncate font-display text-2xl font-extrabold text-white sm:text-3xl">
              {gameOver ? "Game over" : isMyTurn ? "Your turn" : `${game.currentPlayerName}'s turn`}
            </h1>
            <p className="felt-sub mt-1 text-sm text-emerald-100/70">
              {gameOver
                ? leader ? `${leader.name} takes the crown.` : "That's the deck."
                : waiting
                  ? currentAway ? `${game.currentPlayerName} isn't at the table right now.` : `Waiting for ${game.currentPlayerName}…`
                  : "Is the next card higher or lower?"}
            </p>
            {waiting && currentAway && (
              <button className="felt-sub mt-2 inline-flex items-center gap-1.5 text-sm font-semibold text-gold hover:underline" onClick={() => onCopyInvite(game.currentPlayerName)}>
                <Share2 size={14} /> Copy {game.currentPlayerName}'s link to send them
              </button>
            )}
          </div>
          <div className="felt-status flex shrink-0 flex-col items-end gap-2">
            <ConnectionPill status={connection} />
            <div className="flex gap-2">
              <TablePill icon={<Layers size={14} />} label={gameOver ? "No cards" : `${game.cardsLeft} left`} />
              <TablePill icon={<Coins size={14} />} label={`Pot ${game.bet}`} highlight={game.bet > 0} />
            </div>
          </div>
        </div>

        <div className="felt-strip mt-4 flex items-center gap-2 lg:hidden">
          <div className="flex -space-x-2">
            {activePlayers.map((player) => (
              <span key={player.name} className={cn("relative rounded-full", recentlyJoined.includes(player.name) && "join-pop")}>
                <Avatar name={player.name} size="sm" ring />
                <PresenceDot online={isOnline(player.name)} turn={!gameOver && player.name === game.currentPlayerName} />
              </span>
            ))}
          </div>
          <span className="text-xs text-emerald-100/70">{onlineCount} of {activePlayers.length} here</span>
        </div>

        <div ref={cardAreaRef} className="felt-cards" style={fit.width ? {"--fit-card-width": `${fit.width}px`} : undefined}>
          <ResultBadge status={displayStatus} />
          {gameOver ? (
            <div className="grid place-items-center gap-4 text-center">
              <div className="grid size-24 place-items-center rounded-full bg-gold/15 text-gold"><Crown size={48} /></div>
              <Button variant="secondary" onClick={onShowScores}><ListOrdered size={16} /> See final scores</Button>
            </div>
          ) : (
            <div className="flex items-center gap-[calc(var(--fit-card-width,8rem)*0.18)]">
              {fit.showDeck && <DeckStack count={game.cardsLeft} />}
              <CardLane game={game} cardLane={cardLane} cardAnimation={cardAnimation} />
            </div>
          )}
        </div>

        {!gameOver && (
          <div className="felt-controls">
            <div className={cn("bet-row", !canBet && "is-disabled")}>
              <span className="text-sm font-semibold text-emerald-50">
                {canBet ? <>Raise the stakes <span className="text-emerald-100/60">· +{currentBet}</span></> : "Bets open on 6 to 10"}
              </span>
              <div className="flex gap-1.5 sm:gap-2">
                {Array.from({length: maxBet + 1}, (_, value) => (
                  <button
                    key={value}
                    className={cn("chip", `chip-${value}`, currentBet === value && "is-active")}
                    disabled={!canBet}
                    onClick={() => onBet(value)}
                    aria-pressed={currentBet === value}
                    aria-label={`Bet ${value}`}
                  >
                    {value}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <button className="guess-btn guess-higher" disabled={!canPlay} onClick={() => onPlay(true)}>
                <ArrowUp size={28} strokeWidth={2.5} />
                <span>Higher</span>
              </button>
              <button className="guess-btn guess-lower" disabled={!canPlay} onClick={() => onPlay(false)}>
                <ArrowDown size={28} strokeWidth={2.5} />
                <span>Lower</span>
              </button>
            </div>
          </div>
        )}
      </div>

      <aside className="grid content-start gap-4">
        <div className="glass p-4">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="font-display text-lg font-bold text-white">Table</h2>
            <span className="text-xs text-emerald-100/60">{onlineCount} of {activePlayers.length} here</span>
          </div>
          <ul className="grid gap-1.5">
            {players.map((player, index) => {
              const stats = player.stats || {};
              const isTurn = !gameOver && player.name === game.currentPlayerName;
              return (
                <li key={player.name} className={cn("seat", isTurn && "is-turn", recentlyJoined.includes(player.name) && "is-new", !player.active && "opacity-40")}>
                  <span className="w-5 text-center text-xs font-bold text-emerald-100/50">{index + 1}</span>
                  <span className="relative">
                    <Avatar name={player.name} size="sm" />
                    {player.active && <PresenceDot online={isOnline(player.name)} />}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center gap-1.5 truncate font-semibold text-white">
                      {player.name}
                      {player.name === loggedInPlayer && <span className="text-xs font-medium text-emerald-100/50">you</span>}
                      {gameOver && index === 0 && <Crown size={14} className="text-gold" />}
                    </span>
                    <span className="block text-xs text-emerald-100/60">
                      {!player.active ? "left the game" : recentlyJoined.includes(player.name) ? <span className="font-semibold text-emerald-300">just joined</span> : isOnline(player.name) ? "here" : "away"}
                      {" · "}{stats.numCorrectGuesses || 0} right · {stats.fingersDrank || 0} {game.drinkType}{stats.fingersDrank === 1 ? "" : "s"}
                    </span>
                  </span>
                  {isTurn && <span className="turn-dot" aria-label="Current turn" />}
                </li>
              );
            })}
          </ul>
        </div>

        <div className="glass grid gap-3 p-4">
          <ProgressBar value={totalCards ? 1 - (game.cardsLeft || 0) / totalCards : 1} label={`${game.cardsLeft} cards to go`} />
          <div className="grid grid-cols-2 gap-2 text-sm">
            <InfoTile label="Drinking" value={`${game.drinkType}s`} />
            <InfoTile label="Max bet" value={maxBet} />
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2">
          <Button variant="secondary" onClick={onBack}><LayoutGrid size={16} /> Menu</Button>
          <Button variant="destructive" onClick={onLeave}><LogOut size={16} /> Leave</Button>
        </div>
      </aside>
    </section>
  );
}

// Size the cards from the space the table actually has left, in both directions,
// so the card area always fits the screen (phone, iPad, laptop, portrait or landscape).
function useFitCards(ref) {
  const [fit, setFit] = useState({width: null, showDeck: false});

  useLayoutEffect(() => {
    const element = ref.current;
    if (!element) return undefined;
    const measure = () => {
      const {width, height} = element.getBoundingClientRect();
      if (!width || !height) return;
      const showDeck = width >= 520;
      // Two cards side by side (previous + current), plus the deck when there's room.
      const byWidth = width / (showDeck ? 3.3 : 2.4);
      // Cards are 5:7; keep room for the bounce when a new card lands.
      const byHeight = (height - 20) / 1.4;
      const next = Math.round(Math.max(56, Math.min(byWidth, byHeight, 210)));
      setFit((current) => (current.width === next && current.showDeck === showDeck ? current : {width: next, showDeck}));
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, [ref]);

  return fit;
}

function ConnectionPill({status}) {
  if (status === "live") {
    return <span className="conn-pill is-live" title="Live: moves appear instantly"><span className="conn-dot" />Live</span>;
  }
  if (status === "idle") return null;
  return (
    <span className="conn-pill is-waiting" role="status">
      <Loader2 size={12} className="animate-spin" />
      {status === "connecting" ? "Connecting…" : "Reconnecting…"}
    </span>
  );
}

function PresenceDot({online, turn}) {
  return (
    <span
      className={cn("presence-dot", online ? "is-online" : "is-away", turn && "is-turn")}
      aria-label={online ? "here" : "away"}
    />
  );
}

function ResultBadge({status}) {
  if (status !== true && status !== false) return null;
  return (
    <div key={String(status)} className={cn("result-badge", status ? "is-win" : "is-lose")}>
      {status ? <><Check size={16} strokeWidth={3} /> Correct!</> : <><X size={16} strokeWidth={3} /> Wrong. Drink!</>}
    </div>
  );
}

function DeckStack({count}) {
  if (!count) return null;
  return (
    <div className="deck-stack" aria-label={`${count} cards in the deck`}>
      <div className="card-back" />
      <div className="card-back" />
      <div className="card-back" />
    </div>
  );
}

function TablePill({icon, label, highlight}) {
  return <span className={cn("table-pill", highlight && "is-highlight")}>{icon}{label}</span>;
}

function InfoTile({label, value}) {
  return (
    <div className="rounded-xl bg-black/20 px-3 py-2">
      <p className="text-xs text-emerald-100/60">{label}</p>
      <p className="font-semibold text-white capitalize">{value}</p>
    </div>
  );
}

function ProgressBar({value, label}) {
  const pct = Math.round(Math.max(0, Math.min(1, value)) * 100);
  return (
    <div>
      <div className="mb-1.5 flex justify-between text-xs text-emerald-100/60"><span>Deck</span><span>{label}</span></div>
      <div className="h-2 overflow-hidden rounded-full bg-black/30">
        <div className="h-full rounded-full bg-linear-to-r from-gold to-amber-300 transition-all duration-700" style={{width: `${pct}%`}} />
      </div>
    </div>
  );
}

function CardLane({game, cardLane, cardAnimation}) {
  if (cardAnimation) {
    const hasLeftCard = Boolean(cardAnimation.left);
    return (
      <div className={cn("card-window", hasLeftCard ? "card-window-pair" : "card-window-first")}>
        <div className={cn("card-track", hasLeftCard ? "card-track-slide" : "card-track-first")}>
          {hasLeftCard && <CardFace card={cardAnimation.left} previous />}
          {cardAnimation.from && <CardFace card={cardAnimation.from} />}
          {cardAnimation.to && <CardFace card={cardAnimation.to} entering revealAfterSlide={hasLeftCard} />}
        </div>
      </div>
    );
  }

  const current = cardLane.current || game.currentCard;
  const cards = cardLane.left ? [cardLane.left, current] : [current].filter(Boolean);

  return (
    <div className={cn("card-window", cards.length > 1 ? "card-window-pair" : "card-window-single")}>
      <div className="card-track">
        {cards.map((card, index) => (
          <CardFace key={`${card.suit}-${card.value}-${index}`} card={card} previous={cards.length > 1 && index === 0} />
        ))}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Scores                                                              */
/* ------------------------------------------------------------------ */

function ScoresScreen({game, players, selectedPlayer, onSelectPlayer, onCopyLinks, onCopyPlayer, onPlay}) {
  if (!game) {
    return (
      <div className="glass grid place-items-center gap-4 px-6 py-16 text-center">
        <div className="grid size-16 place-items-center rounded-full bg-white/5 text-emerald-100/60"><ListOrdered size={28} /></div>
        <div>
          <h1 className="font-display text-2xl font-bold text-white">No game in progress</h1>
          <p className="mt-1 text-emerald-100/60">Start or join a game to see the scoreboard.</p>
        </div>
        <Button onClick={onPlay}><Play size={16} /> Go to the table</Button>
      </div>
    );
  }

  if (selectedPlayer) {
    const stats = selectedPlayer.stats || {};
    const pct = Number(stats.percentageCorrect || 0);
    return (
      <div className="mx-auto grid max-w-2xl gap-4">
        <button className="flex items-center gap-2 text-sm font-semibold text-emerald-100/70 hover:text-white" onClick={() => onSelectPlayer(null)}>
          <ArrowLeft size={16} /> Scoreboard
        </button>
        <div className="glass grid gap-6 p-6">
          <div className="flex items-center gap-4">
            <Avatar name={selectedPlayer.name} size="xl" />
            <div>
              <h1 className="font-display text-3xl font-extrabold text-white">{selectedPlayer.name}</h1>
              <p className="text-emerald-100/60">{stats.guesses?.length || 0} guesses in {game.name}</p>
            </div>
            <div className="ml-auto text-right">
              <p className="font-display text-4xl font-extrabold text-gold">{pct.toFixed(0)}%</p>
              <p className="text-xs text-emerald-100/60">correct</p>
            </div>
          </div>
          <GuessStrip guesses={stats.guesses || []} />
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            <BigStat label="Correct" value={stats.numCorrectGuesses || 0} tone="win" />
            <BigStat label="Wrong" value={stats.numIncorrectGuesses || 0} tone="lose" />
            <BigStat label={`${capitalise(game.drinkType)}s drunk`} value={stats.fingersDrank || 0} tone="gold" />
            <BigStat label="Best streak" value={stats.correctGuessStreak || 0} />
            <BigStat label="Worst streak" value={stats.incorrectGuessStreak || 0} />
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="eyebrow">Scoreboard</p>
          <h1 className="font-display text-3xl font-extrabold text-white">{game.name}</h1>
        </div>
        <Button variant="secondary" onClick={onCopyLinks}><Share2 size={16} /> Copy invite links</Button>
      </div>
      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
        {players.map((player, index) => {
          const stats = player.stats || {};
          return (
            <div key={player.name} className={cn("glass grid gap-3 p-4", !player.active && "opacity-50")}>
              <div className="flex items-center gap-3">
                <span className={cn("rank-badge", index === 0 && "is-first")}>{index === 0 && game.cardsLeft === 0 ? <Crown size={14} /> : index + 1}</span>
                <button className="flex min-w-0 flex-1 items-center gap-3 text-left" onClick={() => onSelectPlayer(player)}>
                  <Avatar name={player.name} />
                  <span className="min-w-0">
                    <span className="block truncate font-semibold text-white">{player.name}</span>
                    <span className="block text-xs text-emerald-100/60">
                      {stats.numCorrectGuesses || 0}/{stats.guesses?.length || 0} right · {stats.fingersDrank || 0} {game.drinkType}s
                    </span>
                  </span>
                </button>
                <Button size="icon" variant="ghost" onClick={() => onCopyPlayer(player.name)} aria-label={`Copy ${player.name} joining link`}>
                  <Copy size={16} />
                </Button>
              </div>
              <GuessStrip guesses={stats.guesses || []} compact />
            </div>
          );
        })}
      </div>
    </div>
  );
}

function GuessStrip({guesses, compact}) {
  if (!guesses.length) return <p className="text-xs text-emerald-100/40">No guesses yet</p>;
  return (
    <div className={cn("flex flex-wrap", compact ? "gap-1" : "gap-1.5")}>
      {guesses.map((correct, index) => (
        <span
          key={index}
          title={`Guess ${index + 1}: ${correct ? "correct" : "wrong"}`}
          className={cn("guess-pip", correct ? "is-win" : "is-lose", compact && "is-compact")}
        >
          {!compact && index + 1}
        </span>
      ))}
    </div>
  );
}

function BigStat({label, value, tone}) {
  return (
    <div className="rounded-2xl bg-black/20 p-4">
      <p className={cn("font-display text-3xl font-extrabold", tone === "win" ? "text-emerald-300" : tone === "lose" ? "text-rose-300" : tone === "gold" ? "text-gold" : "text-white")}>{value}</p>
      <p className="text-xs text-emerald-100/60">{label}</p>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Leaderboard                                                         */
/* ------------------------------------------------------------------ */

function DrinkersScreen({state, loading, onSort, onPage, onReload}) {
  const columns = [
    ["maxFingers", "Drunk", "desc"],
    ["maxCorrect", "Right", "desc"],
    ["maxIncorrect", "Wrong", "desc"],
    ["name", "Name", "asc"]
  ];
  const showPodium = state.start === 0 && state.orderBy === "maxFingers" && state.dir === "desc" && state.players.length >= 3;
  const rows = showPodium ? state.players.slice(3) : state.players;
  const firstRank = showPodium ? 4 : state.start + 1;

  return (
    <div className="grid gap-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="eyebrow">Hall of fame</p>
          <h1 className="font-display text-3xl font-extrabold text-white">Top drinkers</h1>
        </div>
        <Button variant="secondary" size="icon" onClick={onReload} aria-label="Reload"><RefreshCw size={16} className={cn(loading && "animate-spin")} /></Button>
      </div>

      <div className="segmented max-w-md">
        {columns.map(([key, label, defaultDir]) => (
          <button
            key={key}
            className={cn(state.orderBy === key && "is-active")}
            onClick={() => onSort(key, state.orderBy === key ? (state.dir === "desc" ? "asc" : "desc") : defaultDir)}
          >
            {label}
            {state.orderBy === key && (state.dir === "desc" ? <ArrowDown size={14} /> : <ArrowUp size={14} />)}
          </button>
        ))}
      </div>

      {showPodium && (
        <div className="podium">
          {[1, 0, 2].map((index) => {
            const player = state.players[index];
            return (
              <div key={player._id} className={cn("podium-step", `podium-${index + 1}`)}>
                {index === 0 && <Crown className="text-gold" size={28} />}
                <Avatar name={player.name} size={index === 0 ? "xl" : "lg"} ring />
                <p className="mt-2 max-w-full truncate font-semibold text-white">{player.name}</p>
                <p className="font-display text-2xl font-extrabold text-gold">{player.maxFingers}</p>
                <div className="podium-block">{index + 1}</div>
              </div>
            );
          })}
        </div>
      )}

      <div className="glass overflow-hidden">
        <ul className="divide-y divide-white/5">
          {rows.map((player, index) => (
            <li key={player._id} className="flex items-center gap-3 px-4 py-3">
              <span className="w-6 text-right text-sm font-bold text-emerald-100/50">{firstRank + index}</span>
              <Avatar name={player.name} size="sm" />
              <span className="min-w-0 flex-1 truncate font-semibold text-white">{player.name}</span>
              <span className="grid grid-cols-3 gap-3 text-right text-sm tabular-nums sm:gap-6">
                <span className={cn("w-10", state.orderBy === "maxFingers" ? "text-gold" : "text-emerald-100/70")} title="Drunk">{player.maxFingers}</span>
                <span className={cn("w-10", state.orderBy === "maxCorrect" ? "text-emerald-300" : "text-emerald-100/70")} title="Right">{player.maxCorrect}</span>
                <span className={cn("w-10", state.orderBy === "maxIncorrect" ? "text-rose-300" : "text-emerald-100/70")} title="Wrong">{player.maxIncorrect}</span>
              </span>
            </li>
          ))}
        </ul>
        {!loading && state.players.length === 0 && <Empty>No drinkers yet.</Empty>}
        {loading && state.players.length === 0 && <div className="grid place-items-center py-10"><Loader2 className="animate-spin text-emerald-100/60" /></div>}
      </div>

      <div className="flex items-center justify-between gap-2">
        <Button variant="secondary" disabled={state.start === 0} onClick={() => onPage(-1)}><ArrowLeft size={16} /> Prev</Button>
        <span className="text-sm text-emerald-100/60">
          {state.total ? `${state.start + 1}–${Math.min(state.start + 15, state.total)} of ${state.total}` : ""}
        </span>
        <Button variant="secondary" disabled={state.start + 15 >= state.total} onClick={() => onPage(1)}>Next <ArrowRight size={16} /></Button>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Shared bits                                                         */
/* ------------------------------------------------------------------ */

function DrinkDialog({details, onClose}) {
  return (
    <div className="dialog-backdrop" role="dialog" aria-modal="true" aria-labelledby="drink-title">
      <div className="dialog">
        <div className="relative h-48 overflow-hidden sm:h-56">
          <img className="size-full object-cover" src={details.image} alt="" />
          <div className="absolute inset-0 bg-linear-to-t from-[#0b1f17] via-[#0b1f17]/30 to-transparent" />
          <span className="absolute top-4 left-4 inline-flex items-center gap-1.5 rounded-full bg-rose-500 px-3 py-1 text-xs font-bold tracking-wide text-white uppercase">
            <X size={14} strokeWidth={3} /> Wrong call
          </span>
        </div>
        <div className="grid gap-5 p-6 text-center">
          <div>
            <p id="drink-title" className="text-lg text-emerald-100/80"><strong className="text-white">{details.playerName}</strong>, you must drink</p>
            <p className="mt-1 font-display text-5xl font-extrabold text-gold">{details.amount > 0 ? drinkText(details.amount, details.type) : "Drink!"}</p>
          </div>
          <Button size="lg" className="w-full" onClick={onClose} autoFocus><Beer size={18} /> Done drinking</Button>
        </div>
      </div>
    </div>
  );
}

function Sheet({title, subtitle, onBack, backLabel = "Back", loading, children}) {
  return (
    <div className="mx-auto grid max-w-3xl gap-4">
      <div className="flex items-center gap-3">
        <Button size="icon" variant="secondary" onClick={onBack} aria-label={backLabel}><ArrowLeft size={18} /></Button>
        <div className="min-w-0 flex-1">
          <h1 className="font-display text-2xl font-extrabold text-white">{title}</h1>
          {subtitle && <p className="text-sm text-emerald-100/60">{subtitle}</p>}
        </div>
        {backLabel !== "Back" && <Button onClick={onBack}><Check size={16} /> {backLabel}</Button>}
      </div>
      <div className="glass p-3 sm:p-4">
        {loading ? <div className="grid place-items-center py-12"><Loader2 className="animate-spin text-emerald-100/60" /></div> : children}
      </div>
    </div>
  );
}

function Empty({children}) {
  return <p className="px-4 py-10 text-center text-sm text-emerald-100/60">{children}</p>;
}

function Field({label, children}) {
  return <label className="grid gap-1.5 text-sm font-semibold text-emerald-50">{label}{children}</label>;
}

function PlayerName({player}) {
  const fullName = [player.firstName, player.surname].filter(Boolean).join(" ");
  return (
    <span className="min-w-0 text-left">
      <span className="block truncate font-semibold text-white">{player.name}</span>
      {fullName && <span className="block truncate text-xs text-emerald-100/60">{fullName}</span>}
    </span>
  );
}

const avatarHues = [152, 38, 200, 340, 268, 18, 176, 54, 222, 300];

function Avatar({name = "", size = "md", ring}) {
  const hash = [...name].reduce((total, char) => total + char.charCodeAt(0), 0);
  const hue = avatarHues[hash % avatarHues.length];
  return (
    <span
      className={cn("avatar", `avatar-${size}`, ring && "avatar-ring")}
      style={{"--avatar-hue": hue}}
      aria-hidden="true"
    >
      {name.slice(0, 2).toUpperCase()}
    </span>
  );
}

function Logo() {
  return (
    <span className="logo" aria-hidden="true">
      <span className="logo-card logo-card-back" />
      <span className="logo-card logo-card-front"><ChevronsUpDown size={18} strokeWidth={2.75} /></span>
    </span>
  );
}

function TabButton({active, icon, children, ...props}) {
  return (
    <button className={cn("tab", active && "is-active")} {...props}>
      {icon}
      <span>{children}</span>
    </button>
  );
}

const suitSymbols = {hearts: "♥", diamonds: "♦", clubs: "♣", spades: "♠"};
const rankLabels = {11: "J", 12: "Q", 13: "K", 14: "A"};

function PlayingCard({card, className}) {
  const value = Number(card.value);
  const rank = rankLabels[value] || String(value);
  const symbol = suitSymbols[card.suit] || "♠";
  const red = card.suit === "hearts" || card.suit === "diamonds";
  const isFace = value >= 11 && value <= 13;
  return (
    <div className={cn("playing-card", red ? "is-red" : "is-black", className)} role="img" aria-label={`${rankName(value)} of ${card.suit}`}>
      <span className="pc-corner pc-corner-top"><span>{rank}</span><span>{symbol}</span></span>
      <span className={cn("pc-center", isFace && "is-face")}>
        {isFace ? <><span className="pc-face-rank">{rank}</span><span className="pc-face-suit">{symbol}</span></> : symbol}
      </span>
      <span className="pc-corner pc-corner-bottom"><span>{rank}</span><span>{symbol}</span></span>
    </div>
  );
}

function CardFace({card, entering, revealAfterSlide, previous}) {
  return (
    <PlayingCard
      card={card}
      className={cn("card-face", previous && "is-previous", entering && "card-face-entering", revealAfterSlide && "card-face-entering-delayed")}
    />
  );
}

function Toast({notice}) {
  return (
    <div key={notice.id} className={cn("toast", notice.tone === "error" && "is-error", notice.tone === "success" && "is-success", notice.tone === "join" && "is-join", notice.tone === "turn" && "is-turn")} role="status">
      {notice.tone === "error" ? <X size={16} /> : notice.tone === "success" ? <Check size={16} /> : notice.tone === "join" ? <UserPlus size={16} /> : notice.tone === "turn" ? <Spade size={16} /> : <Beer size={16} />}
      {notice.message}
    </div>
  );
}

function rankName(value) {
  return {11: "Jack", 12: "Queen", 13: "King", 14: "Ace"}[value] || String(value);
}

function capitalise(text = "") {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

function api(url, options = {}) {
  return fetch(url, {
    ...options,
    headers: {
      "Content-Type": "application/x-www-form-urlencoded; charset=UTF-8",
      ...(options.headers || {})
    }
  }).then(async (response) => {
    if (!response.ok) {
      const error = new Error(await response.text());
      error.status = response.status;
      throw error;
    }
    if (response.status === 204) return null;
    const text = await response.text();
    return text ? JSON.parse(text) : null;
  });
}

function formBody(data) {
  const body = new URLSearchParams();
  Object.entries(data).forEach(([key, value]) => {
    if (Array.isArray(value)) {
      value.forEach((item) => body.append(`${key}[]`, item));
    } else {
      body.append(key, value);
    }
  });
  return body;
}

function gameLabel(game) {
  return `${game.name} [${game.owner}]`;
}

function activePlayers(game) {
  return (game.players || []).filter((player) => player.active).map((player) => player.name);
}

// True when game a is a newer state than the timestamp "since" (or we can't tell)
function guessCount(game) {
  return (game?.players || []).reduce((total, player) => total + (player.stats?.guesses?.length || 0), 0);
}

function isNewerGame(a, since) {
  if (!a?.updatedAt || !since) return true;
  return new Date(a.updatedAt).getTime() > new Date(since).getTime();
}

function sameCard(a, b) {
  return a?.suit === b?.suit && Number(a?.value) === Number(b?.value);
}

function drinkText(amount, type) {
  return `${amount} ${type}${amount === 1 ? "" : "s"}`;
}

function preload(images) {
  images.forEach((src) => {
    const image = new Image();
    image.src = src;
  });
}

function setCookie(playerName) {
  const expires = new Date(Date.now() + 86400000).toUTCString();
  document.cookie = `user=${playerName};expires=${expires};path=/`;
}

function getCookie(name) {
  return document.cookie.split("; ").find((part) => part.startsWith(`${name}=`))?.split("=")[1];
}

createRoot(document.getElementById("root")).render(<App />);
