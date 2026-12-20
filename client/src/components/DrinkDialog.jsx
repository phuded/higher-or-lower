import {Beer, Gift, X} from "lucide-react";
import {Button} from "./button";
import {drinkText} from "../lib/game";

export function DrinkDialog({details, onClose}) {
  return (
    <div className="dialog-backdrop" role="dialog" aria-modal="true" aria-labelledby="drink-title">
      <div className="dialog">
        <div className="relative h-48 overflow-hidden sm:h-56">
          <img className="size-full object-cover" src={details.image} alt="" />
          <div className="absolute inset-0 bg-linear-to-t from-[#0b1f17] via-[#0b1f17]/30 to-transparent" />
          <span className="absolute top-4 left-4 inline-flex items-center gap-1.5 rounded-full bg-rose-500 px-3 py-1 text-xs font-bold tracking-wide text-white uppercase">
            {details.from ? <><Gift size={14} strokeWidth={3} /> From {details.from}</> : <><X size={14} strokeWidth={3} /> Bad call</>}
          </span>
        </div>
        <div className="grid gap-5 p-6 text-center">
          <div>
            <p id="drink-title" className="text-lg text-emerald-100/80"><strong className="text-white">{details.playerName}</strong>, {details.from ? `${details.from} says drink` : details.amount > 0 ? "you must drink" : "you must"}</p>
            <p className="mt-1 font-display text-5xl font-extrabold text-gold">{details.amount > 0 ? drinkText(details.amount, details.type) : "Drink!"}</p>
          </div>
          <Button size="lg" className="w-full" onClick={onClose} autoFocus><Beer size={18} /> Done drinking</Button>
        </div>
      </div>
    </div>
  );
}
