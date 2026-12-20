import {ArrowLeft, Copy, Crown, ListOrdered, Play, Share2} from "lucide-react";
import {Button} from "../components/button";
import {cn} from "../lib/utils";
import {capitalise, drinkText, tableName} from "../lib/game";
import {BigStat, Avatar} from "../components/ui";

export function ScoresScreen({game, players, selectedPlayer, onSelectPlayer, onCopyLinks, onCopyPlayer, onPlay}) {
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
              <p className="text-emerald-100/60">{stats.guesses?.length || 0} guesses in {tableName(game)}</p>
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
            <BigStat label={`${capitalise(game.drinkType)}s drunk`} value={stats.totalDrank || 0} tone="gold" />
            <BigStat label="Biggest drink" value={stats.fingersDrank || 0} />
            <BigStat label="Best run" value={stats.correctGuessStreak || 0} />
            <BigStat label="Worst run" value={stats.incorrectGuessStreak || 0} />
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
          <h1 className="font-display text-3xl font-extrabold text-white">{tableName(game)}</h1>
        </div>
        <Button variant="secondary" onClick={onCopyLinks}><Share2 size={16} /> Copy game link</Button>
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
                      {stats.numCorrectGuesses || 0}/{stats.guesses?.length || 0} right · {drinkText(stats.totalDrank || 0, game.drinkType)}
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

export function GuessStrip({guesses, compact}) {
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
