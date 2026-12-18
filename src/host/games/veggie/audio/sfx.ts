// Every sound effect, made from scratch out of tones and filtered noise.
// Each function is safe to call at any time: with no sound available it does nothing.

import type { SoundKind } from '../catalogue.ts';
import { audio, type AudioKit, hiss, mayPlay, tone, vary } from './engine.ts';

/** Notes of the scale the game's music uses (D, E flat, G, A, B flat), for effects that are tuned. */
const SCALE = [0, 1, 5, 7, 8];
const note = (step: number, base = 293.66): number => {
  const octave = Math.floor(step / SCALE.length);
  return base * 2 ** (octave + SCALE[((step % SCALE.length) + SCALE.length) % SCALE.length] / 12);
};

// ---- The blade ----

/**
 * A sword through the air. `power` (0 to 1) is how fast the hand is moving:
 * slow swings are soft and low, fast ones crisp and bright. `long` is the
 * deeper sound of a swing that keeps going. `ring` adds a faint metallic
 * shimmer, for when a combo is building.
 */
export function swoosh(power: number, long: boolean, ring: boolean): void {
  const a = audio();
  if (!a || !mayPlay(a, long ? 'swoosh-long' : 'swoosh', 0.3, 0.07)) return;
  const t = a.ctx.currentTime;
  const v = vary(0.12);

  if (long) {
    hiss(a, { filter: 'bandpass', from: 260 * v, to: 1300 * v, q: 0.9, at: t, seconds: 0.42, gain: 0.3, attack: 0.08, out: a.effects });
    hiss(a, { filter: 'lowpass', from: 220, to: 500, at: t, seconds: 0.36, gain: 0.2, attack: 0.1, out: a.effects });
  } else {
    const seconds = 0.26 - power * 0.12;
    const low = (500 + power * 900) * v;
    hiss(a, { filter: 'bandpass', from: low, to: low * (2.2 + power * 1.6), q: 1.1 + power, at: t, seconds, gain: 0.1 + power * 0.28, attack: seconds * 0.35, out: a.effects });
    if (power > 0.55) {
      // The airy top edge of a really fast swing.
      hiss(a, { filter: 'highpass', from: 5000, at: t + 0.02, seconds: seconds * 0.7, gain: 0.07 * power, attack: 0.03, out: a.effects });
    }
  }
  if (ring) {
    const f = 3100 * vary(0.1);
    tone(a, { from: f, at: t + 0.03, seconds: 0.5, gain: 0.035, attack: 0.02, out: a.effects });
    tone(a, { from: f * 1.503, at: t + 0.03, seconds: 0.35, gain: 0.02, attack: 0.02, out: a.effects });
  }
}

// ---- Cuts ----

/** A few quiet ticks after the main sound: bits landing. */
function debris(a: AudioKit, at: number, count: number, pitch: number): void {
  for (let i = 0; i < count; i++) {
    hiss(a, { filter: 'bandpass', from: pitch * (0.7 + Math.random() * 0.8), q: 3, at: at + 0.09 + Math.random() * 0.22, seconds: 0.03, gain: 0.05, out: a.effects });
  }
}

/** The small knock of blade meeting vegetable, under every cut. */
function impact(a: AudioKit, at: number, pitch: number, gain: number): void {
  tone(a, { type: 'triangle', from: pitch, to: pitch * 0.5, at, seconds: 0.07, gain, out: a.effects });
}

/**
 * The sound of a vegetable being cut. `size` is about 1 for a medium
 * vegetable; bigger ones sound lower.
 */
export function cut(kind: SoundKind, size = 1): void {
  const a = audio();
  if (!a || !mayPlay(a, `cut-${kind}`, 0.35, 0.04)) return;
  const t = a.ctx.currentTime;
  // Pitch falls with size and wobbles a little each time.
  const p = vary(0.09) / Math.sqrt(size);
  const out = a.effects;

  switch (kind) {
    case 'snap': // Carrot: one sharp, dry crack.
      hiss(a, { filter: 'highpass', from: 2800 * p, at: t, seconds: 0.045, gain: 0.5, attack: 0.001, out });
      tone(a, { type: 'triangle', from: 1100 * p, to: 300 * p, at: t, seconds: 0.05, gain: 0.35, attack: 0.001, out });
      debris(a, t, 2, 3000);
      break;

    case 'splat': // Tomato: wet, with pulp landing afterwards.
      hiss(a, { filter: 'lowpass', from: 1400 * p, to: 300 * p, at: t, seconds: 0.2, gain: 0.5, attack: 0.008, out });
      tone(a, { from: 200 * p, to: 80 * p, at: t, seconds: 0.14, gain: 0.3, out });
      for (let i = 0; i < 4; i++) {
        hiss(a, { filter: 'bandpass', from: 700 + Math.random() * 900, q: 5, at: t + 0.08 + Math.random() * 0.2, seconds: 0.04, gain: 0.09, out });
      }
      break;

    case 'watery': // Cucumber: a clean crunch with water in it.
      hiss(a, { filter: 'bandpass', from: 2000 * p, to: 1300 * p, q: 1.5, at: t, seconds: 0.08, gain: 0.5, attack: 0.001, out });
      hiss(a, { filter: 'lowpass', from: 900 * p, to: 400 * p, at: t + 0.02, seconds: 0.13, gain: 0.2, out });
      impact(a, t, 500 * p, 0.2);
      break;

    case 'layered': // Onion: several thin layers giving way one after another.
      for (let i = 0; i < 4; i++) {
        hiss(a, { filter: 'bandpass', from: (2800 - i * 300) * p, q: 2, at: t + i * 0.017, seconds: 0.035, gain: 0.38 - i * 0.05, attack: 0.001, out });
      }
      impact(a, t, 420 * p, 0.18);
      break;

    case 'hollow': // Pepper: a pop, because it is full of air.
      tone(a, { type: 'triangle', from: 520 * p, to: 240 * p, at: t, seconds: 0.09, gain: 0.4, out });
      hiss(a, { filter: 'bandpass', from: 700 * p, q: 4, at: t, seconds: 0.08, gain: 0.4, attack: 0.001, out });
      hiss(a, { filter: 'highpass', from: 3500, at: t, seconds: 0.03, gain: 0.2, attack: 0.001, out });
      debris(a, t, 3, 4200);
      break;

    case 'squish': // Eggplant: soft and spongy.
      hiss(a, { filter: 'lowpass', from: 900 * p, to: 350 * p, at: t, seconds: 0.16, gain: 0.45, attack: 0.012, out });
      tone(a, { from: 170 * p, to: 90 * p, at: t, seconds: 0.12, gain: 0.25, out });
      break;

    case 'dense': // Potato, daikon: a solid thunk and a short crunch.
      tone(a, { from: 230 * p, to: 110 * p, at: t, seconds: 0.11, gain: 0.45, out });
      hiss(a, { filter: 'bandpass', from: 1500 * p, q: 1.2, at: t, seconds: 0.07, gain: 0.4, attack: 0.001, out });
      debris(a, t, 2, 1800);
      break;

    case 'branch': // Broccoli: stems snapping at different pitches.
      [1250, 1900, 2700].forEach((f, i) => {
        tone(a, { type: 'triangle', from: f * p, to: f * p * 0.6, at: t + i * 0.024, seconds: 0.035, gain: 0.3, attack: 0.001, out });
        hiss(a, { filter: 'highpass', from: 2500, at: t + i * 0.024, seconds: 0.025, gain: 0.22, attack: 0.001, out });
      });
      debris(a, t, 3, 3400);
      break;

    case 'rustle': // Cabbage: leaves tearing, then settling.
      hiss(a, { filter: 'bandpass', from: 4200 * p, to: 1500 * p, q: 0.8, at: t, seconds: 0.26, gain: 0.34, attack: 0.02, out });
      for (let i = 0; i < 6; i++) {
        hiss(a, { filter: 'bandpass', from: 1800 + Math.random() * 2600, q: 2, at: t + i * 0.035 + Math.random() * 0.02, seconds: 0.05, gain: 0.16, attack: 0.004, out });
      }
      impact(a, t, 260 * p, 0.2);
      break;

    case 'crisp': // Radish: small, bright and quick.
      hiss(a, { filter: 'highpass', from: 3600 * p, at: t, seconds: 0.035, gain: 0.42, attack: 0.001, out });
      tone(a, { type: 'triangle', from: 1500 * p, to: 600 * p, at: t, seconds: 0.04, gain: 0.25, attack: 0.001, out });
      break;

    case 'thud': // Pumpkin: a deep, heavy blow, then the fibres cracking apart.
      tone(a, { from: 120 * p, to: 48 * p, at: t, seconds: 0.26, gain: 0.7, out });
      hiss(a, { filter: 'lowpass', from: 500, to: 150, at: t, seconds: 0.16, gain: 0.45, attack: 0.002, out });
      for (let i = 0; i < 6; i++) {
        hiss(a, { filter: 'bandpass', from: 900 + Math.random() * 900, q: 2.5, at: t + 0.07 + i * 0.022 + Math.random() * 0.012, seconds: 0.04, gain: 0.3 - i * 0.03, attack: 0.001, out });
      }
      debris(a, t + 0.1, 3, 1400);
      break;

    case 'pops': // Corn: a scatter of kernels bursting.
      for (let i = 0; i < 6; i++) {
        const at = t + i * 0.013 + Math.random() * 0.01;
        tone(a, { type: 'triangle', from: (1500 + Math.random() * 1400) * p, to: 700, at, seconds: 0.03, gain: 0.2, attack: 0.001, out });
      }
      hiss(a, { filter: 'bandpass', from: 2400 * p, q: 1.5, at: t, seconds: 0.07, gain: 0.3, attack: 0.001, out });
      break;

    case 'papery': // Garlic: dry skin crackling.
      for (let i = 0; i < 5; i++) {
        hiss(a, { filter: 'highpass', from: 4500 + Math.random() * 2500, at: t + i * 0.014, seconds: 0.02, gain: 0.26, attack: 0.001, out });
      }
      impact(a, t, 800 * p, 0.2);
      break;

    default:
      hazard(kind);
  }
}

/** A dull knock on something that will not cut through in one go (the Emperor's Pumpkin). */
export function chip(): void {
  const a = audio();
  if (!a || !mayPlay(a, 'chip', 0.3, 0.05)) return;
  const t = a.ctx.currentTime;
  const p = vary();
  tone(a, { from: 150 * p, to: 70 * p, at: t, seconds: 0.2, gain: 0.6, out: a.effects });
  hiss(a, { filter: 'bandpass', from: 1100 * p, q: 2, at: t, seconds: 0.06, gain: 0.35, attack: 0.001, out: a.effects });
}

// ---- Hazards ----

/** A scatter of high pings: the ring of broken pottery or glass. */
function pings(a: AudioKit, at: number, count: number, low: number, high: number, gain: number): void {
  for (let i = 0; i < count; i++) {
    const f = low + Math.random() * (high - low);
    tone(a, { from: f, to: f * 0.985, at: at + Math.random() * 0.12, seconds: 0.12 + Math.random() * 0.3, gain: gain * (0.5 + Math.random() * 0.5), attack: 0.001, out: a.effects });
  }
}

/** The blade striking something it should not have. */
export function hazard(kind: SoundKind): void {
  const a = audio();
  if (!a || !mayPlay(a, `hazard-${kind}`, 0.9, 0.08)) return;
  const t = a.ctx.currentTime;
  const out = a.effects;
  const p = vary(0.05);

  switch (kind) {
    case 'ceramic': // A bowl shattering.
      hiss(a, { filter: 'highpass', from: 2200, at: t, seconds: 0.2, gain: 0.6, attack: 0.001, out });
      pings(a, t, 9, 2200, 6500, 0.16);
      tone(a, { from: 420 * p, to: 200, at: t, seconds: 0.08, gain: 0.3, out });
      break;

    case 'porcelain': // A teapot: finer, higher, and it rings.
      hiss(a, { filter: 'highpass', from: 3500, at: t, seconds: 0.16, gain: 0.5, attack: 0.001, out });
      pings(a, t, 11, 3200, 8500, 0.13);
      tone(a, { from: 780 * p, at: t, seconds: 0.5, gain: 0.14, out });
      break;

    case 'clang': {
      // Cast iron: struck metal rings at pitches that do not form a chord, which is why it sounds like metal.
      const base = 205 * p;
      [1, 2.76, 5.4, 8.93, 11.34].forEach((ratio, i) => {
        tone(a, { from: base * ratio, at: t, seconds: 1.1 - i * 0.17, gain: 0.34 / (i + 1), attack: 0.001, out });
      });
      hiss(a, { filter: 'bandpass', from: 2500, q: 1, at: t, seconds: 0.05, gain: 0.5, attack: 0.001, out });
      break;
    }

    case 'glass': // A bottle: a clink and a low glug. Also the Frozen Cucumber's ice.
      pings(a, t, 5, 1500, 3600, 0.18);
      hiss(a, { filter: 'highpass', from: 4000, at: t, seconds: 0.09, gain: 0.35, attack: 0.001, out });
      tone(a, { from: 190 * p, to: 110, at: t + 0.03, seconds: 0.16, gain: 0.3, out });
      break;

    case 'wood': // A spoon: a hollow knock.
      tone(a, { from: 430 * p, to: 300 * p, at: t, seconds: 0.09, gain: 0.55, attack: 0.001, out });
      tone(a, { from: 880 * p, to: 700 * p, at: t, seconds: 0.05, gain: 0.2, attack: 0.001, out });
      hiss(a, { filter: 'bandpass', from: 900, q: 3, at: t, seconds: 0.04, gain: 0.3, attack: 0.001, out });
      break;

    default:
      break;
  }
}

// ---- Things flying and falling ----

/** Air moving as something is thrown up. Heavier things sound lower. */
export function launch(mass: number): void {
  const a = audio();
  if (!a || !mayPlay(a, 'launch', 0.25, 0.06)) return;
  const f = (330 / Math.sqrt(mass)) * vary(0.15);
  hiss(a, { filter: 'bandpass', from: f, to: f * 2.4, q: 1.2, at: a.ctx.currentTime, seconds: 0.24, gain: 0.1, attack: 0.09, out: a.effects });
}

/** A vegetable that got away, landing somewhere below. */
export function drop(): void {
  const a = audio();
  if (!a || !mayPlay(a, 'drop', 0.2, 0.08)) return;
  const t = a.ctx.currentTime;
  tone(a, { from: 95 * vary(), to: 50, at: t, seconds: 0.14, gain: 0.3, out: a.effects });
  hiss(a, { filter: 'lowpass', from: 400, at: t, seconds: 0.07, gain: 0.12, out: a.effects });
}

// ---- Scoring ----

/** A wooden block, one step higher for each cut in a combo. */
export function comboStep(count: number): void {
  const a = audio();
  if (!a || count < 2 || !mayPlay(a, 'combo', 0.12, 0.03)) return;
  const t = a.ctx.currentTime;
  const f = note(Math.min(count, 12) + 3);
  tone(a, { from: f, to: f * 0.97, at: t, seconds: 0.1, gain: 0.3, attack: 0.001, out: a.effects });
  tone(a, { type: 'triangle', from: f * 2.01, at: t, seconds: 0.05, gain: 0.12, attack: 0.001, out: a.effects });
  hiss(a, { filter: 'bandpass', from: f * 1.5, q: 6, at: t, seconds: 0.03, gain: 0.2, attack: 0.001, out: a.effects });
}

/** A big drum. `strength` from 0 to 1. */
export function taiko(strength = 1, at?: number, out?: AudioNode): void {
  const a = audio();
  if (!a) return;
  if (at === undefined && !mayPlay(a, 'taiko', 0.6, 0.1)) return;
  const t = at ?? a.ctx.currentTime;
  const dest = out ?? a.effects;
  tone(a, { from: 150, to: 52, at: t, seconds: 0.55, gain: 0.8 * strength, attack: 0.003, out: dest });
  tone(a, { type: 'triangle', from: 300, to: 90, at: t, seconds: 0.12, gain: 0.3 * strength, attack: 0.001, out: dest });
  hiss(a, { filter: 'lowpass', from: 900, to: 180, at: t, seconds: 0.12, gain: 0.4 * strength, attack: 0.001, out: dest });
}

/** A temple gong, for the end of a round. */
export function gong(): void {
  const a = audio();
  if (!a || !mayPlay(a, 'gong', 4, 1)) return;
  const t = a.ctx.currentTime;
  const base = 82;
  [1, 1.483, 2.01, 2.74, 3.42, 4.23, 5.4].forEach((ratio, i) => {
    const seconds = 4.5 - i * 0.5;
    tone(a, { from: base * ratio, at: t, seconds, gain: 0.34 / (1 + i * 0.6), attack: 0.004, out: a.effects });
    // A second, slightly different pitch beats against the first: the slow wobble of a real gong.
    tone(a, { from: base * ratio * 1.006, at: t, seconds: seconds * 0.9, gain: 0.2 / (1 + i * 0.6), attack: 0.02, out: a.effects });
  });
  hiss(a, { filter: 'bandpass', from: 700, to: 250, q: 0.7, at: t, seconds: 0.9, gain: 0.25, attack: 0.004, out: a.effects });
}

// ---- Menus and rewards ----

/** A hand arriving on a menu choice. */
export function click(): void {
  const a = audio();
  if (!a || !mayPlay(a, 'click', 0.08, 0.06)) return;
  const t = a.ctx.currentTime;
  tone(a, { from: 900 * vary(0.04), to: 700, at: t, seconds: 0.05, gain: 0.22, attack: 0.001, out: a.effects });
  hiss(a, { filter: 'bandpass', from: 1500, q: 5, at: t, seconds: 0.02, gain: 0.15, attack: 0.001, out: a.effects });
}

/** A menu choice made. */
export function select(): void {
  const a = audio();
  if (!a || !mayPlay(a, 'select', 0.2, 0.1)) return;
  const t = a.ctx.currentTime;
  for (const [i, f] of [660, 990].entries()) {
    tone(a, { from: f, to: f * 0.96, at: t + i * 0.07, seconds: 0.1, gain: 0.3, attack: 0.001, out: a.effects });
    hiss(a, { filter: 'bandpass', from: f * 1.6, q: 5, at: t + i * 0.07, seconds: 0.025, gain: 0.18, attack: 0.001, out: a.effects });
  }
}

/** One plucked string, as on a koto. Used for tuned effects here and by the music. */
export function pluck(a: AudioKit, at: number, hz: number, gain: number, seconds: number, out: AudioNode, bright = 1): void {
  const filter = a.ctx.createBiquadFilter();
  filter.type = 'lowpass';
  filter.Q.value = 1.5;
  // The string is brightest the instant it is plucked.
  filter.frequency.setValueAtTime(Math.min(9000, hz * 9 * bright), at);
  filter.frequency.exponentialRampToValueAtTime(Math.max(300, hz * 1.6), at + seconds * 0.4);
  const amp = a.ctx.createGain();
  amp.gain.setValueAtTime(0.0001, at);
  amp.gain.exponentialRampToValueAtTime(gain, at + 0.004);
  amp.gain.exponentialRampToValueAtTime(0.0001, at + seconds);
  filter.connect(amp).connect(out);
  for (const detune of [-5, 6]) {
    const osc = a.ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.detune.value = detune;
    // The pitch starts a touch sharp and settles, as a tight string does.
    osc.frequency.setValueAtTime(hz * 1.012, at);
    osc.frequency.exponentialRampToValueAtTime(hz, at + 0.05);
    osc.connect(filter);
    osc.start(at);
    osc.stop(at + seconds + 0.05);
  }
}

/** A recipe ingredient collected. */
export function ingredient(have: number): void {
  const a = audio();
  if (!a || !mayPlay(a, 'ingredient', 0.5, 0.05)) return;
  pluck(a, a.ctx.currentTime, note(5 + have), 0.3, 0.6, a.effects);
}

/** A short rising phrase for a finished recipe. */
export function recipeDone(): void {
  const a = audio();
  if (!a || !mayPlay(a, 'recipe', 1.6, 0.5)) return;
  const t = a.ctx.currentTime;
  [5, 7, 8, 10, 12].forEach((step, i) => pluck(a, t + i * 0.11, note(step), 0.34, i === 4 ? 1.4 : 0.6, a.effects));
  taiko(0.7, t + 0.44);
}

/** A life or strike lost. */
export function lifeLost(): void {
  const a = audio();
  if (!a || !mayPlay(a, 'life', 0.5, 0.2)) return;
  const t = a.ctx.currentTime;
  tone(a, { type: 'triangle', from: 220, to: 104, at: t, seconds: 0.4, gain: 0.4, attack: 0.005, out: a.effects });
  tone(a, { type: 'triangle', from: 233, to: 110, at: t + 0.02, seconds: 0.4, gain: 0.25, attack: 0.005, out: a.effects });
}

/** A rare vegetable's own flourish, played over its cut. */
export function special(id: string): void {
  const a = audio();
  if (!a || !mayPlay(a, 'special', 1, 0.2)) return;
  const t = a.ctx.currentTime;
  if (id === 'goldenDaikon') {
    [10, 12, 14, 15].forEach((step, i) => tone(a, { from: note(step), at: t + i * 0.05, seconds: 0.5, gain: 0.16, out: a.effects }));
  } else if (id === 'ghostPepper') {
    hiss(a, { filter: 'bandpass', from: 400, to: 4000, q: 2, at: t, seconds: 0.5, gain: 0.3, attack: 0.3, out: a.effects });
    tone(a, { type: 'sawtooth', from: 147, to: 587, at: t, seconds: 0.45, gain: 0.12, attack: 0.2, out: a.effects });
  } else if (id === 'frozenCucumber') {
    [15, 12, 10, 7].forEach((step, i) => tone(a, { from: note(step), at: t + i * 0.09, seconds: 0.7, gain: 0.14, out: a.effects }));
    hiss(a, { filter: 'highpass', from: 6000, at: t, seconds: 0.6, gain: 0.1, attack: 0.05, out: a.effects });
  } else if (id === 'emperorPumpkin') {
    taiko(1, t);
    taiko(0.8, t + 0.16);
    taiko(1, t + 0.32);
    [5, 8, 10, 12, 15].forEach((step, i) => pluck(a, t + 0.3 + i * 0.07, note(step), 0.3, 1, a.effects));
  }
}

/** Deeper and deeper drum strokes for bigger and bigger combos. */
export function comboFinish(count: number): void {
  const a = audio();
  if (!a) return;
  const t = a.ctx.currentTime;
  if (count >= 5) {
    taiko(1, t);
    taiko(0.9, t + 0.14);
  } else {
    taiko(0.5 + (count - 3) * 0.2, t);
  }
  pluck(a, t, note(5 + Math.min(count, 9)), 0.25, 0.8, a.effects);
}
