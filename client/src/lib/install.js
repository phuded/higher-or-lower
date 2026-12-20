// "Add to home screen". Android Chrome offers a real install prompt (beforeinstallprompt),
// which has to be caught as soon as the page loads; iPhones have no such prompt, so there
// we show the steps instead.

let deferredPrompt = null;
const listeners = new Set();
const dismissKey = "hol:install-dismissed";

function changed() {
  listeners.forEach((listener) => listener());
}

export function watchForInstallPrompt() {
  window.addEventListener("beforeinstallprompt", (event) => {
    event.preventDefault();
    deferredPrompt = event;
    changed();
  });
  window.addEventListener("appinstalled", () => {
    deferredPrompt = null;
    dismissInstall();
  });
}

export function subscribeToInstall(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function canPromptInstall() {
  return Boolean(deferredPrompt);
}

// Shows Android's own install dialog. Returns true once it's installed.
export async function promptInstall() {
  const prompt = deferredPrompt;
  if (!prompt) return false;
  deferredPrompt = null;
  prompt.prompt();
  const choice = await prompt.userChoice.catch(() => null);
  changed();
  return choice?.outcome === "accepted";
}

// Already opened from the home screen
export function isInstalled() {
  return window.matchMedia("(display-mode: standalone)").matches || window.navigator.standalone === true;
}

export function platform() {
  const agent = navigator.userAgent;
  const ios = /iPhone|iPad|iPod/.test(agent) || (agent.includes("Macintosh") && navigator.maxTouchPoints > 1);
  if (ios) return /CriOS|FxiOS|EdgiOS/.test(agent) ? "ios-other" : "ios-safari";
  if (/Android/.test(agent)) return "android";
  return navigator.maxTouchPoints > 0 ? "touch" : "desktop";
}

export function installDismissed() {
  try {
    return localStorage.getItem(dismissKey) === "1";
  } catch {
    return false;
  }
}

export function dismissInstall() {
  try {
    localStorage.setItem(dismissKey, "1");
  } catch {
    // Private mode: hidden for this visit only
  }
  changed();
}
