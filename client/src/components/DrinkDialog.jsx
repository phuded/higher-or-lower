import {Beer, Gift, X} from "lucide-react";
import {Button} from "./button";
import {drinkText} from "../lib/game";

export function DrinkDialog({details, onClose}) {
  return (
    <div className="dialog-backdrop" role="dialog" aria-modal="true" aria-labelledby="drink-title">
      <div className="dialog">
        {/* The photos are square with faces near the top: show all of it, over a blurred copy
            that fills the sides */}
        <div className="drink-photo">
          <img className="drink-photo-fill" src={details.image} alt="" />
          <img className="drink-photo-main" src={details.image} alt="" />
        </div>
        <div className="grid gap-4 px-6 pt-3 pb-6 text-center">
          <span className="inline-flex items-center gap-1.5 justify-self-center rounded-full bg-rose-500 px-3 py-1 text-xs font-bold tracking-wide text-white uppercase">
            {details.from ? <><Gift size={14} strokeWidth={3} /> From {details.from}</> : <><X size={14} strokeWidth={3} /> Bad call</>}
          </span>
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
