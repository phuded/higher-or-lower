import {ArrowDown, ArrowLeft, ArrowRight, ArrowUp, Crown, Loader2, RefreshCw} from "lucide-react";
import {Button} from "../components/button";
import {cn} from "../lib/utils";
import {Empty, Avatar} from "../components/ui";

export function DrinkersScreen({state, loading, onSort, onPage, onReload}) {
  // Every number is a player's all-time record, not a running total
  const columns = [
    ["maxFingers", "Drinks", "desc"],
    ["maxCorrect", "Best run", "desc"],
    ["maxIncorrect", "Worst run", "desc"],
    ["name", "Name", "asc"]
  ];
  const stats = [
    ["maxFingers", "Drinks", "text-gold"],
    ["maxCorrect", "Best run", "text-emerald-300"],
    ["maxIncorrect", "Worst run", "text-rose-300"]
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

      <dl className="leaders-key">
        <div><dt className="text-gold">Drinks</dt><dd>the most drunk in one go</dd></div>
        <div><dt className="text-emerald-300">Best run</dt><dd>right guesses in a row</dd></div>
        <div><dt className="text-rose-300">Worst run</dt><dd>wrong guesses in a row</dd></div>
      </dl>

      {showPodium && (
        <div className="podium">
          {[1, 0, 2].map((index) => {
            const player = state.players[index];
            return (
              <div key={player._id} className={cn("podium-step", `podium-${index + 1}`)}>
                {index === 0 && <Crown className="text-gold" size={28} />}
                <Avatar name={player.name} size={index === 0 ? "xl" : "lg"} ring />
                <p className="mt-2 max-w-full truncate font-semibold text-white">{player.name}</p>
                <p className="font-display text-2xl leading-none font-extrabold text-gold">{player.maxFingers}</p>
                <p className="mb-1 text-xs text-emerald-100/60">{player.maxFingers === 1 ? "drink" : "drinks"}</p>
                <div className="podium-block">{index + 1}</div>
              </div>
            );
          })}
        </div>
      )}

      <div className="glass leaders-table overflow-hidden">
        {rows.length > 0 && (
          <div className="leaders-row leaders-head" aria-hidden="true">
            <span className="text-right">#</span>
            <span>Player</span>
            {stats.map(([key, label, colour]) => <span key={key} className={cn("text-center", state.orderBy === key && colour)}>{label}</span>)}
          </div>
        )}
        <ul className="divide-y divide-white/5">
          {rows.map((player, index) => (
            <li key={player._id} className="leaders-row">
              <span className="text-right text-sm font-bold text-emerald-100/50">{firstRank + index}</span>
              <span className="flex min-w-0 items-center gap-2">
                <Avatar name={player.name} size="sm" />
                <span className="min-w-0 truncate font-semibold text-white">{player.name}</span>
              </span>
              {stats.map(([key, label, colour]) => (
                <span key={key} className={cn("text-center tabular-nums", state.orderBy === key ? cn(colour, "font-bold") : "text-emerald-100/70")}>
                  <span className="sr-only">{label} </span>{player[key]}
                </span>
              ))}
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
