// The soundtrack. Nothing is recorded: a small sequencer makes up phrases in a
// Japanese scale and plays them on synthesised koto, shamisen, flute and drums.
// The busier the game, the faster it plays and the more instruments join in.
// Zen Garden gets slow music over birdsong, running water and wind.

import { audio, type AudioKit, hiss, tone } from './engine.ts';
import { pluck, taiko } from './sfx.ts';

export type Mood = 'off' | 'menu' | 'play' | 'zen';

/** Semitones above D. The first is the dark scale used in play, the second a brighter one for the garden. */
const DARK = [0, 1, 5, 7, 8];
const BRIGHT = [0, 2, 5, 7, 9];
const D3 = 146.83;

const LOOKAHEAD = 0.2;
const TICK_MS = 50;
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

function shamisen(a: AudioKit, at: number, hz: number, gain: number): void {
  // Brighter and shorter than the koto, with the slap of the plectrum on the skin.
  pluck(a, at, hz, gain, 0.32, a.music, 1.8);
  hiss(a, { filter: 'bandpass', from: 2600, q: 2, at, seconds: 0.03, gain: gain * 0.7, attack: 0.001, out: a.music });
}

function flute(a: AudioKit, at: number, hz: number, seconds: number, gain: number): void {
  const amp = a.ctx.createGain();
  amp.gain.setValueAtTime(0.0001, at);
  amp.gain.linearRampToValueAtTime(gain, at + 0.14);
  amp.gain.setValueAtTime(gain, at + seconds - 0.3);
  amp.gain.linearRampToValueAtTime(0.0001, at + seconds);
  amp.connect(a.music);

  const osc = a.ctx.createOscillator();
  osc.type = 'sine';
  // Slides up into the note, as a bamboo flute player does.
  osc.frequency.setValueAtTime(hz * 0.96, at);
  osc.frequency.exponentialRampToValueAtTime(hz, at + 0.12);
  const vibrato = a.ctx.createOscillator();
  vibrato.frequency.value = 5;
  const depth = a.ctx.createGain();
  depth.gain.setValueAtTime(0, at);
  depth.gain.linearRampToValueAtTime(hz * 0.006, at + 0.5);
  vibrato.connect(depth).connect(osc.frequency);
  osc.connect(amp);

  const overtone = a.ctx.createOscillator();
  overtone.type = 'triangle';
  overtone.frequency.value = hz * 2;
  const overtoneGain = a.ctx.createGain();
  overtoneGain.gain.value = 0.18;
  overtone.connect(overtoneGain).connect(amp);

  for (const o of [osc, vibrato, overtone]) {
    o.start(at);
    o.stop(at + seconds + 0.05);
  }
  // The player's breath across the mouthpiece.
  hiss(a, { filter: 'bandpass', from: hz * 2, q: 1.5, at, seconds, gain: gain * 0.5, attack: 0.1, out: a.music });
}

function woodBlock(a: AudioKit, at: number, hz: number, gain: number): void {
  tone(a, { from: hz, to: hz * 0.96, at, seconds: 0.07, gain, attack: 0.001, out: a.music });
  hiss(a, { filter: 'bandpass', from: hz * 1.6, q: 6, at, seconds: 0.02, gain: gain * 0.6, attack: 0.001, out: a.music });
}

export class Music {
  private mood: Mood = 'off';
  private intensity = 0;
  private timer: ReturnType<typeof setInterval> | null = null;
  private birdTimer: ReturnType<typeof setTimeout> | null = null;
  private ambience: { stop(): void } | null = null;

  private nextTime = 0;
  private step = 0;
  private bar = 0;
  /** The current melody: a scale step for each of the bar's sixteen slots, or null for silence. */
  private motif: (number | null)[] = [];
  private degree = 5;

  setMood(mood: Mood): void {
    if (mood === this.mood) return;
    this.mood = mood;
    this.step = 0;
    this.bar = 0;
    this.nextTime = 0;
    this.stopAmbience();
    if (mood === 'off') {
      if (this.timer) clearInterval(this.timer);
      this.timer = null;
      return;
    }
    if (!this.timer) this.timer = setInterval(() => this.tick(), TICK_MS);
  }

  /** 0 (calm) to 1 (frantic). Only matters during play. */
  setIntensity(intensity: number): void {
    this.intensity = Math.min(1, Math.max(0, intensity));
  }

  private get tempo(): number {
    if (this.mood === 'zen') return 58;
    if (this.mood === 'menu') return 74;
    return lerp(92, 138, this.intensity);
  }

  private tick(): void {
    const a = audio();
    if (!a) return;
    if (this.mood === 'zen' && !this.ambience) this.startAmbience(a);

    const now = a.ctx.currentTime;
    // After a gap (sound just unlocked, or the tab was in the background) pick up from now.
    if (this.nextTime < now) this.nextTime = now + 0.05;
    while (this.nextTime < now + LOOKAHEAD) {
      this.playStep(a, this.nextTime);
      this.nextTime += 60 / this.tempo / 4;
      this.step += 1;
      if (this.step === 16) {
        this.step = 0;
        this.bar += 1;
      }
    }
  }

  private hz(degree: number, base = D3): number {
    const scale = this.mood === 'zen' ? BRIGHT : DARK;
    const octave = Math.floor(degree / scale.length);
    return base * 2 ** (octave + scale[((degree % scale.length) + scale.length) % scale.length] / 12);
  }

  /** Makes up a melody for the next four bars: a wandering line that mostly moves by step. */
  private compose(density: number): void {
    this.motif = [];
    for (let i = 0; i < 16; i++) {
      // Notes are likelier on the beat than off it.
      const chance = density * (i % 4 === 0 ? 1.5 : i % 2 === 0 ? 1 : 0.45);
      if (Math.random() < chance) {
        const jump = Math.random() < 0.75 ? (Math.random() < 0.5 ? -1 : 1) : Math.random() < 0.5 ? -2 : 3;
        this.degree = Math.min(12, Math.max(3, this.degree + jump));
        this.motif.push(this.degree);
      } else {
        this.motif.push(null);
      }
    }
    this.motif[0] ??= 5;
  }

  private playStep(a: AudioKit, at: number): void {
    const { step, bar, mood } = this;
    const x = mood === 'play' ? this.intensity : 0;

    if (step === 0 && bar % 4 === 0) this.compose(mood === 'zen' ? 0.16 : mood === 'menu' ? 0.28 : lerp(0.3, 0.6, x));

    // Koto: the melody. Every other pair of bars answers a few steps higher.
    const degree = this.motif[step];
    if (degree !== null && degree !== undefined) {
      const lift = bar % 4 === 2 ? 2 : 0;
      pluck(a, at, this.hz(degree + lift), mood === 'zen' ? 0.2 : 0.24, mood === 'zen' ? 2.4 : 1.3, a.music);
    }
    // And a low string under it at the start and middle of the bar.
    if (step === 0 || (step === 8 && mood !== 'zen')) {
      pluck(a, at, this.hz(step === 0 ? 0 : 3, D3 / 2), 0.26, 1.8, a.music, 0.7);
    }

    // Flute: a long note now and then.
    const fluteBar = mood === 'zen' ? bar % 2 === 1 : bar % 4 === 3 || (bar % 4 === 1 && x < 0.5);
    if (step === 0 && fluteBar) {
      const beats = mood === 'zen' ? 6 : 3;
      flute(a, at, this.hz(10 + ((bar * 3) % 4)), (60 / this.tempo) * beats, mood === 'zen' ? 0.07 : 0.055);
    }

    if (mood !== 'play') return;

    // Shamisen joins as things heat up, first off the beat, then in runs.
    if (x > 0.3 && step % 4 === 2 && Math.random() < 0.7) shamisen(a, at, this.hz(5 + ((bar + step) % 3) * 2), 0.14);
    if (x > 0.75 && step % 2 === 1 && Math.random() < 0.5) shamisen(a, at, this.hz(7 + (step % 5)), 0.1);

    // Drums: one stroke a bar at first, a driving pattern by the end.
    if (step === 0) taiko(0.5 + x * 0.25, at, a.music);
    if (x > 0.3 && step === 8) taiko(0.42, at, a.music);
    if (x > 0.6 && (step === 12 || step === 14)) taiko(0.34, at, a.music);
    if (x > 0.85 && step === 4) taiko(0.34, at, a.music);

    if (x > 0.15 && (step === 4 || step === 12)) woodBlock(a, at, 1100, 0.12);
    if (x > 0.7 && step % 2 === 1) woodBlock(a, at, 1500, 0.05);
  }

  // ---- The garden's background sounds ----

  private startAmbience(a: AudioKit): void {
    const nodes: AudioScheduledSourceNode[] = [];
    const out = a.ctx.createGain();
    out.gain.value = 0;
    out.gain.linearRampToValueAtTime(1, a.ctx.currentTime + 2);
    out.connect(a.music);

    const loop = (): AudioBufferSourceNode => {
      const source = a.ctx.createBufferSource();
      source.buffer = a.noise;
      source.loop = true;
      source.start();
      nodes.push(source);
      return source;
    };
    const lfo = (hz: number, depth: number, target: AudioParam): void => {
      const osc = a.ctx.createOscillator();
      osc.frequency.value = hz;
      const gain = a.ctx.createGain();
      gain.gain.value = depth;
      osc.connect(gain).connect(target);
      osc.start();
      nodes.push(osc);
    };

    // Wind through bamboo: low noise that swells and fades.
    const wind = a.ctx.createBiquadFilter();
    wind.type = 'bandpass';
    wind.frequency.value = 420;
    wind.Q.value = 0.6;
    const windGain = a.ctx.createGain();
    windGain.gain.value = 0.09;
    loop().connect(wind).connect(windGain).connect(out);
    lfo(0.07, 0.06, windGain.gain);
    lfo(0.11, 160, wind.frequency);

    // A stream: higher noise with a quick, uneven ripple.
    const water = a.ctx.createBiquadFilter();
    water.type = 'bandpass';
    water.frequency.value = 2300;
    water.Q.value = 1.3;
    const waterGain = a.ctx.createGain();
    waterGain.gain.value = 0.035;
    loop().connect(water).connect(waterGain).connect(out);
    lfo(0.9, 0.015, waterGain.gain);
    lfo(2.3, 500, water.frequency);
    lfo(0.37, 400, water.frequency);

    const chirp = (): void => {
      const now = audio();
      if (now && this.mood === 'zen') {
        // A short phrase of falling whistles, somewhere in the distance.
        const t = now.ctx.currentTime + 0.05;
        const pitch = 2600 + Math.random() * 1800;
        const count = 2 + Math.floor(Math.random() * 4);
        for (let i = 0; i < count; i++) {
          tone(now, { from: pitch * (1 + Math.random() * 0.25), to: pitch * 0.8, at: t + i * 0.13, seconds: 0.09, gain: 0.035, attack: 0.01, out });
        }
      }
      this.birdTimer = setTimeout(chirp, 3000 + Math.random() * 6000);
    };
    this.birdTimer = setTimeout(chirp, 1500);

    this.ambience = {
      stop: () => {
        out.gain.setTargetAtTime(0, a.ctx.currentTime, 0.3);
        for (const node of nodes) node.stop(a.ctx.currentTime + 1.5);
      },
    };
  }

  private stopAmbience(): void {
    this.ambience?.stop();
    this.ambience = null;
    if (this.birdTimer) clearTimeout(this.birdTimer);
    this.birdTimer = null;
  }
}
