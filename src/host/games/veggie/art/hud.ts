// What is drawn over the action: score, lives, the recipe card, effect timers,
// and the lantern buttons of the menus.

import type { ItemId, VegId } from '../catalogue.ts';
import type { Round } from '../round.ts';
import { brushText, SERIF } from './brush.ts';
import { drawWhole, type Sprite } from './vegetables.ts';

type Ctx = CanvasRenderingContext2D;
const TAU = Math.PI * 2;

export const INK = '#2a1810';
export const PAPER = '#f7ecd0';
export const SEAL = '#b8281c';
export const GOLD = '#ffd66b';

/** Plain numbers and small print: quick to draw, and readable over anything thanks to the dark edge. */
export function label(ctx: Ctx, text: string, x: number, y: number, size: number, color = PAPER, align: CanvasTextAlign = 'left', weight = 700): void {
  ctx.save();
  ctx.font = `${weight} ${Math.round(size)}px ${SERIF}`;
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round';
  ctx.strokeStyle = 'rgba(30,12,6,0.85)';
  ctx.lineWidth = Math.max(2, size * 0.16);
  ctx.strokeText(text, x, y);
  ctx.fillStyle = color;
  ctx.fillText(text, x, y);
  ctx.restore();
}

/** A sheet of rice paper with a dark wooden edge: the base of every panel. */
export function paper(ctx: Ctx, x: number, y: number, w: number, h: number, alpha = 0.94): void {
  ctx.save();
  ctx.globalAlpha *= alpha;
  ctx.shadowColor = 'rgba(0,0,0,0.5)';
  ctx.shadowBlur = 18;
  ctx.shadowOffsetY = 6;
  const g = ctx.createLinearGradient(x, y, x, y + h);
  g.addColorStop(0, '#fbf2da');
  g.addColorStop(1, '#ead9b0');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, Math.min(w, h) * 0.05);
  ctx.fill();
  ctx.shadowColor = 'transparent';
  ctx.strokeStyle = '#4a2c16';
  ctx.lineWidth = Math.max(2, Math.min(w, h) * 0.015);
  ctx.stroke();
  ctx.restore();
}

/** A red name seal with a character cut into it, as stamped on a painting. */
export function seal(ctx: Ctx, glyph: string, x: number, y: number, size: number, rotate = -0.06): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rotate);
  ctx.fillStyle = SEAL;
  ctx.beginPath();
  ctx.roundRect(-size / 2, -size / 2, size, size, size * 0.14);
  ctx.fill();
  ctx.restore();
  brushText(ctx, glyph, x, y, size * 0.72, PAPER, { rotate });
}

export interface ButtonLook {
  /** One character shown large in the lantern. */
  glyph: string;
  label: string;
  /** Smaller print under the label. */
  note?: string;
}

/** A round paper lantern that fills with a gold ring as a hand is held on it. */
export function lanternButton(ctx: Ctx, look: ButtonLook, x: number, y: number, r: number, progress: number, hot: boolean): void {
  ctx.save();
  ctx.shadowColor = hot ? 'rgba(255,200,110,0.9)' : 'rgba(0,0,0,0.5)';
  ctx.shadowBlur = hot ? r * 0.6 : r * 0.25;
  const g = ctx.createRadialGradient(x - r * 0.3, y - r * 0.3, r * 0.1, x, y, r);
  g.addColorStop(0, '#fff8e2');
  g.addColorStop(1, hot ? '#f3d58e' : '#e2cc9a');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, TAU);
  ctx.fill();
  ctx.shadowColor = 'transparent';
  ctx.strokeStyle = SEAL;
  ctx.lineWidth = r * 0.09;
  ctx.stroke();
  if (progress > 0) {
    ctx.strokeStyle = GOLD;
    ctx.lineWidth = r * 0.16;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.arc(x, y, r * 1.16, -Math.PI / 2, -Math.PI / 2 + TAU * Math.min(progress, 1));
    ctx.stroke();
  }
  ctx.restore();

  brushText(ctx, look.glyph, x, y, r * 1.05, INK);
  label(ctx, look.label, x, y + r * 1.55, r * 0.46, '#fff8e6', 'center', 800);
  if (look.note) label(ctx, look.note, x, y + r * 1.98, r * 0.3, '#fff8e6', 'center', 500);
}

function icon(ctx: Ctx, sprites: Map<ItemId, Sprite>, id: ItemId, x: number, y: number, r: number, alpha = 1): void {
  const sprite = sprites.get(id);
  if (!sprite) return;
  ctx.save();
  ctx.globalAlpha *= alpha;
  drawWhole(ctx, sprite.whole, x, y, r, 0);
  ctx.restore();
}

/** Score, best score, and lives or time. `s` scales everything to the window. */
export function drawHud(ctx: Ctx, round: Round, best: number, width: number, s: number, sprites: Map<ItemId, Sprite>): void {
  const pad = 26 * s;
  const mode = round.mode;

  if (mode.id === 'zen') {
    label(ctx, `${round.stats.sliced}`, pad, 46 * s, 52 * s);
    label(ctx, 'sliced', pad, 88 * s, 20 * s, 'rgba(247,236,208,0.85)', 'left', 500);
  } else {
    label(ctx, `${round.score}`, pad, 46 * s, 58 * s);
    label(ctx, `Best ${Math.max(best, round.score)}`, pad, 90 * s, 20 * s, 'rgba(247,236,208,0.85)', 'left', 500);
  }

  if (mode.seconds > 0) {
    const urgent = round.timeLeft <= 10;
    label(ctx, `${Math.ceil(round.timeLeft)}`, width - pad, 46 * s, 58 * s, urgent ? '#ff8c69' : PAPER, 'right');
    label(ctx, 'seconds', width - pad, 90 * s, 20 * s, 'rgba(247,236,208,0.85)', 'right', 500);
  } else if (mode.lives > 0) {
    // Lives are radishes; a lost one fades to a ghost of itself.
    for (let i = 0; i < mode.lives; i++) {
      icon(ctx, sprites, 'radish', width - pad - 26 * s - i * 62 * s, 50 * s, 22 * s, i < round.lives ? 1 : 0.22);
    }
  }

  // Temporary effects, centred along the top, each with its time running down.
  const effects: [string, number, number, string][] = [];
  if (round.ghost > 0) effects.push(['Ghost Pepper ×2', round.ghost, 6, '#ff7a3c']);
  if (round.frozen > 0) effects.push(['Frozen', round.frozen, 5, '#9adcf5']);
  if (round.focus > 0) effects.push(['Chef’s Focus ×2', round.focus, 8, '#8fe0a0']);
  const pillW = 210 * s;
  effects.forEach(([name, left, total, color], i) => {
    const x = width / 2 + (i - (effects.length - 1) / 2) * (pillW + 14 * s) - pillW / 2;
    const y = 22 * s;
    ctx.save();
    ctx.fillStyle = 'rgba(30,14,8,0.75)';
    ctx.beginPath();
    ctx.roundRect(x, y, pillW, 42 * s, 21 * s);
    ctx.fill();
    ctx.fillStyle = color;
    ctx.globalAlpha = 0.45;
    ctx.beginPath();
    ctx.roundRect(x, y, pillW * Math.max(0.1, left / total), 42 * s, 21 * s);
    ctx.fill();
    ctx.restore();
    label(ctx, name, x + pillW / 2, y + 22 * s, 20 * s, '#fff', 'center');
  });
}

/** The recipe card: the dish, and a picture of each ingredient, bright once collected. */
export function drawRecipe(ctx: Ctx, round: Round, x: number, y: number, s: number, sprites: Map<ItemId, Sprite>): void {
  const tracker = round.recipes;
  const recipe = tracker.recipe;
  if (!recipe) return;

  const needs = Object.entries(recipe.needs) as [VegId, number][];
  const pieces: { id: VegId; have: boolean }[] = [];
  for (const [id, need] of needs) {
    for (let i = 0; i < need; i++) pieces.push({ id, have: i < (tracker.have[id] ?? 0) });
  }

  const cell = 62 * s;
  const w = Math.max(230 * s, pieces.length * cell + 28 * s);
  const h = 168 * s;
  paper(ctx, x, y, w, h);
  brushText(ctx, recipe.name, x + 16 * s, y + 30 * s, 30 * s, INK, { align: 'left' });
  ctx.save();
  ctx.font = `500 ${Math.round(17 * s)}px ${SERIF}`;
  ctx.fillStyle = SEAL;
  ctx.textBaseline = 'middle';
  ctx.fillText(recipe.jp, x + 18 * s, y + 60 * s);
  ctx.restore();

  pieces.forEach((piece, i) => {
    const cx = x + 14 * s + cell * (i + 0.5);
    const cy = y + 108 * s;
    icon(ctx, sprites, piece.id, cx, cy, 20 * s, piece.have ? 1 : 0.3);
    if (piece.have) {
      ctx.save();
      ctx.strokeStyle = SEAL;
      ctx.lineWidth = 4 * s;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.arc(cx, cy, 27 * s, 0, TAU);
      ctx.stroke();
      ctx.restore();
    }
  });

  // Time left to finish the dish.
  const left = Math.max(0, tracker.timeLeft / tracker.duration);
  ctx.save();
  ctx.fillStyle = 'rgba(74,44,22,0.25)';
  ctx.fillRect(x + 14 * s, y + h - 18 * s, w - 28 * s, 6 * s);
  ctx.fillStyle = left < 0.25 ? SEAL : '#4a2c16';
  ctx.fillRect(x + 14 * s, y + h - 18 * s, (w - 28 * s) * left, 6 * s);
  ctx.restore();
}
