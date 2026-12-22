import {useEffect} from "react";
import {X} from "lucide-react";
import {SignInForm} from "../screens/SetupScreen";

// Sign in, or change who's playing on this phone: opened from the player button in the top bar
export function PlayerSheet({current, initialName, players, onSignIn, onSignOut, onClose}) {
  useEffect(() => {
    const onKey = (event) => event.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div className="dialog-backdrop is-top" role="dialog" aria-modal="true" aria-labelledby="player-sheet-title" onClick={(event) => event.target === event.currentTarget && onClose()}>
      <div className="dialog player-sheet">
        <div className="flex items-center justify-between gap-3 px-5 pt-5">
          <h2 id="player-sheet-title" className="font-display text-xl font-bold text-white">{current ? "Change player" : "Who's playing?"}</h2>
          <button type="button" className="install-close" onClick={onClose} aria-label="Close"><X size={18} /></button>
        </div>
        <div className="px-5 pt-3 pb-5">
          <SignInForm
            initialName={current ? "" : initialName || ""}
            players={players}
            current={current}
            onSignIn={onSignIn}
            onCancel={onClose}
            onSignOut={current ? onSignOut : null}
          />
        </div>
      </div>
    </div>
  );
}
