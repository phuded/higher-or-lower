import {useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState} from "react";
import {ListOrdered, LogIn, Play, Spade, Trophy, Volume2, VolumeX} from "lucide-react";
import {accessHeaders, gameLink, inviteLink, ownerToken, playerToken, rememberSeat, rememberedSeat, saveAccess, saveSignIn, seatToken, signedInPlayer, signOut, takeInviteToken} from "./access";
import {cn} from "./lib/utils";
import {isMuted, setMuted, sounds, subscribeToMute} from "./lib/sounds";
import {keepAlertsWith} from "./lib/alerts";
import {useLiveGame} from "./live";
import {api, formBody} from "./lib/api";
import {CARD_FLIP_MS, WRONG_CARD_PAUSE_MS, initialSetup, gameLabel, tableName, yourTurnElsewhere, guessCount, isNewerGame, sameCard, drinkText, preload, setCookie, getCookie} from "./lib/game";
import {Avatar, Logo, TabButton, Toast} from "./components/ui";
import {PlayerSheet} from "./components/PlayerSheet";
import {DrinkDialog} from "./components/DrinkDialog";
import {HandoutDialog} from "./components/HandoutDialog";
import {Button} from "./components/button";
import {SetupScreen} from "./screens/SetupScreen";
import {GameScreen} from "./screens/GameScreen";
import {ScoresScreen} from "./screens/ScoresScreen";
import {DrinkersScreen} from "./screens/DrinkersScreen";

export function App() {
  const [activeTab, setActiveTab] = useState("game");
  const [setupView, setSetupView] = useState("form");
  const [setup, setSetup] = useState(initialSetup);
  const [game, setGame] = useState(null);
  const [showMenu, setShowMenu] = useState(false);
  const [loggedInPlayer, setLoggedInPlayer] = useState("");
  // The sign-in / change-player pop-up from the top bar
  const [signInOpen, setSignInOpen] = useState(false);
  const [currentBet, setCurrentBet] = useState(0);
  const [cardAnimation, setCardAnimation] = useState(null);
  // Signed in as an admin (the server decides): can delete any game
  const [isAdmin, setIsAdmin] = useState(false);
  // Opened a game link for a player who isn't signed in here: rejoin once they sign in
  const pendingRejoinRef = useRef(null);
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
  const [muted, setMutedState] = useState(isMuted);
  const [rematchBusy, setRematchBusy] = useState(false);
  // The last handed-out drink this device has already shown
  const handoutSeenRef = useRef(null);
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
  const canPlay = isGameActive && !gameOver && !game.paused && !cardAnimation && hasSeat && (game.playAsAnyone || currentPlayer === loggedInPlayer);
  // The creator's device holds the owner token (games from before tokens: the named owner)
  // The owner runs the table: signed in as them (the owner changes if they leave), or holding
  // the owner token from the device that made the game
  const isGameOwner = Boolean(game) && game.owner === loggedInPlayer && (!game.secured || Boolean(ownerToken(game._id) || playerToken(loggedInPlayer)));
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

  useEffect(() => subscribeToMute(setMutedState), []);

  // Drinks this player earned and hasn't handed out yet (shown once the card has landed)
  const myHandout = hasSeat ? (game?.pendingHandouts || []).find((handout) => handout.from === loggedInPlayer) : null;
  const handoutKey = myHandout ? `${game._id}|${myHandout.amount}` : "";
  useEffect(() => {
    if (handoutKey) sounds.reward();
  }, [handoutKey]);

  // Someone handed out drinks: the drinker gets the pop-up, everyone else a note
  useEffect(() => {
    const handout = game?.lastHandout;
    // Wait for a card that's still turning over; then show it
    if (!handout?.at || handout.at === handoutSeenRef.current || cardAnimation) return;
    const first = handoutSeenRef.current === null;
    handoutSeenRef.current = handout.at;
    if (first || handout.from === loggedInPlayer) return;
    if (handout.to === loggedInPlayer) {
      sounds.drink();
      setDrinkDialog({
        playerName: loggedInPlayer,
        from: handout.from,
        amount: handout.amount,
        type: game.drinkType,
        image: `/images/drink${Math.floor(Math.random() * 6) + 1}.jpg`
      });
    } else {
      showNotice(`${handout.from} makes ${handout.to} drink ${drinkText(handout.amount, game.drinkType)}.`, "default", 4000);
    }
  }, [game, loggedInPlayer, cardAnimation, showNotice]);

  // A new screen (another tab, the menu, a different table) opens at the top. Without
  // this, starting or joining a game from low down the menu kept that scroll position and
  // opened the table scrolled to the bottom, with the cards and buttons off screen.
  const screenKey = `${activeTab}|${showMenu ? "menu" : game?._id || "setup"}`;
  useLayoutEffect(() => {
    window.scrollTo(0, 0);
  }, [screenKey]);

  // Apply a game state pushed by the server or fetched on reconnect. Older states are ignored,
  // so a late or repeated message can never roll the table back.
  const applyRemoteGame = useCallback((next) => {
    // A late update from the table we just left (say, the old game after a rematch) isn't for this screen
    if (next?._id && gameRef.current?._id && next._id !== gameRef.current._id) return;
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

    if (previous && !previous.paused && next.paused) {
      showNotice(next.owner === me ? "Game paused. Everyone rejoins from their own link." : `${next.owner} paused the game. Open it again when you're ready to play.`, "default", 5000);
      return;
    }
    if (previous?.paused && !next.paused) {
      // Taken out by "continue without them": that notice is already showing
      if (next.players.find((player) => player.name === me)?.active === false) return;
      showNotice("Everyone's back. Game on!", "turn", 3500);
      sounds.turn();
      return;
    }

    const turnTaken = previous && guessCount(next) > guessCount(previous);
    const drinks = turnTaken && next.status === false
      ? `${previous.currentPlayerName} drinks${next.fingersToDrink > 0 ? ` ${drinkText(next.fingersToDrink, next.drinkType)}` : ""}.`
      : null;
    if (turnTaken) {
      sounds.flip();
      window.setTimeout(next.status === false ? sounds.wrong : sounds.right, 150);
    }
    // "Your turn" also when the player before you got it wrong: that's when it's easiest to miss
    if (turnTaken && next.cardsLeft > 0 && next.currentPlayerName === me && previous.currentPlayerName !== me) {
      showNotice(drinks ? `${drinks} Your turn!` : "Your turn!", "turn", drinks ? 4000 : 3000);
      window.setTimeout(sounds.turn, 700);
    } else if (drinks) {
      showNotice(drinks, "default", 3500);
    }
    if (next.rematchId && !previous?.rematchId && next.rematchBy !== me) {
      showNotice(`${next.rematchBy} started a rematch. Tap Join to play again.`, "turn", 5000);
      sounds.turn();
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
      // The creator left: the next player at the table now runs it
      const newOwner = data.game?.owner;
      const oldOwner = gameRef.current?.owner;
      if (newOwner && oldOwner && newOwner !== oldOwner) {
        showNotice(`${oldOwner} left. ${newOwner === me ? "You're" : `${newOwner} is`} in charge of the table now.`, newOwner === me ? "turn" : "default", 5000);
      }
      if ((data.playerUpdates.removed || []).includes(me)) {
        showNotice("You've been taken out of this game. Open your link again to rejoin.", "error", 6000);
      }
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
      const data = await api("/api/games?order-by=updatedAt&dir=desc");
      const next = data.games || [];
      setGames((current) => (JSON.stringify(current) === JSON.stringify(next) ? current : next));
    } finally {
      setLoading((state) => ({...state, games: false}));
    }
  }, []);

  // Keep the games list fresh: on the start screen it's the list of tables; during a game
  // it tells you when it's your turn at another table
  const onStartScreen = !game || showMenu;
  useEffect(() => {
    void loadGames();
    const timer = setInterval(() => {
      if (document.visibilityState === "visible") void loadGames();
    }, 15000);
    return () => clearInterval(timer);
  }, [onStartScreen, game?._id, loadGames]);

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
    // Signed in on this device already? (name + PIN, remembered)
    const me = signedInPlayer();
    const storedPlayer = me?.name || getCookie("user");
    if (me) {
      api("/api/session", {headers: {"X-Player-Token": me.token}})
        .then((who) => setIsAdmin(Boolean(who?.admin && who.name === me.name)))
        .catch(() => setIsAdmin(false));
    }
    if (me) {
      setSetup((state) => ({...state, playerName: me.name}));
    } else if (storedPlayer) {
      setSetup((state) => ({...state, signInName: storedPlayer}));
    }
    void loadPlayers();

    // A game link: /<game>/ (or an old /<game>/<name>/). You always play as yourself:
    // whoever is signed in here, or the seat this device holds. A name in the link only
    // counts with that seat's invite token (?k=), never on its own.
    const parts = window.location.pathname.split("/").filter(Boolean);
    if (parts.length === 1 || parts.length === 2) {
      const gameId = parts[0];
      const pathPlayer = (parts[1] || "").toLowerCase();
      const invited = pathPlayer && takeInviteToken(gameId, pathPlayer);
      const playerName = invited ? pathPlayer
        : pathPlayer && seatToken(gameId, pathPlayer) ? pathPlayer
          : me?.name || rememberedSeat(gameId);
      if (playerName) {
        void resumeGame(gameId, playerName);
      } else {
        // Not signed in: ask who they are, then join as them
        pendingRejoinRef.current = {gameId, playerName: null};
        history.replaceState({}, "", "/");
        setSignInOpen(true);
        showNotice("Sign in with your name and PIN to join the game.", "default", 6000);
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
      const loadedGame = await api(`/api/games/${gameId}`);
      setSetup((state) => ({
        ...state,
        selectedGameId: gameId,
        selectedGameName: gameLabel(loadedGame),
        mode: "existing"
      }));
      await joinGame(gameId, playerName.toLowerCase());
    } catch {
      history.replaceState({}, "", "/");
    }
  }

  function openGamePlayerList() {
    setSetupView("gamePlayers");
    void loadPlayers();
  }

  function openGameList() {
    setSetupView("games");
    void loadGames();
  }

  // One step for everyone: a new name signs up with that PIN, an existing name needs its PIN.
  // Returns an error message to show by the form, or null.
  async function signIn(rawName, pin) {
    const name = rawName.trim().toLowerCase();
    let result;
    try {
      result = await api("/api/session", {method: "POST", body: formBody({name, pin})});
    } catch (error) {
      try {
        return JSON.parse(error.message).error || "Couldn't sign in. Try again.";
      } catch {
        return "Couldn't sign in. Try again.";
      }
    }

    saveSignIn(result.player.name, result.token);
    void keepAlertsWith(result.player.name, result.token);
    setIsAdmin(Boolean(result.admin));
    selectPlayer(result.player.name);
    void loadPlayers();
    showNotice(
      result.created ? `Welcome, ${result.player.name}! Remember your PIN for next time.`
        : result.pinSet ? `PIN set. You're ${result.player.name}.`
          : `Signed in as ${result.player.name}.`,
      "success"
    );

    // Came here to rejoin a game as this player
    const pending = pendingRejoinRef.current;
    pendingRejoinRef.current = null;
    if (pending && (!pending.playerName || pending.playerName === result.player.name)) {
      try {
        await joinGame(pending.gameId, result.player.name);
      } catch {
        showNotice("Couldn't rejoin that game.", "error");
      }
    } else if (game && result.player.name !== loggedInPlayer) {
      // Changed player mid-game: carry on at this table as them if they're in it
      const atTable = (game.players || []).some((player) => player.name === result.player.name);
      if (atTable) {
        try {
          await joinGame(game._id, result.player.name);
        } catch {
          setShowMenu(true);
        }
      } else {
        setShowMenu(true);
      }
    }
    return null;
  }

  // The header: back to the menu (games list, new game), from anywhere. A game in progress
  // stays one tap away ("Back to current game").
  function goToMenu() {
    setActiveTab("game");
    setSetupView("form");
    if (game) setShowMenu(true);
    window.scrollTo({top: 0, behavior: "smooth"});
  }

  function switchPlayer() {
    signOut();
    setIsAdmin(false);
    setSetup((state) => ({...state, playerName: "", signInName: "", extraPlayers: []}));
    // Signed out: back to the menu rather than sitting in a game as nobody
    if (game) setShowMenu(true);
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

  // One tap from the games list: rejoin your seat, or take a new one. Not signed in on
  // this phone yet? Sign in first and it carries straight on into the game.
  async function playGame(gameToJoin) {
    if (game && game._id === gameToJoin._id) {
      setShowMenu(false);
      return;
    }
    const me = signedInPlayer();
    if (!me || !playerToken(me.name)) {
      pendingRejoinRef.current = {gameId: gameToJoin._id, playerName: null};
      setSetup((state) => ({...state, playerName: "", signInName: state.signInName || ""}));
      setSignInOpen(true);
      showNotice(`Sign in with your name and PIN to join ${tableName(gameToJoin)}.`, "default", 6000);
      return;
    }
    setLoading((state) => ({...state, game: true, joining: gameToJoin._id}));
    try {
      await joinGame(gameToJoin._id, me.name);
    } catch (error) {
      showNotice(error.data?.over ? `${tableName(gameToJoin)} has finished.` : "Couldn't join that game.", "error");
      void loadGames();
    } finally {
      setLoading((state) => ({...state, game: false, joining: null}));
    }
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
    if (!setup.playerName || !playerToken(setup.playerName)) {
      // Not signed in on this device yet: show the sign-in step with their name ready
      setSetup((state) => ({...state, playerName: "", signInName: state.playerName || state.signInName || ""}));
      setSignInOpen(true);
      return;
    }

    setLoading((state) => ({...state, game: true}));
    try {
      if (setup.mode !== "existing") {
        const name = setup.gameName.trim() || `${setup.playerName}'s table`;
        const createdGame = await api("/api/games", {
          method: "POST",
          headers: {"X-Player-Token": playerToken(setup.playerName)},
          body: formBody({
            name,
            owner: setup.playerName,
            players: [setup.playerName, ...setup.extraPlayers],
            drinkType: setup.drinkType,
            playAsAnyone: setup.options.playAsAnyone,
            removeCards: setup.options.removeCards,
            wholePack: setup.options.wholePack,
            betAnyCard: setup.options.betAnyCard,
            limitBetsToOne: setup.options.limitBetsToOne,
            giveDrinks: setup.options.giveDrinks !== false,
            acesLow: setup.options.acesLow === true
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
      if (error.status !== 409 && error.status !== 401) throw error;
      const me = signedInPlayer();
      if (me && me.name !== playerName) {
        // That seat isn't ours: join as ourselves instead
        return joinGame(gameId, me.name);
      }
      // Not provably anyone on this device: ask who they are, then join as them
      pendingRejoinRef.current = {gameId, playerName: null};
      signOut();
      setSetup((state) => ({...state, playerName: "", signInName: ""}));
      setActiveTab("game");
      setShowMenu(false);
      history.replaceState({}, "", "/");
      setSignInOpen(true);
      showNotice("Sign in with your name and PIN to join the game.", "default", 6000);
      return;
    }

    enterGame(joinedGame, playerName);
  }

  function enterGame(nextGame, playerName) {
    meRef.current = playerName;
    gameRef.current = nextGame;
    latestUpdateRef.current = nextGame.updatedAt || null;
    onlineRef.current = null;
    // Handouts from before you sat down aren't news
    handoutSeenRef.current = nextGame.lastHandout?.at || "";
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
    // No name in the address: sharing it must never hand someone your seat
    rememberSeat(nextGame._id, playerName);
    history.replaceState({}, "", `/${nextGame._id}/`);
    setActiveTab("game");
  }

  async function playTurn(guess) {
    if (!game) return;
    const previousPlayer = game.currentPlayerName;
    const previousCard = game.currentCard;
    // With nothing in the pot or bet, the pop-up just says "Drink!" (it still counts as one)
    const staked = (game.bet || 0) + currentBet;
    const previousLeftCard = cardLane.current && sameCard(cardLane.current, previousCard) ? cardLane.left : null;
    const shownCard = game.currentCard;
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
          cardsLeft: game.cardsLeft,
          // The card this screen is showing: the server only scores a guess against that card
          seenCard: shownCard ? `${shownCard.value}-${shownCard.suit}` : ""
        })
      });
    } catch (error) {
      // Usually someone else moved first or the connection blipped: catch up and try again
      turnInFlightRef.current = false;
      showNotice(
        error.data?.cardChanged ? "Your screen was showing an old card, so that guess didn't count. Here's the real one: guess again."
          : error.status === 409 ? "Someone else just played. Catching up…" : "That move didn't go through. Catching up…",
        "error", error.data?.cardChanged ? 6000 : undefined);
      void resync();
      return;
    }
    // Our own move: ignore the copy of it the server also pushes to this device
    latestUpdateRef.current = nextGame.updatedAt || latestUpdateRef.current;

    setCardAnimation({left: previousLeftCard, from: previousCard, to: nextGame.currentCard, status: nextGame.status, revealing: false});
    setCurrentBet(0);
    sounds.flip();

    queueAnimationTimer(() => {
      setCardAnimation((animation) => animation ? {...animation, revealing: true} : animation);
      if (nextGame.status === false) sounds.wrong();
      else sounds.right();
    }, CARD_FLIP_MS);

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
          sounds.drink();
          setDrinkDialog({
            playerName: previousPlayer,
            amount: staked > 0 ? nextGame.fingersToDrink : 0,
            type: nextGame.drinkType,
            image: `/images/drink${Math.floor(Math.random() * 6) + 1}.jpg`
          });
        }, WRONG_CARD_PAUSE_MS);
      }
    }, CARD_FLIP_MS);
  }

  function queueAnimationTimer(callback, delay) {
    const timer = window.setTimeout(() => {
      animationTimersRef.current = animationTimersRef.current.filter((item) => item !== timer);
      callback();
    }, delay);
    animationTimersRef.current.push(timer);
  }

  async function giveHandout(to) {
    if (!game || !to) return;
    try {
      const next = await api(`/api/games/${game._id}/handout`, {
        method: "PUT",
        headers: accessHeaders(game._id, loggedInPlayer),
        body: formBody({from: loggedInPlayer, to})
      });
      handoutSeenRef.current = next.lastHandout?.at || handoutSeenRef.current;
      applyRemoteGame(next);
      showNotice(`${to} drinks ${drinkText(next.lastHandout?.amount || 0, next.drinkType)}. Cheers!`, "success", 3500);
    } catch (error) {
      showNotice(error.status === 400 ? `${to} isn't at the table any more. Pick someone else.` : "Couldn't hand those out. Try again.", "error");
      void resync();
    }
  }

  // Same players, same house rules, a fresh deck. The first to tap starts it; the rest join it.
  async function rematch() {
    if (!game || rematchBusy) return;
    setRematchBusy(true);
    try {
      const result = await api(`/api/games/${game._id}/rematch`, {
        method: "POST",
        headers: accessHeaders(game._id, loggedInPlayer),
        body: formBody({player: loggedInPlayer})
      });
      if (result.created) {
        saveAccess(result.game._id, result.game.access);
        enterGame(result.game, loggedInPlayer);
        showNotice("Rematch! Everyone else gets a Join button.", "success", 3500);
      } else {
        await joinGame(result.rematchId, loggedInPlayer);
      }
    } catch (error) {
      showNotice(error.status === 403 ? "Sign in as yourself to play the rematch." : "Couldn't start the rematch. Try again.", "error");
    } finally {
      setRematchBusy(false);
    }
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

  // Creator only: pause, carry on, carry on without whoever isn't back, or remove one player
  async function setPaused(paused, withoutMissing = false) {
    if (!game) return;
    try {
      const next = await api(`/api/games/${game._id}/pause`, {
        method: "PUT",
        headers: accessHeaders(game._id, loggedInPlayer),
        body: formBody({paused, withoutMissing})
      });
      applyRemoteGame(next);
    } catch (error) {
      showNotice(error.status === 409 ? "Still waiting for players to come back." : "Couldn't change that. Try again.", "error");
    }
  }

  // Rejoining a paused game marks you as back (the server resumes once everyone is)
  async function imBack() {
    if (!game || !loggedInPlayer) return;
    try {
      const next = await api(`/api/games/${game._id}/players`, {
        method: "PUT",
        headers: accessHeaders(game._id, loggedInPlayer),
        body: formBody({players: [loggedInPlayer]})
      });
      applyRemoteGame(next);
    } catch {
      showNotice("Couldn't reach the game. Try again.", "error");
    }
  }

  async function removePlayer(name) {
    if (!game) return;
    try {
      const next = await api(`/api/games/${game._id}/players`, {
        method: "PUT",
        headers: accessHeaders(game._id, loggedInPlayer),
        body: formBody({playersToRemove: [name]})
      });
      applyRemoteGame(next);
      showNotice(`${name} is out of the game. Their scores stay on the board.`, "default", 3500);
    } catch {
      showNotice(`Couldn't remove ${name}.`, "error");
    }
  }

  async function deleteGame(gameId) {
    const target = games.find((item) => item._id === gameId);
    if (target && target.cardsLeft > 0 && !window.confirm(`Delete ${tableName(target)}? Everyone at the table is sent back to the start, and it can't be undone.`)) {
      return;
    }
    try {
      await api(`/api/games/${gameId}`, {method: "DELETE", headers: accessHeaders(gameId, signedInPlayer()?.name)});
      showNotice(`${target ? tableName(target) : "That game"} deleted.`, "default", 3000);
    } catch (error) {
      showNotice(error.status === 403 ? "Only the game's creator can delete a game in progress." : "Couldn't delete that game.", "error");
    }
    await loadGames();
  }

  async function copyText(text, label) {
    await navigator.clipboard.writeText(text);
    showNotice(`${label} copied.`, "success");
  }

  const turnElsewhere = game ? yourTurnElsewhere(games, loggedInPlayer, game._id) : null;
  const copyBase = `${window.location.origin}/${game?._id}`;
  // One link for everyone: each friend opens it and signs in as themselves
  const shareGameLink = () => copyText(`Join my Higher or Lower game: ${gameLink(window.location.origin, game._id)}\nSign in with your name and a 4-digit PIN.`, "Game link");
  const tabs = [
    {id: "game", label: "Play", icon: <Spade size={18} />},
    {id: "scores", label: "Scores", icon: <ListOrdered size={18} />},
    {id: "drinkers", label: "Leaders", icon: <Trophy size={18} />}
  ];

  return (
    <div className="app-shell">
      <header className="app-header">
        <div className="app-header-inner mx-auto flex w-full max-w-6xl items-center justify-between gap-2 px-4 py-3 sm:gap-4 sm:px-6">
          <button className="flex min-w-0 items-center gap-2.5 text-left sm:gap-3" onClick={goToMenu} aria-label="Back to the menu">
            <Logo />
            <span className="leading-tight">
              <span className="block font-display text-lg font-bold tracking-tight whitespace-nowrap text-white sm:text-xl">Higher <span className="text-gold">or</span> Lower</span>
              {/* Always one line: in full where it fits beside the tabs (they show from md up),
                  just the credit in between, so a tablet still says who made it */}
              <span className="app-subtitle hidden text-xs font-medium whitespace-nowrap text-emerald-100/60 sm:block">
                <span className="md:hidden xl:inline">The card game for serious drinkers - </span>by Matt Carter
              </span>
            </span>
          </button>
          <nav className="app-tabs hidden rounded-full border border-white/10 bg-black/20 p-1 md:flex">
            {tabs.map((tab) => (
              <TabButton key={tab.id} active={activeTab === tab.id} onClick={() => setActiveTab(tab.id)} icon={tab.icon}>{tab.label}</TabButton>
            ))}
          </nav>
          <div className="flex min-w-0 shrink-0 items-center gap-2">
            {(() => {
              // In a game you're whoever holds the seat; on the menu, whoever is signed in
              const shown = (game && !showMenu && loggedInPlayer) || setup.playerName;
              return shown ? (
                <button type="button" className="player-button" onClick={() => setSignInOpen(true)} aria-label={`Playing as ${shown}: change player`} title="Change player">
                  <Avatar name={shown} size="sm" />
                  <span className="truncate">{shown}</span>
                </button>
              ) : (
                <button type="button" className="player-button is-signed-out" onClick={() => setSignInOpen(true)}>
                  <LogIn size={16} /> Sign in
                </button>
              );
            })()}
            <button
              type="button"
              className="sound-toggle"
              onClick={() => {
                setMuted(!muted);
                if (muted) window.setTimeout(sounds.right, 50);
              }}
              aria-pressed={!muted}
              aria-label={muted ? "Sound off: turn on" : "Sound on: mute"}
              title={muted ? "Sound off" : "Sound on"}
            >
              {muted ? <VolumeX size={18} /> : <Volume2 size={18} />}
            </button>
          </div>
        </div>
      </header>

      {signInOpen && (
        <PlayerSheet
          current={setup.playerName}
          initialName={setup.signInName}
          players={players}
          onSignIn={async (name, pin) => {
            const problem = await signIn(name, pin);
            if (!problem) setSignInOpen(false);
            return problem;
          }}
          onSignOut={() => {
            switchPlayer();
          }}
          onClose={() => setSignInOpen(false)}
        />
      )}

      <main className="app-main mx-auto w-full max-w-6xl flex-1 px-4 pt-4 sm:px-6 sm:pt-6 md:pb-10">
        {activeTab === "game" && (
          game && !showMenu ? (
            <>
            {turnElsewhere && (
              <div className="turn-elsewhere" role="status">
                <span className="min-w-0 truncate">Your turn at {tableName(turnElsewhere) === tableName(game) ? "another " : ""}<b>{tableName(turnElsewhere)}</b></span>
                <Button size="sm" onClick={() => playGame(turnElsewhere)}>Go</Button>
              </div>
            )}
            <GameScreen
              game={game}
              players={sortedGamePlayers}
              loggedInPlayer={loggedInPlayer}
              online={online}
              recentlyJoined={recentlyJoined}
              connection={live.status}
              onCopyInvite={(name) => copyText(inviteLink(copyBase, game._id, name), `${name}'s invite link`)}
              onCopyGameLink={shareGameLink}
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
              isOwner={isGameOwner}
              onPause={() => setPaused(true)}
              onContinue={(withoutMissing) => setPaused(false, withoutMissing)}
              onRemovePlayer={removePlayer}
              onImBack={() => imBack()}
              onShowScores={() => setActiveTab("scores")}
              onRematch={rematch}
              rematchBusy={rematchBusy}
            />
            </>
          ) : (
            <SetupScreen
              view={setupView}
              hasActiveGame={Boolean(game)}
              setup={setup}
              players={players}
              games={games}
              loading={loading}
              onView={setSetupView}
              onOpenSignIn={() => setSignInOpen(true)}
              onOpenGameList={openGameList}
              onOpenGamePlayerList={openGamePlayerList}
              onChooseNewGame={chooseNewGame}
              onChooseExistingGame={chooseExistingGame}
              onPlayGame={playGame}
              currentGameId={game?._id}
              onDeleteGame={deleteGame}
              isAdmin={isAdmin}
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
            onCopyLinks={shareGameLink}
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
      {myHandout && !drinkDialog && !cardAnimation && activeTab === "game" && !showMenu && (
        <HandoutDialog handout={myHandout} game={game} me={loggedInPlayer} onGive={giveHandout} />
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Setup                                                               */
/* ------------------------------------------------------------------ */
