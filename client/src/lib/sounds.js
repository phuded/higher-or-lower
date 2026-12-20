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

// Everything plays through a soft limiter and a touch of room echo, so nothing is harsh
let output = null;

function out(ctx) {
  if (output?.ctx === ctx) return output.input;
  const input = ctx.createGain();
  input.gain.value = 0.9;
  const limiter = ctx.createDynamicsCompressor();
  limiter.threshold.value = -14;
  limiter.knee.value = 12;
  limiter.ratio.value = 4;
  limiter.attack.value = 0.003;
  limiter.release.value = 0.2;
  // A short, dark room: decaying noise as the echo's shape
  const room = ctx.createConvolver();
  const seconds = 0.7;
  const impulse = ctx.createBuffer(2, Math.floor(ctx.sampleRate * seconds), ctx.sampleRate);
  for (let channel = 0; channel < 2; channel++) {
    const data = impulse.getChannelData(channel);
    for (let i = 0; i < data.length; i++) data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / data.length, 3);
  }
  room.buffer = impulse;
  const wet = ctx.createGain();
  wet.gain.value = 0.18;
  input.connect(limiter);
  input.connect(room).connect(wet).connect(limiter);
  limiter.connect(ctx.destination);
  output = {ctx, input};
  return input;
}

// One sine partial with a quick, soft attack and a natural fade
function partial(ctx, {frequency, at, volume, decay, type = "sine"}) {
  const oscillator = ctx.createOscillator();
  const gain = ctx.createGain();
  oscillator.type = type;
  oscillator.frequency.setValueAtTime(frequency, at);
  gain.gain.setValueAtTime(0.0001, at);
  gain.gain.exponentialRampToValueAtTime(volume, at + 0.006);
  gain.gain.exponentialRampToValueAtTime(0.0001, at + decay);
  oscillator.connect(gain).connect(out(ctx));
  oscillator.start(at);
  oscillator.stop(at + decay + 0.05);
}

// A mallet on wood: warm, round, short
function marimba(ctx, frequency, start = 0, volume = 0.22) {
  const at = ctx.currentTime + start;
  partial(ctx, {frequency, at, volume, decay: 0.55});
  partial(ctx, {frequency: frequency * 4, at, volume: volume * 0.12, decay: 0.12});
  partial(ctx, {frequency: frequency * 10, at, volume: volume * 0.03, decay: 0.04});
}

// A small bell: brighter, rings a little longer
function bell(ctx, frequency, start = 0, volume = 0.16) {
  const at = ctx.currentTime + start;
  partial(ctx, {frequency, at, volume, decay: 0.9});
  partial(ctx, {frequency: frequency * 2.01, at, volume: volume * 0.35, decay: 0.5});
  partial(ctx, {frequency: frequency * 3.02, at, volume: volume * 0.12, decay: 0.3});
}

// Two glasses touching: high, slightly out-of-tune partials that die fast
function clink(ctx, start = 0, pitch = 1) {
  const at = ctx.currentTime + start;
  [[2093, 0.09, 0.45], [3150, 0.05, 0.3], [4820, 0.035, 0.18], [6290, 0.02, 0.1]].forEach(([frequency, volume, decay]) => {
    partial(ctx, {frequency: frequency * pitch, at, volume, decay});
  });
  noise(ctx, {at, length: 0.015, volume: 0.05, type: "highpass", frequency: 5000});
}

function noise(ctx, {at, length, volume, type = "bandpass", frequency = 2000, to, q = 0.8}) {
  const buffer = ctx.createBuffer(1, Math.max(1, Math.floor(ctx.sampleRate * length)), ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  const source = ctx.createBufferSource();
  const filter = ctx.createBiquadFilter();
  const gain = ctx.createGain();
  source.buffer = buffer;
  filter.type = type;
  filter.Q.value = q;
  filter.frequency.setValueAtTime(frequency, at);
  if (to) filter.frequency.exponentialRampToValueAtTime(to, at + length);
  gain.gain.setValueAtTime(0.0001, at);
  gain.gain.exponentialRampToValueAtTime(volume, at + 0.004);
  gain.gain.exponentialRampToValueAtTime(0.0001, at + length);
  source.connect(filter).connect(gain).connect(out(ctx));
  source.start(at);
}

function vibrate(pattern) {
  // Browsers refuse (and complain) until the page has had a tap
  if (isMuted() || navigator.userActivation?.hasBeenActive === false) return;
  navigator.vibrate?.(pattern);
}

export const sounds = {
  // A card flicked over: a quick papery swish and a soft tap as it lands
  flip() {
    const ctx = ready();
    if (!ctx) return;
    const at = ctx.currentTime;
    noise(ctx, {at, length: 0.09, volume: 0.12, frequency: 3800, to: 1400, q: 0.7});
    noise(ctx, {at: at + 0.07, length: 0.03, volume: 0.07, type: "lowpass", frequency: 900});
    partial(ctx, {frequency: 190, at: at + 0.07, volume: 0.06, decay: 0.06});
  },

  // Guessed right: two rising bell notes
  right() {
    const ctx = ready();
    if (!ctx) return;
    bell(ctx, 1046.5, 0, 0.13);
    bell(ctx, 1568, 0.09, 0.11);
  },

  // Guessed wrong: a soft, falling "bwomp" on low wood
  wrong() {
    vibrate([60, 40, 120]);
    const ctx = ready();
    if (!ctx) return;
    marimba(ctx, 311, 0, 0.24);
    marimba(ctx, 233, 0.16, 0.26);
  },

  // The "Drink!" pop-up: cheers, two glasses clinking
  drink() {
    const ctx = ready();
    if (!ctx) return;
    clink(ctx, 0, 1);
    clink(ctx, 0.13, 1.06);
  },

  // It's your turn: a friendly two-note ding
  turn() {
    vibrate(120);
    const ctx = ready();
    if (!ctx) return;
    marimba(ctx, 784, 0, 0.2);
    marimba(ctx, 1175, 0.13, 0.18);
  },

  // You've earned drinks to hand out: a quick sparkly run up
  reward() {
    const ctx = ready();
    if (!ctx) return;
    [1046.5, 1318.5, 1568, 2093].forEach((frequency, index) => bell(ctx, frequency, index * 0.07, 0.09));
  }
};
