// Game sounds, made on the fly with Web Audio: nothing to download. Phones only allow sound
// after a tap, so the audio starts on the first tap anywhere and stays ready after that.
// Muting is remembered on this device.

const muteKey = "hol:muted";
let context = null;
const listeners = new Set();

export function isMuted() {
  try {
    return localStorage.getItem(muteKey) === "1";
  } catch {
    return false;
  }
}

export function setMuted(muted) {
  try {
    localStorage.setItem(muteKey, muted ? "1" : "0");
  } catch {
    // Private mode: muted for this visit only
  }
  listeners.forEach((listener) => listener(muted));
}

export function subscribeToMute(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function audio() {
  if (!context) {
    const AudioContext = window.AudioContext || window.webkitAudioContext;
    if (!AudioContext) return null;
    context = new AudioContext();
  }
  return context;
}

// iOS only starts sound inside a tap, and stops it again whenever the app goes to the
// background ("interrupted" or "suspended"). So every tap checks, and wakes it if needed.
export function unlockSoundOnFirstTap() {
  const unlock = () => {
    const ctx = audio();
    if (!ctx || ctx.state === "running") return;
    void ctx.resume();
    // A silent blip is what actually unlocks iOS
    const source = ctx.createBufferSource();
    source.buffer = ctx.createBuffer(1, 1, 22050);
    source.connect(ctx.destination);
    source.start(0);
  };
  // touchend and click count as a tap for audio on iOS; pointerdown alone may not
  for (const type of ["pointerdown", "touchend", "click", "keydown"]) {
    window.addEventListener(type, unlock, {capture: true, passive: true});
  }
}

function ready() {
  if (isMuted()) return null;
  const ctx = audio();
  if (ctx && ctx.state !== "running") void ctx.resume();
  return ctx && ctx.state === "running" ? ctx : null;
}

function tone(ctx, {frequency, to, type = "sine", start = 0, length = 0.15, volume = 0.18}) {
  const at = ctx.currentTime + start;
  const oscillator = ctx.createOscillator();
  const gain = ctx.createGain();
  oscillator.type = type;
  oscillator.frequency.setValueAtTime(frequency, at);
  if (to) oscillator.frequency.exponentialRampToValueAtTime(to, at + length);
  gain.gain.setValueAtTime(0.0001, at);
  gain.gain.exponentialRampToValueAtTime(volume, at + 0.01);
  gain.gain.exponentialRampToValueAtTime(0.0001, at + length);
  oscillator.connect(gain).connect(ctx.destination);
  oscillator.start(at);
  oscillator.stop(at + length + 0.02);
}

function vibrate(pattern) {
  // Browsers refuse (and complain) until the page has had a tap
  if (isMuted() || navigator.userActivation?.hasBeenActive === false) return;
  navigator.vibrate?.(pattern);
}

export const sounds = {
  // A card turning over: a short swish of noise
  flip() {
    const ctx = ready();
    if (!ctx) return;
    const length = 0.12;
    const buffer = ctx.createBuffer(1, Math.floor(ctx.sampleRate * length), ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / data.length);
    const source = ctx.createBufferSource();
    const filter = ctx.createBiquadFilter();
    const gain = ctx.createGain();
    source.buffer = buffer;
    filter.type = "bandpass";
    filter.frequency.value = 2400;
    gain.gain.value = 0.25;
    source.connect(filter).connect(gain).connect(ctx.destination);
    source.start();
  },

  // Guessed right
  right() {
    const ctx = ready();
    if (!ctx) return;
    tone(ctx, {frequency: 660, start: 0, length: 0.12});
    tone(ctx, {frequency: 990, start: 0.1, length: 0.2});
  },

  // Guessed wrong: a falling "wah"
  wrong() {
    vibrate([60, 40, 120]);
    const ctx = ready();
    if (!ctx) return;
    tone(ctx, {frequency: 240, to: 110, type: "sawtooth", length: 0.45, volume: 0.09});
  },

  // The "Drink!" pop-up
  drink() {
    const ctx = ready();
    if (!ctx) return;
    [523, 392, 262].forEach((frequency, index) => {
      tone(ctx, {frequency, type: "square", start: index * 0.11, length: 0.14, volume: 0.07});
    });
  },

  // It's your turn
  turn() {
    vibrate(120);
    const ctx = ready();
    if (!ctx) return;
    tone(ctx, {frequency: 880, type: "triangle", length: 0.18, volume: 0.2});
    tone(ctx, {frequency: 1320, type: "triangle", start: 0.14, length: 0.3, volume: 0.16});
  },

  // You've earned drinks to hand out
  reward() {
    const ctx = ready();
    if (!ctx) return;
    [523, 659, 784, 1047].forEach((frequency, index) => {
      tone(ctx, {frequency, type: "triangle", start: index * 0.08, length: 0.18, volume: 0.15});
    });
  }
};
