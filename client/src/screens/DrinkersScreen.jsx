import {ArrowDown, ArrowLeft, ArrowRight, ArrowUp, Crown, Loader2, RefreshCw} from "lucide-react";
import {Button} from "../components/button";
import {cn} from "../lib/utils";
import {Empty, Avatar} from "../components/ui";

// Every number but the total is a player's all-time record
const stats = [
  {key: "maxFingers", sort: "Biggest drink", short: "Biggest drink", colour: "text-gold", meaning: "the most drunk in one go"},
  {key: "totalDrinks", sort: "Total drinks", short: "Total drinks", colour: "text-amber-200", meaning: "all drinks added up, since 20 Dec 2026"},
  {key: "maxCorrect", sort: "Best run", short: "Best run", colour: "text-emerald-300", meaning: "right guesses in a row"},
  {key: "maxIncorrect", sort: "Worst run", short: "Worst run", colour: "text-rose-300", meaning: "wrong guesses in a row"}
];

const podiumCaption = {maxFingers: "in one go", totalDrinks: "in total"};

export function DrinkersScreen({state, loading, onSort, onPage, onReload}) {
  const sorts = [...stats.map(({key, sort}) => [key, sort, "desc"]), ["name", "Name", "asc"]];
  const showPodium = state.start === 0 && podiumCaption[state.orderBy] && state.dir === "desc" && state.players.length >= 3;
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

      <div className="grid gap-2">
        <p className="text-sm text-emerald-100/60">Sort by</p>
        <div className="flex flex-wrap gap-2">
          {sorts.map(([key, label, defaultDir]) => (
            <button
              key={key}
              type="button"
              className={cn("sort-chip", state.orderBy === key && "is-active")}
              aria-pressed={state.orderBy === key}
              onClick={() => onSort(key, state.orderBy === key ? (state.dir === "desc" ? "asc" : "desc") : defaultDir)}
            >
              {label}
              {state.orderBy === key && (state.dir === "desc" ? <ArrowDown size={14} /> : <ArrowUp size={14} />)}
            </button>
          ))}
        </div>
      </div>

      <dl className="leaders-key">
        {stats.map(({key, sort, colour, meaning}) => (
          <div key={key}><dt className={colour}>{sort}</dt><dd>{meaning}</dd></div>
        ))}
      </dl>

      {showPodium && (
        <div className="podium">
          {[1, 0, 2].map((index) => {
            const player = state.players[index];
            const value = player[state.orderBy] || 0;
            return (
              <div key={player._id} className={cn("podium-step", `podium-${index + 1}`)}>
                {index === 0 && <Crown className="text-gold" size={28} />}
                <Avatar name={player.name} size={index === 0 ? "xl" : "lg"} ring />
                <p className="mt-2 max-w-full truncate font-semibold text-white">{player.name}</p>
                <p className="font-display text-2xl leading-none font-extrabold text-gold">{value}</p>
                <p className="mb-1 text-xs text-emerald-100/60">{value === 1 ? "drink" : "drinks"} {podiumCaption[state.orderBy]}</p>
                <div className="podium-block">{index + 1}</div>
              </div>
            );
          })}
        </div>
      )}

      <div className="glass overflow-hidden">
        <ul className="divide-y divide-white/5">
          {rows.map((player, index) => (
            <li key={player._id} className="leaders-row">
              <span className="pt-0.5 text-right text-sm font-bold text-emerald-100/50">{firstRank + index}</span>
              <Avatar name={player.name} size="sm" />
              <div className="min-w-0">
                <p className="truncate font-semibold text-white">{player.name}</p>
                <p className="leaders-stats">
                  {stats.map(({key, short, colour}) => (
                    <span key={key} className={cn(state.orderBy === key && "is-sorted")}>
                      {short} <b className={cn(state.orderBy === key ? colour : "text-white")}>{player[key] || 0}</b>
                    </span>
                  ))}
                </p>
              </div>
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
