import {ArrowLeft, Beer, Check, ChevronsUpDown, Loader2, Spade, UserPlus, X} from "lucide-react";
import {Button} from "./button";
import {cn} from "../lib/utils";

export function SetupCard({step, title, done, optional, children}) {
  return (
    <section className="glass grid gap-4 p-4 sm:p-5">
      <header className="flex items-center gap-3">
        <span className={cn("step-badge", done && "is-done")}>{done ? <Check size={14} strokeWidth={3} /> : step}</span>
        <h2 className="font-display text-lg font-bold text-white">{title}</h2>
        {optional && <span className="ml-auto text-xs font-medium tracking-wide text-emerald-100/50 uppercase">Optional</span>}
      </header>
      {children}
    </section>
  );
}

export function SummaryRow({label, value, muted}) {
  return (
    <div className="flex items-center justify-between gap-4 border-b border-white/5 pb-2 last:border-0">
      <dt className="text-emerald-100/60">{label}</dt>
      <dd className={cn("truncate font-semibold", muted ? "text-emerald-100/40" : "text-white")}>{value}</dd>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Game                                                                */
/* ------------------------------------------------------------------ */

export function ConnectionPill({status}) {
  if (status === "live") {
    return <span className="conn-pill is-live" title="Live: moves appear instantly"><span className="conn-dot" />Live</span>;
  }
  if (status === "idle") return null;
  return (
    <span className="conn-pill is-waiting" role="status">
      <Loader2 size={12} className="animate-spin" />
      {status === "connecting" ? "Connecting…" : "Reconnecting…"}
    </span>
  );
}

export function PresenceDot({online, turn}) {
  return (
    <span
      className={cn("presence-dot", online ? "is-online" : "is-away", turn && "is-turn")}
      aria-label={online ? "here" : "away"}
    />
  );
}

export function TablePill({icon, label, highlight}) {
  return <span className={cn("table-pill", highlight && "is-highlight")}>{icon}{label}</span>;
}

export function InfoTile({label, value}) {
  return (
    <div className="rounded-xl bg-black/20 px-3 py-2">
      <p className="text-xs text-emerald-100/60">{label}</p>
      <p className="font-semibold text-white capitalize">{value}</p>
    </div>
  );
}

export function ProgressBar({value, label}) {
  const pct = Math.round(Math.max(0, Math.min(1, value)) * 100);
  return (
    <div>
      <div className="mb-1.5 flex justify-between text-xs text-emerald-100/60"><span>Deck</span><span>{label}</span></div>
      <div className="h-2 overflow-hidden rounded-full bg-black/30">
        <div className="h-full rounded-full bg-linear-to-r from-gold to-amber-300 transition-all duration-700" style={{width: `${pct}%`}} />
      </div>
    </div>
  );
}

export function BigStat({label, value, tone}) {
  return (
    <div className="rounded-2xl bg-black/20 p-4">
      <p className={cn("font-display text-3xl font-extrabold", tone === "win" ? "text-emerald-300" : tone === "lose" ? "text-rose-300" : tone === "gold" ? "text-gold" : "text-white")}>{value}</p>
      <p className="text-xs text-emerald-100/60">{label}</p>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Leaderboard                                                         */
/* ------------------------------------------------------------------ */

export function Sheet({title, subtitle, onBack, backLabel = "Back", loading, children}) {
  return (
    <div className="mx-auto grid max-w-3xl gap-4">
      <div className="flex items-center gap-3">
        <Button size="icon" variant="secondary" onClick={onBack} aria-label={backLabel}><ArrowLeft size={18} /></Button>
        <div className="min-w-0 flex-1">
          <h1 className="font-display text-2xl font-extrabold text-white">{title}</h1>
          {subtitle && <p className="text-sm text-emerald-100/60">{subtitle}</p>}
        </div>
        {backLabel !== "Back" && <Button onClick={onBack}><Check size={16} /> {backLabel}</Button>}
      </div>
      <div className="glass p-3 sm:p-4">
        {loading ? <div className="grid place-items-center py-12"><Loader2 className="animate-spin text-emerald-100/60" /></div> : children}
      </div>
    </div>
  );
}

export function Empty({children}) {
  return <p className="px-4 py-10 text-center text-sm text-emerald-100/60">{children}</p>;
}

export function Field({label, children}) {
  return <label className="grid gap-1.5 text-sm font-semibold text-emerald-50">{label}{children}</label>;
}

export function PlayerName({player}) {
  const fullName = [player.firstName, player.surname].filter(Boolean).join(" ");
  return (
    <span className="min-w-0 text-left">
      <span className="block truncate font-semibold text-white">{player.name}</span>
      {fullName && <span className="block truncate text-xs text-emerald-100/60">{fullName}</span>}
    </span>
  );
}

export const avatarHues = [152, 38, 200, 340, 268, 18, 176, 54, 222, 300];

export function Avatar({name = "", size = "md", ring}) {
  const hash = [...name].reduce((total, char) => total + char.charCodeAt(0), 0);
  const hue = avatarHues[hash % avatarHues.length];
  return (
    <span
      className={cn("avatar", `avatar-${size}`, ring && "avatar-ring")}
      style={{"--avatar-hue": hue}}
      aria-hidden="true"
    >
      {name.slice(0, 2).toUpperCase()}
    </span>
  );
}

export function Logo() {
  return (
    <span className="logo" aria-hidden="true">
      <span className="logo-card logo-card-back" />
      <span className="logo-card logo-card-front"><ChevronsUpDown size={18} strokeWidth={2.75} /></span>
    </span>
  );
}

export function TabButton({active, icon, children, ...props}) {
  return (
    <button className={cn("tab", active && "is-active")} {...props}>
      {icon}
      <span>{children}</span>
    </button>
  );
}

export function Toast({notice}) {
  return (
    <div key={notice.id} className={cn("toast", notice.tone === "error" && "is-error", notice.tone === "success" && "is-success", notice.tone === "join" && "is-join", notice.tone === "turn" && "is-turn")} role="status">
      {notice.tone === "error" ? <X size={16} /> : notice.tone === "success" ? <Check size={16} /> : notice.tone === "join" ? <UserPlus size={16} /> : notice.tone === "turn" ? <Spade size={16} /> : <Beer size={16} />}
      {notice.message}
    </div>
  );
}
