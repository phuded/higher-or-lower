// "Your turn" alerts while the game is closed (Web Push).
//
// iPhones only allow them in the home-screen app (iOS 16.4 and later), and only after a
// tap; Android and computers allow them in the browser too.

import {api, formBody} from "./api";
import {isInstalled, platform} from "./install";

const forKey = "hol:alerts-for";
const listeners = new Set();

function changed() {
  listeners.forEach((listener) => listener());
}

export function subscribeToAlerts(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function supported() {
  return "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
}

// Register the worker that shows alerts, as early as possible
export function registerAlertWorker() {
  if (!("serviceWorker" in navigator)) return;
  navigator.serviceWorker.register("/sw.js").catch(() => {});
}

function alertsFor() {
  try {
    return localStorage.getItem(forKey) || "";
  } catch {
    return "";
  }
}

function setAlertsFor(name) {
  try {
    if (name) localStorage.setItem(forKey, name);
    else localStorage.removeItem(forKey);
  } catch {
    // Private mode
  }
}

// "on" | "off" | "blocked" | "needs-install" (an iPhone in the browser) | "unsupported"
export function alertState(me) {
  const kind = platform();
  if ((kind === "ios-safari" || kind === "ios-other") && !isInstalled()) return "needs-install";
  if (!supported()) return "unsupported";
  if (Notification.permission === "denied") return "blocked";
  return Notification.permission === "granted" && me && alertsFor() === me ? "on" : "off";
}

function keyBytes(base64) {
  const padded = (base64 + "=".repeat((4 - (base64.length % 4)) % 4)).replace(/-/g, "+").replace(/_/g, "/");
  return Uint8Array.from(atob(padded), (char) => char.charCodeAt(0));
}

async function saveSubscription(me, token) {
  const registration = await navigator.serviceWorker.ready;
  let subscription = await registration.pushManager.getSubscription();
  if (!subscription) {
    const {publicKey} = await api("/api/push/key");
    subscription = await registration.pushManager.subscribe({userVisibleOnly: true, applicationServerKey: keyBytes(publicKey)});
  }
  await api("/api/push/subscribe", {
    method: "POST",
    headers: {"X-Player-Token": token},
    body: formBody({subscription: JSON.stringify(subscription)})
  });
  setAlertsFor(me);
  changed();
}

// From a tap: asks permission (the phone shows its own prompt), then signs this phone up
export async function turnOnAlerts(me, token) {
  if (!supported() || !me || !token) return alertState(me);
  const permission = await Notification.requestPermission();
  if (permission !== "granted") {
    changed();
    return alertState(me);
  }
  await saveSubscription(me, token);
  return alertState(me);
}

export async function turnOffAlerts(me, token) {
  if (!supported()) return;
  const registration = await navigator.serviceWorker.getRegistration();
  const subscription = await registration?.pushManager.getSubscription();
  if (subscription) {
    await api("/api/push/unsubscribe", {
      method: "POST",
      headers: {"X-Player-Token": token},
      body: formBody({endpoint: subscription.endpoint})
    }).catch(() => null);
    await subscription.unsubscribe().catch(() => null);
  }
  setAlertsFor("");
  changed();
}

// Signed in as someone else on a phone with alerts on: the alerts follow the new player
export async function keepAlertsWith(me, token) {
  if (!supported() || !me || !token || Notification.permission !== "granted") return;
  if (alertsFor() === me || !alertsFor()) return;
  await saveSubscription(me, token).catch(() => null);
}
