import {useEffect, useState} from "react";
import {Bell, BellOff} from "lucide-react";
import {Button} from "./button";
import {alertState, subscribeToAlerts, turnOffAlerts, turnOnAlerts} from "../lib/alerts";
import {playerToken} from "../access";

const copy = {
  off: "Get a buzz when it's your turn, even with the game closed.",
  on: "On. Your phone buzzes when it's your turn and you're not looking.",
  blocked: "Alerts are blocked for this site. Allow them in your phone's settings.",
  "needs-install": "On iPhone, alerts work in the home-screen app: add it first, then open it from there."
};

// "Your turn" alerts: on or off for this phone
export function AlertsCard({me, compact = false}) {
  const [, refresh] = useState(0);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => subscribeToAlerts(() => refresh((n) => n + 1)), []);

  const state = alertState(me);
  // Alerts belong to a signed-in player
  if (!me || !playerToken(me) || state === "unsupported") return null;
  // The menu only offers to turn them on (iPhones in the browser get the home-screen card);
  // the table always shows where they stand
  if (compact && state !== "off") return null;

  async function toggle() {
    setBusy(true);
    setFailed(false);
    try {
      if (state === "on") await turnOffAlerts(me, playerToken(me));
      else await turnOnAlerts(me, playerToken(me));
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
      refresh((n) => n + 1);
    }
  }

  return (
    <section className="glass grid gap-2 p-4">
      <div className="flex items-center gap-3">
        <span className="grid size-9 shrink-0 place-items-center rounded-full bg-gold/15 text-gold">
          {state === "on" ? <Bell size={18} /> : <BellOff size={18} />}
        </span>
        <div className="min-w-0 flex-1">
          <p className="font-semibold text-white">Turn alerts</p>
          <p className="text-xs text-emerald-100/60">{failed ? "Couldn't turn alerts on. Try again." : copy[state]}</p>
        </div>
        {(state === "off" || state === "on") && (
          <Button size="sm" variant={state === "on" ? "secondary" : "default"} onClick={toggle} disabled={busy}>
            {busy ? "…" : state === "on" ? "Turn off" : "Turn on"}
          </Button>
        )}
      </div>
    </section>
  );
}
