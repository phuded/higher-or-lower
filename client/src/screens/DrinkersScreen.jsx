import {ArrowDown, ArrowLeft, ArrowRight, ArrowUp, Crown, Loader2, RefreshCw} from "lucide-react";
import {Button} from "../components/button";
import {cn} from "../lib/utils";
import {Empty, Avatar} from "../components/ui";

export function DrinkersScreen({state, loading, onSort, onPage, onReload}) {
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
