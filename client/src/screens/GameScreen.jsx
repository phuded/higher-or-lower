import {useLayoutEffect, useRef, useState} from "react";
import {ArrowDown, ArrowUp, Check, Coins, RotateCcw, Copy, Crown, Layers, LayoutGrid, ListOrdered, LogOut, Pause, Play, Share2, UserMinus} from "lucide-react";
import {Button} from "../components/button";
import {cn} from "../lib/utils";
import {activePlayers, drinkText, tableName} from "../lib/game";
import {ConnectionPill, PresenceDot, TablePill, InfoTile, ProgressBar, Avatar} from "../components/ui";
import {ResultBadge, DeckStack, CardLane} from "../components/cards";
import {Awards} from "../components/Awards";
import {AlertsCard} from "../components/alerts";

export function GameScreen({game, players, loggedInPlayer, online, recentlyJoined, connection, onCopyInvite, currentBet, maxBet, canPlay, canBet, cardAnimation, cardLane, onBet, onPlay, onBack, onLeave, isOwner, onPause, onContinue, onRemovePlayer, onImBack, onCopyGameLink, onShowScores, onRematch, rematchBusy}) {
  const displayStatus = cardAnimation ? (cardAnimation.revealing ? cardAnimation.status : undefined) : game.status;
  const gameOver = game.cardsLeft === 0;
  const isMyTurn = game.currentPlayerName === loggedInPlayer;
  const paused = Boolean(game.paused) && !gameOver;
  const waiting = !gameOver && !paused && !canPlay && !cardAnimation;
  const cardsPlayed = players.reduce((total, player) => total + (player.stats?.guesses?.length || 0), 0);
  const totalCards = cardsPlayed + (game.cardsLeft || 0);
  const leader = players[0];
  const isOnline = (name) => name === loggedInPlayer || online.includes(name);
  const currentAway = !gameOver && !isMyTurn && connection === "live" && !isOnline(game.currentPlayerName);
  const activePlayers = players.filter((player) => player.active);
  const onlineCount = activePlayers.filter((player) => isOnline(player.name)).length;
  const heading = gameOver ? "Game over" : paused ? "Paused" : isMyTurn ? "Your turn" : `${game.currentPlayerName}'s turn`;
  const cardAreaRef = useRef(null);
  const fit = useFitCards(cardAreaRef);

  return (
    <section className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_320px] lg:gap-6">
      <div className={cn("felt", displayStatus === true && "is-win", displayStatus === false && "is-lose", gameOver && "is-over")}>
        {/* Two rows, each with its own pills, so the result badge gets the width of the top row */}
        <div className="flex items-center justify-between gap-2">
          {/* The result sits here, above the heading, so it never covers a card */}
          <div className="result-line min-w-0 flex-1">
            {!paused && (displayStatus === true || displayStatus === false)
              ? <ResultBadge status={displayStatus} who={cardAnimation ? game.currentPlayerName : game.lastPlayerName} me={loggedInPlayer} />
              : <p className="eyebrow truncate">{tableName(game)}</p>}
          </div>
          <div className="flex shrink-0 items-center gap-2">
            {isOwner && !gameOver && !paused && (
              <button className="table-pill" onClick={onPause} title="Pause the game: everyone rejoins later" aria-label="Pause">
                <Pause size={14} /> <span className="max-[419px]:hidden">Pause</span>
              </button>
            )}
            <ConnectionPill status={connection} />
          </div>
        </div>
        <div className="mt-1 flex items-start justify-between gap-3">
          <div className="min-w-0">
            {/* One line of fixed height, whatever the name: a heading that grew to two lines
                squeezed the cards, so they shrank and grew again every turn */}
            <h1 className={cn("felt-title truncate font-display font-extrabold text-white", headingSize(heading))}>
              {heading}
            </h1>
            <p className={cn("felt-sub mt-1 truncate text-sm text-emerald-100/70", !gameOver && !paused && !waiting && "is-question")}>
              {gameOver
                ? leader ? `${leader.name} takes the crown.` : "That's the deck."
                : paused
                  ? "Play carries on once everyone has rejoined."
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
          <div className="flex shrink-0 gap-2 pt-0.5">
            {/* On narrow phones just the icon and number, so the heading beside them has room */}
            <TablePill icon={<Layers size={14} />} title={`${game.cardsLeft} cards left`} label={gameOver ? "No cards" : <>{game.cardsLeft}<span className="max-[419px]:hidden"> left</span></>} />
            <TablePill icon={<Coins size={14} />} title={`${game.bet} in the pot`} label={<><span className="max-[419px]:hidden">Pot </span>{game.bet}</>} highlight={game.bet > 0} />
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
          {paused ? (
            <PausedLobby
              game={game}
              players={activePlayers}
              loggedInPlayer={loggedInPlayer}
              isOnline={isOnline}
              isOwner={isOwner}
              onContinue={onContinue}
              onRemovePlayer={onRemovePlayer}
              onCopyInvite={onCopyInvite}
              onImBack={onImBack}
            />
          ) : gameOver ? (
            <div className="game-over">
              <div className="grid grid-cols-2 gap-2">
                <Button onClick={onRematch} disabled={rematchBusy}>
                  <RotateCcw size={16} /> {game.rematchId && game.rematchBy !== loggedInPlayer ? "Join rematch" : "Rematch"}
                </Button>
                <Button variant="secondary" onClick={onShowScores}><ListOrdered size={16} /> Scores</Button>
              </div>
              <Awards game={game} players={players} />
            </div>
          ) : (
            <div className="flex items-center gap-[calc(var(--fit-card-width,8rem)*0.18)]">
              {fit.showDeck && <DeckStack count={game.cardsLeft} />}
              <CardLane game={game} cardLane={cardLane} cardAnimation={cardAnimation} />
            </div>
          )}
        </div>

        {!gameOver && !paused && (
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
            <span className="flex items-center gap-2 text-xs text-emerald-100/60">
              {onlineCount} of {activePlayers.length} here
              <button className="table-pill" onClick={onCopyGameLink} title="Copy the link to send friends"><Share2 size={12} /> Invite</button>
            </span>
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
                      {!player.active ? "left the game" : paused ? (player.back ? "back" : "not back yet") : recentlyJoined.includes(player.name) ? <span className="font-semibold text-emerald-300">just joined</span> : isOnline(player.name) ? "here" : "away"}
                      {" · "}{stats.numCorrectGuesses || 0} right · {drinkText(stats.totalDrank || 0, game.drinkType)}
                    </span>
                  </span>
                  {isTurn && <span className="turn-dot" aria-label="Current turn" />}
                </li>
              );
            })}
          </ul>
        </div>

        <div className="glass grid gap-3 p-4">
          <ProgressBar value={totalCards ? 1 - (game.cardsLeft || 0) / totalCards : 1} label={`${game.cardsLeft} ${game.cardsLeft === 1 ? "card" : "cards"} to go`} />
          <div className="grid grid-cols-2 gap-2 text-sm">
            <InfoTile label="Drinking" value={`${game.drinkType}s`} />
            <InfoTile label="Max bet" value={maxBet} />
          </div>
        </div>

        <AlertsCard me={loggedInPlayer} />

        <div className="grid grid-cols-2 gap-2">
          <Button variant="secondary" onClick={onBack}><LayoutGrid size={16} /> Menu</Button>
          <Button variant="destructive" onClick={onLeave}><LogOut size={16} /> Leave</Button>
        </div>
      </aside>
    </section>
  );
}

// While paused: who has come back, and (for the creator) remove or carry on without them
function PausedLobby({game, players, loggedInPlayer, isOnline, isOwner, onContinue, onRemovePlayer, onCopyInvite, onImBack}) {
  const missing = players.filter((player) => !player.back);
  const backCount = players.length - missing.length;
  const meBack = players.find((player) => player.name === loggedInPlayer)?.back;

  return (
    <div className="lobby">
      <div className="flex items-center gap-3">
        <div className="grid size-11 shrink-0 place-items-center rounded-full bg-gold/15 text-gold"><Pause size={22} /></div>
        <div className="min-w-0">
          <p className="font-display text-lg font-bold text-white">
            {missing.length ? `Waiting for ${missing.length} of ${players.length}` : "Everyone's back"}
          </p>
          <p className="text-xs text-emerald-100/70">
            {isOwner
              ? "Anyone missing rejoins from the game link by signing in, or carry on without them."
              : `Each player rejoins by opening the game on their own phone. ${game.owner} can also carry on without anyone missing.`}
          </p>
        </div>
      </div>

      <ul className="grid gap-1.5">
        {players.map((player) => (
          <li key={player.name} className={cn("lobby-row", player.back && "is-back")}>
            <Avatar name={player.name} size="sm" />
            <span className="min-w-0 flex-1">
              <span className="block truncate font-semibold text-white">
                {player.name}{player.name === loggedInPlayer && <span className="ml-1.5 text-xs font-medium text-emerald-100/50">you</span>}
              </span>
              <span className="block text-xs text-emerald-100/60">
                {player.back ? (isOnline(player.name) ? "back at the table" : "back, but away right now") : "not back yet"}
              </span>
            </span>
            {player.back ? (
              <span className="lobby-check" aria-label="Back"><Check size={14} strokeWidth={3} /></span>
            ) : isOwner && player.name !== loggedInPlayer ? (
              <span className="flex gap-1.5">
                <button className="lobby-btn" onClick={() => onCopyInvite(player.name)} aria-label={`Copy ${player.name}'s link`}><Copy size={14} /><span className="hidden sm:inline">Link</span></button>
                <button className="lobby-btn is-danger" onClick={() => onRemovePlayer(player.name)} aria-label={`Remove ${player.name}`}><UserMinus size={14} /><span className="hidden sm:inline">Remove</span></button>
              </span>
            ) : null}
          </li>
        ))}
      </ul>

      {meBack === false && (
        <Button className="w-full" onClick={onImBack}>
          <Check size={16} /> I'm back, ready to play
        </Button>
      )}

      {isOwner && missing.length > 0 && backCount > 0 && (
        <Button className="w-full" onClick={() => onContinue(true)}>
          <Play size={16} /> Continue without {missing.length === 1 ? missing[0].name : `these ${missing.length}`}
        </Button>
      )}
    </div>
  );
}

// Size the cards from the space the table actually has left, in both directions,
// so the card area always fits the screen (phone, iPad, laptop, portrait or landscape).
// Long names get a smaller heading rather than a second line
function headingSize(text) {
  if (text.length > 16) return "text-lg sm:text-2xl";
  if (text.length > 11) return "text-xl sm:text-3xl";
  return "text-2xl sm:text-3xl";
}

export function useFitCards(ref) {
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
