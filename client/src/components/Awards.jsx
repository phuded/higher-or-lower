import {Crown, Flame, Gift, Target, Beer, Skull, GlassWater} from "lucide-react";
import {drinkText} from "../lib/game";

// End-of-game awards, from this game's stats. Each goes to the top player for it (ties share).
export function gameAwards(game, players) {
  const played = players.filter((player) => (player.stats?.guesses?.length || 0) > 0);
  const unit = game.drinkType;
  const top = (value, {min = 1, lowest = false} = {}) => {
    const scored = played.map((player) => ({name: player.name, value: value(player.stats || {})})).filter((entry) => entry.value != null && (lowest || entry.value >= min));
    if (!scored.length) return null;
    const best = lowest ? Math.min(...scored.map((entry) => entry.value)) : Math.max(...scored.map((entry) => entry.value));
    return {names: scored.filter((entry) => entry.value === best).map((entry) => entry.name), value: best};
  };
  const awards = [];
  const add = (key, title, icon, winner, describe) => {
    if (winner) awards.push({key, title, icon, names: winner.names, detail: describe(winner.value)});
  };

  add("champ", "Champion", Crown, players[0] && played.length ? {names: [players[0].name], value: players[0].stats?.numCorrectGuesses || 0} : null, (value) => `${value} right`);
  add("sharp", "Sharpest", Target, top((stats) => (stats.guesses?.length >= 3 ? Number(stats.percentageCorrect) : null), {min: 0}), (value) => `${Math.round(value)}% right`);
  add("run", "Best run", Flame, top((stats) => stats.correctGuessStreak, {min: 2}), (value) => `${value} right in a row`);
  add("total", "Most drinks", Beer, top((stats) => stats.totalDrank || 0), (value) => `${drinkText(value, unit)} in total`);
  add("biggest", "Biggest drink", GlassWater, top((stats) => stats.fingersDrank || 0, {min: 2}), (value) => `${drinkText(value, unit)} in one go`);
  add("worst", "Worst run", Skull, top((stats) => stats.incorrectGuessStreak, {min: 2}), (value) => `${value} wrong in a row`);
  add("generous", "Most generous", Gift, top((stats) => stats.drinksGiven || 0), (value) => `handed out ${drinkText(value, unit)}`);
  return awards;
}

export function Awards({game, players}) {
  const awards = gameAwards(game, players);
  if (!awards.length) return null;
  return (
    <ul className="awards">
      {awards.map(({key, title, icon: Icon, names, detail}) => (
        <li key={key} className="award">
          <span className="award-icon"><Icon size={18} /></span>
          <span className="min-w-0 flex-1">
            <span className="block truncate text-xs font-semibold tracking-wide text-emerald-100/60 uppercase">{title}</span>
            <span className="block truncate text-sm">
              <b className="font-semibold text-white">{names.join(" & ")}</b>
              <span className="text-emerald-100/70"> · {detail}</span>
            </span>
          </span>
        </li>
      ))}
    </ul>
  );
}
