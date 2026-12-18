// Ink-brush marks: the blade's trail, and lettering that looks brushed on.

import type { TrailPoint } from '../blades.ts';

type Ctx = CanvasRenderingContext2D;

export const SERIF = '"Hiragino Mincho ProN", "Yu Mincho", "Noto Serif JP", "Songti SC", Georgia, serif';

/** How long a trail point lasts; must match the blades' own trail time. */
const TRAIL_SECONDS = 0.28;

/**
 * The blade's trail: thin where the swing began, swelling, then tapering to a
 * point at the hand, like one stroke of a loaded brush.
 */
export function drawTrail(ctx: Ctx, trail: TrailPoint[], width: number, edge: string, core = '#fffdf4'): void {
  const n = trail.length;
  if (n < 2) return;

  // Measure along the stroke by distance, not by point: a slowing hand leaves
  // its points bunched together, and the brush shape must not bunch with them.
  const along: number[] = [0];
  for (let i = 1; i < n; i++) along.push(along[i - 1] + Math.hypot(trail[i].x - trail[i - 1].x, trail[i].y - trail[i - 1].y));
  const total = along[n - 1] || 1;

  const left: number[] = [];
  const right: number[] = [];
  for (let i = 0; i < n; i++) {
    const p = trail[i];
    const a = trail[Math.max(0, i - 1)];
    const b = trail[Math.min(n - 1, i + 1)];
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const length = Math.hypot(dx, dy) || 1;
    const t = along[i] / total;
    // Swell to full width three quarters of the way along, then come to a point.
    const taper = t < 0.75 ? (t / 0.75) ** 0.8 : 1 - ((t - 0.75) / 0.25) ** 2 * 0.9;
    const w = width * taper * Math.max(0, 1 - p.age / TRAIL_SECONDS);
    left.push(p.x - (dy / length) * w, p.y + (dx / length) * w);
    right.push(p.x + (dy / length) * w, p.y - (dx / length) * w);
  }

  const outline = (shrink: number) => {
    ctx.beginPath();
    for (let i = 0; i < n; i++) {
      const cx = (left[i * 2] + right[i * 2]) / 2;
      const cy = (left[i * 2 + 1] + right[i * 2 + 1]) / 2;
      const x = cx + (left[i * 2] - cx) * shrink;
      const y = cy + (left[i * 2 + 1] - cy) * shrink;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    for (let i = n - 1; i >= 0; i--) {
      const cx = (left[i * 2] + right[i * 2]) / 2;
      const cy = (left[i * 2 + 1] + right[i * 2 + 1]) / 2;
      ctx.lineTo(cx + (right[i * 2] - cx) * shrink, cy + (right[i * 2 + 1] - cy) * shrink);
    }
    ctx.closePath();
  };

  ctx.save();
  ctx.lineJoin = 'round';
  ctx.shadowColor = edge;
  ctx.shadowBlur = width * 1.5;
  ctx.fillStyle = edge;
  outline(1);
  ctx.fill();
  ctx.shadowBlur = 0;
  ctx.fillStyle = core;
  outline(0.5);
  ctx.fill();
  ctx.restore();
}

interface Lettering {
  canvas: HTMLCanvasElement;
  width: number;
  height: number;
}

const cache = new Map<string, Lettering>();

function hash(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return h >>> 0;
}

function letter(text: string, size: number, color: string): Lettering {
  const key = `${size}|${color}|${text}`;
  const hit = cache.get(key);
  if (hit) return hit;
  // Lettering is for titles and labels, which repeat. If something feeds it endless new strings, start over.
  if (cache.size > 300) cache.clear();

  const font = `900 ${size}px ${SERIF}`;
  const canvas = document.createElement('canvas');
  const c = canvas.getContext('2d')!;
  c.font = font;
  const pad = size * 0.5;
  const width = Math.ceil(c.measureText(text).width + pad * 2);
  const height = Math.ceil(size * 1.5 + pad);
  canvas.width = width;
  canvas.height = height;

  c.font = font;
  c.textBaseline = 'middle';
  c.textAlign = 'center';
  c.fillStyle = color;
  // Leaning forward a little, as fast brushwork does.
  c.setTransform(1, 0, -0.14, 1, height * 0.07, 0);
  c.fillText(text, width / 2, height / 2);
  c.setTransform(1, 0, 0, 1, 0, 0);

  // Dry-brush: thin streaks where the bristles ran out of ink.
  let seed = hash(key);
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  c.globalCompositeOperation = 'destination-out';
  c.lineCap = 'round';
  const streaks = Math.round((width / size) * 7);
  for (let i = 0; i < streaks; i++) {
    const x = rand() * width;
    const y = height * (0.2 + rand() * 0.6);
    const length = size * (0.25 + rand() * 0.6);
    c.strokeStyle = `rgba(0,0,0,${0.25 + rand() * 0.45})`;
    c.lineWidth = Math.max(1, size * (0.012 + rand() * 0.025));
    c.beginPath();
    c.moveTo(x, y);
    c.lineTo(x + length, y - length * 0.18);
    c.stroke();
  }
  // And a few flecks of ink around the letters.
  c.globalCompositeOperation = 'source-over';
  c.fillStyle = color;
  for (let i = 0; i < 5; i++) {
    c.globalAlpha = 0.5 + rand() * 0.4;
    c.beginPath();
    c.arc(pad * 0.5 + rand() * (width - pad), height * (0.15 + rand() * 0.7), size * (0.012 + rand() * 0.03), 0, Math.PI * 2);
    c.fill();
  }

  const made = { canvas, width, height };
  cache.set(key, made);
  return made;
}

export interface BrushOptions {
  align?: 'left' | 'center' | 'right';
  alpha?: number;
  /** Stretches the lettering about its centre, for a stamp-on effect. */
  scale?: number;
  rotate?: number;
  /** A darker copy underneath, so light lettering stays readable on a busy scene. */
  shadow?: string;
}

/** Draws brushed lettering with its middle (or left or right end) at (x, y). */
export function brushText(ctx: Ctx, text: string, x: number, y: number, size: number, color: string, options: BrushOptions = {}): void {
  // Sizes are rounded so that a slowly resizing window does not fill the cache.
  const px = Math.max(8, Math.round(size / 4) * 4);
  const made = letter(text, px, color);
  const pad = px * 0.5;
  const align = options.align ?? 'center';
  const offset = align === 'center' ? 0 : align === 'left' ? made.width / 2 - pad : -(made.width / 2 - pad);

  ctx.save();
  ctx.translate(x + offset, y);
  if (options.rotate) ctx.rotate(options.rotate);
  if (options.scale !== undefined) ctx.scale(options.scale, options.scale);
  ctx.globalAlpha *= options.alpha ?? 1;
  if (options.shadow) {
    const under = letter(text, px, options.shadow);
    const d = px * 0.05;
    ctx.drawImage(under.canvas, -made.width / 2 + d, -made.height / 2 + d);
  }
  ctx.drawImage(made.canvas, -made.width / 2, -made.height / 2);
  ctx.restore();
}
