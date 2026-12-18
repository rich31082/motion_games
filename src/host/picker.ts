// The game picker: one bubble per game, either side of the player. Hold a hand on one to play it.

import type { GameInput } from './games/game.ts';
import { HoldButton, touching } from './holdButton.ts';

export interface PickerEntry {
  title: string;
  tagline: string;
  hue: number;
}

export class Picker {
  private entries: PickerEntry[];
  private holds: HoldButton[];

  constructor(entries: PickerEntry[]) {
    this.entries = entries;
    this.holds = entries.map(() => new HoldButton());
  }

  private spots(input: GameInput): { x: number; y: number; r: number }[] {
    const { width: w, height: h, body } = input;
    const unit = body?.reach ?? Math.min(w, h) * 0.3;
    const r = unit * 0.36;
    const cx = body?.x ?? w / 2;
    const cy = body ? body.y - unit * 0.15 : h * 0.45;
    const n = this.entries.length;
    return this.entries.map((_, i) => {
      // Spread across the player's reach, left to right.
      const offset = n === 1 ? 0 : (i / (n - 1)) * 2 - 1;
      const x = Math.min(Math.max(cx + offset * unit * 0.95, r * 1.1), w - r * 1.1);
      return { x, y: Math.min(Math.max(cy, r * 1.1), h - r * 1.1), r };
    });
  }

  /** Returns the index of the game chosen this frame, or null. */
  update(dt: number, input: GameInput): number | null {
    const unit = input.body?.reach ?? Math.min(input.width, input.height) * 0.3;
    const spots = this.spots(input);
    let chosen: number | null = null;
    spots.forEach((s, i) => {
      if (this.holds[i].update(dt, touching(input.hands, s.x, s.y, s.r + unit * 0.12), 1)) chosen = i;
    });
    if (chosen !== null) this.holds.forEach((h) => h.reset());
    return chosen;
  }

  draw(ctx: CanvasRenderingContext2D, input: GameInput): void {
    const { width: w, height: h } = input;
    const s = Math.min(w, h) / 720;
    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#fff';
    ctx.font = `800 ${Math.round(64 * s)}px system-ui, sans-serif`;
    ctx.fillText('Choose a game', w / 2, 70 * s);
    ctx.font = `500 ${Math.round(26 * s)}px system-ui, sans-serif`;
    ctx.fillStyle = 'rgba(255,255,255,0.8)';
    ctx.fillText('Hold a hand on a bubble', w / 2, 124 * s);

    this.spots(input).forEach((spot, i) => {
      const entry = this.entries[i];
      const fill = ctx.createRadialGradient(spot.x - spot.r * 0.35, spot.y - spot.r * 0.35, spot.r * 0.1, spot.x, spot.y, spot.r);
      fill.addColorStop(0, `hsl(${entry.hue} 90% 75% / 0.95)`);
      fill.addColorStop(1, `hsl(${entry.hue} 75% 42% / 0.85)`);
      ctx.fillStyle = fill;
      ctx.beginPath();
      ctx.arc(spot.x, spot.y, spot.r, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#fff';
      ctx.font = `800 ${Math.round(spot.r * 0.26)}px system-ui, sans-serif`;
      const words = entry.title.split(' ');
      words.forEach((word, k) => ctx.fillText(word, spot.x, spot.y + (k - (words.length - 1) / 2) * spot.r * 0.3));
      ctx.font = `500 ${Math.round(20 * s)}px system-ui, sans-serif`;
      ctx.fillStyle = 'rgba(255,255,255,0.8)';
      ctx.fillText(entry.tagline, spot.x, spot.y + spot.r + 26 * s);

      const progress = this.holds[i].progress;
      if (progress > 0) {
        ctx.strokeStyle = '#fff';
        ctx.lineWidth = 8 * s;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.arc(spot.x, spot.y, spot.r + 10 * s, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * progress);
        ctx.stroke();
      }
    });
    ctx.restore();
  }
}
