// Camera setup: checks that the phone is placed so the player can be tracked
// wherever a game may ask them to reach, and says how to fix it if not.
// assess() is pure, so the advice can be tested without a browser.

import { L } from '../shared/protocol.ts';
import type { Body } from './games/game.ts';
import type { TrackedPoint } from './player.ts';

/** Where the camera's view sits on the canvas, in pixels. */
export interface Rect {
  left: number;
  top: number;
  width: number;
  height: number;
}

export interface Check {
  label: string;
  ok: boolean;
}

export interface Assessment {
  checks: Check[];
  ready: boolean;
  /** The one thing to do next. */
  advice: string;
}

/** How long the position must stay good before setup finishes by itself. */
export const CALIBRATION_HOLD_SECONDS = 1.5;

const VISIBLE = 0.5;
/** The player's reach must be at least this share of the view's height, or tracking gets rough. */
const MIN_REACH = 0.16;

const LABELS = ['Head in view', 'Hips in view', 'Room to reach up', 'Room to reach sideways', 'Close enough'];

export function assess(frame: Rect, points: TrackedPoint[], body: Body | null): Assessment {
  if (!body) {
    return {
      checks: LABELS.map((label) => ({ label, ok: false })),
      ready: false,
      advice: 'Stand where the phone camera can see you',
    };
  }

  const right = frame.left + frame.width;
  const bottom = frame.top + frame.height;
  const margin = frame.height * 0.03;
  const { reach } = body;

  const nose = points[L.NOSE];
  const headOk = nose.visibility >= VISIBLE && nose.y - reach * 0.2 >= frame.top;

  const lh = points[L.L_HIP];
  const rh = points[L.R_HIP];
  const hipsSeen = lh.visibility >= VISIBLE && rh.visibility >= VISIBLE;
  const hipY = Math.max(lh.y, rh.y);
  const hipsOk = hipsSeen && hipY <= bottom - margin;

  // Space left over on each side once an arm is stretched out. Negative means the hand leaves the view.
  const roomUp = body.y - reach - frame.top;
  const roomLeft = body.x - reach - frame.left;
  const roomRight = right - body.x - reach;
  const upOk = roomUp >= 0;
  const sideOk = roomLeft >= 0 && roomRight >= 0;
  const closeOk = reach >= frame.height * MIN_REACH;

  const checks = [headOk, hipsOk, upOk, sideOk, closeOk].map((ok, i) => ({ label: LABELS[i], ok }));
  const ready = checks.every((c) => c.ok);

  return { checks, ready, advice: ready ? 'Perfect. Hold still…' : advise() };

  function advise(): string {
    const needUp = !upOk || !headOk;
    const needDown = !hipsOk;
    if (needUp && needDown) return 'Step back';
    if (needUp) {
      // Tilting only helps if the hips would still be in view afterwards.
      const shortfall = Math.max(-roomUp, frame.top - (nose.y - reach * 0.2));
      return bottom - margin - hipY >= shortfall ? 'Tilt the phone up' : 'Step back';
    }
    if (needDown) {
      // Hips out of sight: there is no telling how far, so ask for plenty of spare room above.
      const shortfall = hipsSeen ? hipY - (bottom - margin) : reach * 0.5;
      return roomUp >= shortfall ? 'Tilt the phone down' : 'Step back';
    }
    if (!sideOk) {
      // The screen is a mirror, so the player's left and right match the screen's.
      if (roomLeft + roomRight >= 0) return roomLeft < 0 ? 'Move to your right' : 'Move to your left';
      return frame.width < frame.height ? 'Step back, or turn the phone sideways' : 'Step back';
    }
    return 'Come closer';
  }
}

/** Tracks how long the position has been good. */
export class Calibration {
  /** 0 to 1: how close setup is to finishing. */
  progress = 0;

  reset(): void {
    this.progress = 0;
  }

  /** Returns true once the position has been good for long enough. */
  update(dt: number, ready: boolean): boolean {
    // A brief wobble costs some progress, not all of it.
    this.progress = ready ? this.progress + dt / CALIBRATION_HOLD_SECONDS : Math.max(0, this.progress - dt * 2);
    return this.progress >= 1;
  }
}

const GOOD = '#7ae582';
const BAD = '#ff8c69';

export function drawCalibration(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  frame: Rect,
  body: Body | null,
  result: Assessment,
  progress: number,
): void {
  const s = Math.min(width, height) / 720;
  const colour = result.ready ? GOOD : 'rgba(255,255,255,0.7)';
  ctx.save();

  // What the camera sees. Outside this box the player cannot be tracked.
  ctx.fillStyle = 'rgba(255,255,255,0.05)';
  ctx.fillRect(frame.left, frame.top, frame.width, frame.height);
  const inset = 3 * s;
  ctx.strokeStyle = colour;
  ctx.lineWidth = 4 * s;
  ctx.setLineDash([18 * s, 12 * s]);
  ctx.strokeRect(frame.left + inset, frame.top + inset, frame.width - inset * 2, frame.height - inset * 2);

  // How far the player's hands can get. It should fit inside the box.
  if (body) {
    ctx.strokeStyle = result.ready ? GOOD : BAD;
    ctx.lineWidth = 3 * s;
    ctx.beginPath();
    ctx.arc(body.x, body.y, body.reach, Math.PI, Math.PI * 2);
    ctx.stroke();
  }
  ctx.setLineDash([]);

  // Checklist, in the top left corner.
  const x = 32 * s;
  let y = 56 * s;
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  ctx.shadowColor = 'rgba(0,0,0,0.8)';
  ctx.shadowBlur = 8 * s;
  ctx.fillStyle = '#fff';
  ctx.font = `800 ${Math.round(40 * s)}px system-ui, sans-serif`;
  ctx.fillText('Camera setup', x, y);
  y += 52 * s;
  ctx.font = `500 ${Math.round(24 * s)}px system-ui, sans-serif`;
  for (const check of result.checks) {
    ctx.fillStyle = check.ok ? GOOD : BAD;
    ctx.fillText(check.ok ? '✓' : '✗', x, y);
    ctx.fillStyle = '#fff';
    ctx.fillText(check.label, x + 32 * s, y);
    y += 36 * s;
  }
  ctx.fillStyle = 'rgba(255,255,255,0.6)';
  ctx.font = `500 ${Math.round(18 * s)}px system-ui, sans-serif`;
  ctx.fillText('Press S to skip', x, y + 12 * s);
  ctx.shadowBlur = 0;

  // Fills up while the position stays good.
  if (progress > 0) {
    const barW = 320 * s;
    const barH = 12 * s;
    const barX = (width - barW) / 2;
    // Sits just above the advice message at the bottom of the page.
    const barY = height - 130;
    ctx.fillStyle = 'rgba(255,255,255,0.25)';
    ctx.beginPath();
    ctx.roundRect(barX, barY, barW, barH, barH / 2);
    ctx.fill();
    ctx.fillStyle = GOOD;
    ctx.beginPath();
    ctx.roundRect(barX, barY, barW * Math.min(progress, 1), barH, barH / 2);
    ctx.fill();
  }

  ctx.restore();
}
