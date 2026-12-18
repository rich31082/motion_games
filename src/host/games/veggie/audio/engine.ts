// The sound system's plumbing: one audio context, separate volume controls for
// music and effects, and limiters so that a burst of cuts never distorts.
//
// Browsers do not let a page make sound until it has been clicked or a key
// pressed, so everything here does nothing, safely, until unlockAudio() runs.

export interface AudioKit {
  ctx: AudioContext;
  /** Where sound effects go. */
  effects: GainNode;
  /** Where music and ambience go. */
  music: GainNode;
  /** Two seconds of white noise, the raw material of swooshes, crunches and breath. */
  noise: AudioBuffer;
}

let kit: AudioKit | null = null;
let duck: GainNode | null = null;
const volumes = { music: 0.6, effects: 0.8 };

function build(): AudioKit | null {
  const Ctor = typeof AudioContext === 'undefined' ? undefined : AudioContext;
  if (!Ctor) return null;
  const ctx = new Ctor({ latencyHint: 'interactive' });

  // Last in line: a hard limiter, so the total can never clip whatever is thrown at it.
  const safety = ctx.createDynamicsCompressor();
  safety.threshold.value = -3;
  safety.knee.value = 0;
  safety.ratio.value = 20;
  safety.attack.value = 0.001;
  safety.release.value = 0.1;
  safety.connect(ctx.destination);

  // Effects pass through their own compressor first: ten cuts at once come out
  // only a little louder than one.
  const squash = ctx.createDynamicsCompressor();
  squash.threshold.value = -16;
  squash.knee.value = 8;
  squash.ratio.value = 10;
  squash.attack.value = 0.002;
  squash.release.value = 0.14;
  squash.connect(safety);

  const effects = ctx.createGain();
  effects.gain.value = volumes.effects;
  effects.connect(squash);

  duck = ctx.createGain();
  duck.connect(safety);
  const music = ctx.createGain();
  music.gain.value = volumes.music;
  music.connect(duck);

  const noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
  const data = noise.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;

  return { ctx, effects, music, noise };
}

/** Call from a click or key press. Safe to call again. */
export function unlockAudio(): void {
  if (!kit) kit = build();
  if (kit && kit.ctx.state === 'suspended') void kit.ctx.resume();
}

/** True until the page has been clicked: there is sound to hear, but the browser is holding it back. */
export function audioLocked(): boolean {
  if (typeof AudioContext === 'undefined') return false;
  return !kit || kit.ctx.state !== 'running';
}

/** The audio kit, or null while sound is unavailable. Callers simply skip their sound when it is null. */
export function audio(): AudioKit | null {
  return kit && kit.ctx.state === 'running' ? kit : null;
}

/** Both from 0 to 1. */
export function setVolumes(music: number, effects: number): void {
  volumes.music = music;
  volumes.effects = effects;
  if (!kit) return;
  const t = kit.ctx.currentTime;
  kit.music.gain.setTargetAtTime(music, t, 0.05);
  kit.effects.gain.setTargetAtTime(effects, t, 0.05);
}

/** Turns the music down while the game is paused. */
export function setMusicDucked(ducked: boolean): void {
  if (!kit || !duck) return;
  duck.gain.setTargetAtTime(ducked ? 0.3 : 1, kit.ctx.currentTime, 0.2);
}

// ---- Keeping the number of sounds in check ----

const lastPlayed = new Map<string, number>();
const endings: number[] = [];
const MAX_VOICES = 28;

/**
 * Asks to play a sound lasting `seconds`. Refuses if the same sound played
 * within `gap` seconds, or if too much is sounding already. A refused sound is
 * simply skipped: in a pile-up, nobody misses the fifteenth splat.
 */
export function mayPlay(a: AudioKit, id: string, seconds: number, gap = 0.03): boolean {
  const now = a.ctx.currentTime;
  const last = lastPlayed.get(id);
  if (last !== undefined && now - last < gap) return false;
  for (let i = endings.length - 1; i >= 0; i--) if (endings[i] <= now) endings.splice(i, 1);
  if (endings.length >= MAX_VOICES) return false;
  lastPlayed.set(id, now);
  endings.push(now + seconds);
  return true;
}

// ---- Building blocks ----

export interface ToneOptions {
  type?: OscillatorType;
  /** Start and end pitch in hertz. The pitch glides between them. */
  from: number;
  to?: number;
  at: number;
  seconds: number;
  gain: number;
  attack?: number;
  out: AudioNode;
}

/** A pitched blip that dies away: the basis of thuds, knocks, pings and plucks. */
export function tone(a: AudioKit, o: ToneOptions): void {
  const osc = a.ctx.createOscillator();
  const amp = a.ctx.createGain();
  const attack = o.attack ?? 0.002;
  osc.type = o.type ?? 'sine';
  osc.frequency.setValueAtTime(o.from, o.at);
  if (o.to !== undefined) osc.frequency.exponentialRampToValueAtTime(Math.max(1, o.to), o.at + o.seconds);
  amp.gain.setValueAtTime(0.0001, o.at);
  amp.gain.exponentialRampToValueAtTime(o.gain, o.at + attack);
  amp.gain.exponentialRampToValueAtTime(0.0001, o.at + o.seconds);
  osc.connect(amp).connect(o.out);
  osc.start(o.at);
  osc.stop(o.at + o.seconds + 0.02);
}

export interface HissOptions {
  filter: BiquadFilterType;
  /** Start and end frequency of the filter. A moving filter is what makes a swoosh. */
  from: number;
  to?: number;
  q?: number;
  at: number;
  seconds: number;
  gain: number;
  attack?: number;
  out: AudioNode;
}

/** A shaped burst of noise: the basis of swooshes, crunches, splashes and rustles. */
export function hiss(a: AudioKit, o: HissOptions): void {
  const source = a.ctx.createBufferSource();
  source.buffer = a.noise;
  // Start somewhere different each time, so two bursts never sound identical.
  const offset = Math.random() * 1.5;
  const filter = a.ctx.createBiquadFilter();
  filter.type = o.filter;
  filter.Q.value = o.q ?? 1;
  filter.frequency.setValueAtTime(o.from, o.at);
  if (o.to !== undefined) filter.frequency.exponentialRampToValueAtTime(o.to, o.at + o.seconds);
  const amp = a.ctx.createGain();
  const attack = Math.min(o.attack ?? 0.003, o.seconds / 2);
  amp.gain.setValueAtTime(0.0001, o.at);
  amp.gain.exponentialRampToValueAtTime(o.gain, o.at + attack);
  amp.gain.exponentialRampToValueAtTime(0.0001, o.at + o.seconds);
  source.connect(filter).connect(amp).connect(o.out);
  source.start(o.at, offset, o.seconds + 0.05);
}

/** A number near 1, for varying pitch a little so repeats do not sound mechanical. */
export function vary(amount = 0.08): number {
  return 1 + (Math.random() * 2 - 1) * amount;
}
