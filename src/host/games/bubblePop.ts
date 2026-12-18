// Bubble pop: bubbles appear within arm's reach and shrink away; touch them
// with a hand before they vanish. The rules (update) never touch the canvas,
// so they can be tested without a browser.

import { HoldButton, touching as touchingButton } from '../holdButton.ts';
import type { Game, GameInput, Point } from './game.ts';

export const HOLD_SECONDS = 0.8;
export const COUNTDOWN_SECONDS = 3;
export const ROUND_SECONDS = 60;
export const MAX_BUBBLES = 5;
/** On the results screen, ignore hands briefly so a last swipe does not restart the game. */
export const RESULTS_LOCK_SECONDS = 1.5;

export type Phase = 'ready' | 'countdown' | 'playing' | 'results';

export interface Bubble extends Point {
  /** Radius when it appeared; it shrinks as it ages. */
  r0: number;
  age: number;
  life: number;
  hue: number;
}

interface Pop extends Point {
  r: number;
  age: number;
  hue: number;
  points: number;
}

const POP_SECONDS = 0.6;
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const clamp = (v: number, lo: number, hi: number) => Math.min(Math.max(v, lo), hi);

export function bubbleRadius(b: Bubble): number {
  return b.r0 * (1 - 0.4 * (b.age / b.life));
}

export class BubblePop implements Game {
  phase: Phase = 'ready';
  score = 0;
  best = 0;
  streak = 0;
  bestStreak = 0;
  popped = 0;
  missed = 0;
  timeLeft = ROUND_SECONDS;
  countdown = COUNTDOWN_SECONDS;
  /** 0 to 1: how far along a hand is in holding the start bubble. */
  hold = 0;
  bubbles: Bubble[] = [];
  pops: Pop[] = [];

  /** Set when the player holds the Menu bubble. */
  wantsExit = false;
  readonly menuHold = new HoldButton();

  private phaseTime = 0;
  private spawnIn = 0;
  private rng: () => number;

  constructor(rng: () => number = Math.random) {
    this.rng = rng;
  }

  /** The size everything is scaled from: the player's reach, or a guess before they are seen. */
  private unit(input: GameInput): number {
    return input.body?.reach ?? Math.min(input.width, input.height) * 0.3;
  }

  private handRadius(input: GameInput): number {
    return this.unit(input) * 0.12;
  }

  /** The start / play again bubble: up and to one side, where a hand reaches it easily. */
  button(input: GameInput): Point & { r: number } {
    const r = this.unit(input) * 0.3;
    const { width: w, height: h, body } = input;
    const x = body ? body.x + body.reach * 0.95 : w * 0.72;
    const y = body ? body.y - body.reach * 0.35 : h * 0.4;
    return { x: clamp(x, r * 1.2, w - r * 1.2), y: clamp(y, r * 1.2, h - r * 1.2), r };
  }

  /** The way back to the game picker: the mirror image of the start bubble, and smaller. */
  menuButton(input: GameInput): Point & { r: number } {
    const r = this.unit(input) * 0.2;
    const { width: w, height: h, body } = input;
    const x = body ? body.x - body.reach * 0.95 : w * 0.28;
    const y = body ? body.y - body.reach * 0.35 : h * 0.4;
    return { x: clamp(x, r * 1.2, w - r * 1.2), y: clamp(y, r * 1.2, h - r * 1.2), r };
  }

  update(dt: number, input: GameInput): void {
    this.phaseTime += dt;
    for (const p of this.pops) p.age += dt;
    this.pops = this.pops.filter((p) => p.age < POP_SECONDS);

    switch (this.phase) {
      case 'ready':
      case 'results':
        this.updateButton(dt, input);
        break;
      case 'countdown':
        this.countdown -= dt;
        if (this.countdown <= 0) this.setPhase('playing');
        break;
      case 'playing':
        this.updateRound(dt, input);
        break;
    }
  }

  private setPhase(phase: Phase): void {
    this.phase = phase;
    this.phaseTime = 0;
    this.hold = 0;
  }

  private updateButton(dt: number, input: GameInput): void {
    const locked = this.phase === 'results' && this.phaseTime < RESULTS_LOCK_SECONDS;
    const b = this.button(input);
    const reach = b.r + this.handRadius(input);
    const touching = !locked && input.hands.some((h) => Math.hypot(h.x - b.x, h.y - b.y) <= reach);

    // Letting go drains the hold quickly but not at once, so a jittery hand still gets there.
    this.hold = touching ? this.hold + dt / HOLD_SECONDS : Math.max(0, this.hold - dt * 2);
    if (this.hold >= 1) this.startRound();

    const m = this.menuButton(input);
    const onMenu = !locked && touchingButton(input.hands, m.x, m.y, m.r + this.handRadius(input));
    if (this.menuHold.update(dt, onMenu, 1)) this.wantsExit = true;
  }

  private startRound(): void {
    this.score = 0;
    this.streak = 0;
    this.bestStreak = 0;
    this.popped = 0;
    this.missed = 0;
    this.timeLeft = ROUND_SECONDS;
    this.countdown = COUNTDOWN_SECONDS;
    this.bubbles = [];
    this.spawnIn = 0;
    this.setPhase('countdown');
  }

  private updateRound(dt: number, input: GameInput): void {
    this.timeLeft -= dt;
    if (this.timeLeft <= 0) {
      this.timeLeft = 0;
      this.bubbles = [];
      this.best = Math.max(this.best, this.score);
      this.setPhase('results');
      return;
    }

    // The round gets harder as it goes: bubbles come faster and last less long.
    const progress = 1 - this.timeLeft / ROUND_SECONDS;

    this.spawnIn -= dt;
    if (this.spawnIn <= 0 && this.bubbles.length < MAX_BUBBLES) {
      const spawned = this.spawn(input, lerp(3.6, 2.2, progress));
      // No free spot this time (crowded screen): try again shortly.
      this.spawnIn = spawned ? lerp(1.0, 0.5, progress) : 0.1;
    }

    const handR = this.handRadius(input);
    const remaining: Bubble[] = [];
    for (const b of this.bubbles) {
      b.age += dt;
      const r = bubbleRadius(b);
      if (input.hands.some((h) => Math.hypot(h.x - b.x, h.y - b.y) <= r + handR)) {
        this.streak += 1;
        this.bestStreak = Math.max(this.bestStreak, this.streak);
        this.popped += 1;
        const points = 10 + 2 * Math.min(this.streak - 1, 10);
        this.score += points;
        this.pops.push({ x: b.x, y: b.y, r, age: 0, hue: b.hue, points });
      } else if (b.age >= b.life) {
        this.streak = 0;
        this.missed += 1;
      } else {
        remaining.push(b);
      }
    }
    this.bubbles = remaining;
  }

  private spawn(input: GameInput, life: number): boolean {
    const { width: w, height: h, body, hands } = input;
    const r0 = this.unit(input) * 0.22;
    const handR = this.handRadius(input);

    for (let attempt = 0; attempt < 12; attempt++) {
      let x: number;
      let y: number;
      if (body) {
        // Anywhere around the shoulders except straight down, where the body is.
        const angle = (this.rng() * 2 - 1) * ((130 * Math.PI) / 180);
        const distance = body.reach * (0.5 + 0.55 * this.rng());
        x = body.x + Math.sin(angle) * distance;
        y = body.y - Math.cos(angle) * distance;
      } else {
        x = w * (0.15 + 0.7 * this.rng());
        y = h * (0.15 + 0.6 * this.rng());
      }
      x = clamp(x, r0, w - r0);
      y = clamp(y, r0, h - r0);

      const crowded = this.bubbles.some((b) => Math.hypot(b.x - x, b.y - y) < r0 * 2.2);
      // A bubble that appears under a hand pops by luck, which is no fun.
      const underHand = hands.some((p) => Math.hypot(p.x - x, p.y - y) < r0 + handR * 2);
      if (crowded || underHand) continue;

      this.bubbles.push({ x, y, r0, age: 0, life, hue: Math.floor(this.rng() * 360) });
      return true;
    }
    return false;
  }

  // ---- Drawing ----

  draw(ctx: CanvasRenderingContext2D, input: GameInput): void {
    const { width: w, height: h } = input;
    const s = Math.min(w, h) / 720;
    const font = (px: number, weight = 700) => `${weight} ${Math.round(px * s)}px system-ui, sans-serif`;

    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    for (const b of this.bubbles) this.drawBubble(ctx, b.x, b.y, bubbleRadius(b), b.hue, 1 - b.age / b.life);

    for (const p of this.pops) {
      const t = p.age / POP_SECONDS;
      ctx.globalAlpha = 1 - t;
      ctx.strokeStyle = `hsl(${p.hue} 90% 70%)`;
      ctx.lineWidth = 6 * s * (1 - t);
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r * (1 + t * 0.8), 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = '#fff';
      ctx.font = font(34);
      ctx.fillText(`+${p.points}`, p.x, p.y - p.r * t);
      ctx.globalAlpha = 1;
    }

    if (this.phase === 'playing' || this.phase === 'countdown') {
      ctx.fillStyle = '#fff';
      ctx.font = font(44);
      ctx.textAlign = 'left';
      ctx.fillText(`${this.score}`, 32 * s, 48 * s);
      ctx.textAlign = 'right';
      ctx.fillText(`${Math.ceil(this.timeLeft)}s`, w - 32 * s, 48 * s);
      ctx.textAlign = 'center';
      if (this.streak >= 3) {
        ctx.fillStyle = '#ffd166';
        ctx.font = font(30);
        ctx.fillText(`${this.streak} in a row`, w / 2, 48 * s);
      }
    }

    if (this.phase === 'countdown') {
      ctx.fillStyle = '#fff';
      ctx.font = font(220, 800);
      ctx.fillText(`${Math.max(1, Math.ceil(this.countdown))}`, w / 2, h / 2);
    }

    if (this.phase === 'ready') {
      this.drawTitle(ctx, input, font, 'Bubble Pop', ['Hold a hand on the bubble to start']);
      this.drawButton(ctx, input, font, 'Start');
      this.drawMenuButton(ctx, input, font);
    }

    if (this.phase === 'results') {
      this.drawTitle(ctx, input, font, `${this.score} points`, [
        `${this.popped} popped · ${this.missed} missed · best run ${this.bestStreak}`,
        this.score >= this.best && this.score > 0 ? 'Your best this session' : `Best this session: ${this.best}`,
      ]);
      if (this.phaseTime >= RESULTS_LOCK_SECONDS) {
        this.drawButton(ctx, input, font, 'Again');
        this.drawMenuButton(ctx, input, font);
      }
    }

    ctx.restore();
  }

  private drawTitle(
    ctx: CanvasRenderingContext2D,
    input: GameInput,
    font: (px: number, weight?: number) => string,
    title: string,
    lines: string[],
  ): void {
    const s = Math.min(input.width, input.height) / 720;
    ctx.fillStyle = '#fff';
    ctx.font = font(72, 800);
    ctx.fillText(title, input.width / 2, 80 * s);
    ctx.font = font(28, 500);
    ctx.fillStyle = 'rgba(255,255,255,0.8)';
    lines.forEach((line, i) => ctx.fillText(line, input.width / 2, (140 + i * 40) * s));
  }

  private drawButton(
    ctx: CanvasRenderingContext2D,
    input: GameInput,
    font: (px: number, weight?: number) => string,
    label: string,
  ): void {
    const b = this.button(input);
    const s = Math.min(input.width, input.height) / 720;
    this.drawBubble(ctx, b.x, b.y, b.r, 150, 0);
    ctx.fillStyle = '#fff';
    ctx.font = font(Math.max(22, (b.r / s) * 0.36));
    ctx.fillText(label, b.x, b.y);
    if (this.hold > 0) {
      ctx.strokeStyle = '#fff';
      ctx.lineWidth = 8 * s;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.arc(b.x, b.y, b.r + 10 * s, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * Math.min(this.hold, 1));
      ctx.stroke();
    }
  }

  private drawMenuButton(ctx: CanvasRenderingContext2D, input: GameInput, font: (px: number, weight?: number) => string): void {
    const b = this.menuButton(input);
    const s = Math.min(input.width, input.height) / 720;
    this.drawBubble(ctx, b.x, b.y, b.r, 220, 0);
    ctx.fillStyle = '#fff';
    ctx.font = font(Math.max(18, (b.r / s) * 0.36));
    ctx.fillText('Menu', b.x, b.y);
    if (this.menuHold.progress > 0) {
      ctx.strokeStyle = '#fff';
      ctx.lineWidth = 6 * s;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.arc(b.x, b.y, b.r + 8 * s, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * this.menuHold.progress);
      ctx.stroke();
    }
  }

  /** `timer` from 1 (new) to 0 (about to vanish) draws the ring of time left; 0 draws none. */
  private drawBubble(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, hue: number, timer: number): void {
    const fill = ctx.createRadialGradient(x - r * 0.35, y - r * 0.35, r * 0.1, x, y, r);
    fill.addColorStop(0, `hsl(${hue} 95% 82% / 0.95)`);
    fill.addColorStop(1, `hsl(${hue} 80% 50% / 0.75)`);
    ctx.fillStyle = fill;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.lineWidth = Math.max(2, r * 0.06);
    ctx.strokeStyle = `hsl(${hue} 95% 88% / 0.35)`;
    ctx.stroke();
    if (timer > 0) {
      ctx.strokeStyle = `hsl(${hue} 95% 92%)`;
      ctx.beginPath();
      ctx.arc(x, y, r, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * timer);
      ctx.stroke();
    }
  }
}
