import {createRoot} from "react-dom/client";
import "@fontsource-variable/inter";
import "@fontsource-variable/outfit";
import "./styles.css";
import {App} from "./App";
import {showDebugPanel} from "./lib/debugPanel";
import {watchForInstallPrompt} from "./lib/install";
import {unlockSoundOnFirstTap} from "./lib/sounds";
import {registerAlertWorker} from "./lib/alerts";

// A table left zoomed in (an accidental pinch or double-tap) hides the tabs and pans
// sideways: open at normal size. Re-applying the viewport tag resets Safari's zoom.
if (window.visualViewport && window.visualViewport.scale > 1.01) {
  const viewport = document.querySelector('meta[name="viewport"]');
  if (viewport) {
    const content = viewport.getAttribute("content");
    viewport.setAttribute("content", `${content}, user-scalable=no`);
    window.setTimeout(() => viewport.setAttribute("content", content), 300);
  }
}

watchForInstallPrompt();
unlockSoundOnFirstTap();
registerAlertWorker();

createRoot(document.getElementById("root")).render(<App />);

if (new URLSearchParams(window.location.search).has("debug")) {
  window.setTimeout(showDebugPanel, 800);
}
