import {useState} from "react";
import {Gift} from "lucide-react";
import {Button} from "./button";
import {Avatar} from "./ui";
import {cn} from "../lib/utils";
import {drinkText} from "../lib/game";

// Three right in a row: pick who drinks. Stays up until you choose (it's your reward).
export function HandoutDialog({handout, game, me, onGive}) {
  const [sending, setSending] = useState(null);
  const others = (game.players || []).filter((player) => player.active && player.name !== me);

  async function give(name) {
    setSending(name);
    try {
      await onGive(name);
    } finally {
      setSending(null);
    }
  }

  return (
    <div className="dialog-backdrop" role="dialog" aria-modal="true" aria-labelledby="handout-title">
      <div className="dialog">
        <div className="grid gap-5 p-6 text-center">
          <div className="mx-auto grid size-16 place-items-center rounded-full bg-gold/15 text-gold"><Gift size={32} /></div>
          <div>
            <p className="text-sm font-semibold tracking-wide text-emerald-100/70 uppercase">On a roll</p>
            <p id="handout-title" className="mt-1 font-display text-2xl font-extrabold text-white">
              Hand out {drinkText(handout.amount, game.drinkType)}
            </p>
            <p className="mt-1 text-sm text-emerald-100/70">Who's drinking?</p>
          </div>
          <ul className="grid gap-2">
            {others.map((player) => (
              <li key={player.name}>
                <button
                  className={cn("handout-pick", sending === player.name && "is-sending")}
                  disabled={Boolean(sending)}
                  onClick={() => give(player.name)}
                >
                  <Avatar name={player.name} size="sm" />
                  <span className="min-w-0 flex-1 truncate text-left font-semibold">{player.name}</span>
                  <span className="text-sm text-gold">{sending === player.name ? "Sending…" : "Drink!"}</span>
                </button>
              </li>
            ))}
          </ul>
          {others.length === 0 && <Button onClick={() => onGive(null)}>Nobody to give them to</Button>}
        </div>
      </div>
    </div>
  );
}
