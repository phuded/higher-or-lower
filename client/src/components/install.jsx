import {useEffect, useState} from "react";
import {EllipsisVertical, Plus, Share, X} from "lucide-react";
import {Button} from "./button";
import {canPromptInstall, dismissInstall, installDismissed, isInstalled, platform, promptInstall, subscribeToInstall} from "../lib/install";

// The steps for phones with no install prompt (every iPhone browser)
const steps = {
  "ios-safari": [<>Tap <Share size={15} className="inline align-[-2px]" /> <b>Share</b> at the bottom of Safari</>, <>Choose <b>Add to Home Screen</b>, then <b>Add</b></>],
  "ios-other": [<>Tap <Share size={15} className="inline align-[-2px]" /> <b>Share</b> by the address bar</>, <>Choose <b>Add to Home Screen</b>, then <b>Add</b></>],
  android: [<>Tap <EllipsisVertical size={15} className="inline align-[-2px]" /> the browser menu</>, <>Choose <b>Add to Home screen</b> or <b>Install app</b></>],
  touch: [<>Open your browser's menu</>, <>Choose <b>Add to Home screen</b></>]
};

export function InstallCard() {
  const [, refresh] = useState(0);
  const [open, setOpen] = useState(false);
  const kind = platform();

  useEffect(() => subscribeToInstall(() => refresh((n) => n + 1)), []);

  const promptable = canPromptInstall();
  // Computers only get it when the browser can install (Chrome, Edge); nothing to show otherwise
  if (isInstalled() || installDismissed() || (kind === "desktop" && !promptable)) return null;

  async function add() {
    if (promptable) {
      await promptInstall();
      return;
    }
    setOpen((value) => !value);
  }

  return (
    <section className="glass install-card grid gap-3 p-4">
      <div className="flex items-center gap-3">
        <div className="min-w-0 flex-1">
          <p className="font-semibold text-white">Add to home screen</p>
          <p className="text-xs text-emerald-100/60">Full screen like an app, with turn alerts</p>
        </div>
        <Button size="sm" onClick={add} aria-expanded={promptable ? undefined : open}><Plus size={16} /> Add</Button>
        <button type="button" className="install-close" onClick={dismissInstall} aria-label="Hide this"><X size={16} /></button>
      </div>
      {open && !promptable && (
        <ol className="install-steps">
          {(steps[kind] || steps.touch).map((step, index) => <li key={index}>{step}</li>)}
        </ol>
      )}
    </section>
  );
}
