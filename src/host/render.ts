import { BONES, L } from '../shared/protocol.ts';
import type { Point } from './games/game.ts';
import type { TrackedPoint } from './player.ts';

const VISIBLE = 0.5;

export function drawBackground(ctx: CanvasRenderingContext2D, w: number, h: number): void {
  const g = ctx.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0, '#141a3a');
  g.addColorStop(1, '#2a1245');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);
}

/** Draws the player as a stick figure. `unit` is their reach, used to size the lines. */
export function drawSkeleton(ctx: CanvasRenderingContext2D, points: TrackedPoint[], unit: number): void {
  ctx.save();
  ctx.lineCap = 'round';
  ctx.strokeStyle = 'rgba(255,255,255,0.55)';
  ctx.lineWidth = Math.max(4, unit * 0.06);

  // One path for all the bones, so see-through lines do not show darker spots where they meet.
  ctx.lineJoin = 'round';
  ctx.beginPath();
  for (const [a, b] of BONES) {
    const p = points[a];
    const q = points[b];
    if (p.visibility < VISIBLE || q.visibility < VISIBLE) continue;
    ctx.moveTo(p.x, p.y);
    ctx.lineTo(q.x, q.y);
  }
  ctx.stroke();

  const nose = points[L.NOSE];
  const le = points[L.L_EAR];
  const re = points[L.R_EAR];
  if (nose.visibility >= VISIBLE) {
    // Ear to ear gives the head size; fall back to a share of reach when an ear is hidden.
    const earSpan = Math.hypot(le.x - re.x, le.y - re.y);
    const r = le.visibility >= VISIBLE && re.visibility >= VISIBLE ? Math.max(earSpan * 0.75, unit * 0.1) : unit * 0.17;
    ctx.beginPath();
    ctx.arc(nose.x, nose.y, r, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.restore();
}

export function drawHands(ctx: CanvasRenderingContext2D, hands: Point[], radius: number): void {
  ctx.save();
  for (const h of hands) {
    const glow = ctx.createRadialGradient(h.x, h.y, 0, h.x, h.y, radius * 2);
    glow.addColorStop(0, 'rgba(255, 209, 102, 0.9)');
    glow.addColorStop(0.5, 'rgba(255, 209, 102, 0.35)');
    glow.addColorStop(1, 'rgba(255, 209, 102, 0)');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(h.x, h.y, radius * 2, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ffd166';
    ctx.beginPath();
    ctx.arc(h.x, h.y, radius, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}
