// Turns the pose frames arriving from the phone into what a game needs:
// where the player's hands and body are on the canvas.

import { decodeFrame, FRAME_FLOATS, L, LANDMARK_COUNT } from '../shared/protocol.ts';
import type { Rect } from './calibration.ts';
import type { Body, GameInput, Hand, Point } from './games/game.ts';

export interface TrackedPoint extends Point {
  /** 0 to 1: how sure the tracker is that this joint is in view. */
  visibility: number;
}

const VISIBLE = 0.5;
/** How much of each new frame to take. Lower is smoother but lags more. */
const SMOOTHING = 0.6;
/** Hands move fastest and are what games aim with, so they follow the camera more closely. */
const HAND_SMOOTHING = 0.9;
const FIRST_HAND_FLOAT = L.L_WRIST * 3;
const END_HAND_FLOAT = (L.R_INDEX + 1) * 3;
/** With no frame for this long, the phone has stalled or gone. */
const STALE_MS = 1000;

export class Player {
  /** Camera frame width / height, as reported by the phone. */
  aspect = 3 / 4;
  /** Joints in canvas pixels, valid after layout(). */
  readonly points: TrackedPoint[] = Array.from({ length: LANDMARK_COUNT }, () => ({ x: 0, y: 0, visibility: 0 }));

  /** Where the camera's view sits on the canvas, valid after layout(). */
  readonly frame: Rect = { left: 0, top: 0, width: 0, height: 0 };

  private smooth = new Float32Array(FRAME_FLOATS);
  private inView = false;
  private lastFrame = -Infinity;
  private reach = 0;

  onFrame(data: ArrayBuffer, now: number): void {
    this.lastFrame = now;
    const frame = decodeFrame(data);
    if (!frame) {
      this.inView = false;
      return;
    }
    if (!this.inView) {
      this.smooth.set(frame);
    } else {
      for (let i = 0; i < FRAME_FLOATS; i++) {
        const k = i >= FIRST_HAND_FLOAT && i < END_HAND_FLOAT ? HAND_SMOOTHING : SMOOTHING;
        this.smooth[i] += (frame[i] - this.smooth[i]) * k;
      }
    }
    this.inView = true;
  }

  /** Forget the pose, for when the phone leaves. */
  reset(): void {
    this.inView = false;
    this.lastFrame = -Infinity;
  }

  /** True while pose frames are arriving, whether or not anyone is in view. */
  receiving(now: number): boolean {
    return now - this.lastFrame < STALE_MS;
  }

  /** True while a person is being tracked. */
  tracked(now: number): boolean {
    return this.inView && this.receiving(now);
  }

  /** Places the joints on a canvas of the given size and returns the game's view of the player. */
  layout(width: number, height: number, now: number): GameInput {
    // Fit the camera frame inside the canvas, centred.
    const frameW = Math.min(width, height * this.aspect);
    const frameH = frameW / this.aspect;
    const left = (width - frameW) / 2;
    const top = (height - frameH) / 2;
    Object.assign(this.frame, { left, top, width: frameW, height: frameH });

    if (!this.tracked(now)) return { width, height, hands: [], body: null };

    // Flip left to right, so the player sees themselves as in a mirror.
    for (let i = 0; i < LANDMARK_COUNT; i++) {
      const p = this.points[i];
      p.x = left + (1 - this.smooth[i * 3]) * frameW;
      p.y = top + this.smooth[i * 3 + 1] * frameH;
      p.visibility = this.smooth[i * 3 + 2];
    }

    return { width, height, hands: this.hands(), body: this.body() };
  }

  private hands(): Hand[] {
    const hands: Hand[] = [];
    for (const [side, wrist, pinky, index] of [
      ['left', L.L_WRIST, L.L_PINKY, L.L_INDEX],
      ['right', L.R_WRIST, L.R_PINKY, L.R_INDEX],
    ] as const) {
      const w = this.points[wrist];
      if (w.visibility < VISIBLE) continue;
      // The middle of the palm, not the wrist: it is what people feel they touch with.
      const p = this.points[pinky];
      const i = this.points[index];
      hands.push({ side, x: (w.x + p.x + i.x) / 3, y: (w.y + p.y + i.y) / 3 });
    }
    return hands;
  }

  private body(): Body | null {
    const ls = this.points[L.L_SHOULDER];
    const rs = this.points[L.R_SHOULDER];
    if (ls.visibility < VISIBLE || rs.visibility < VISIBLE) return null;

    const x = (ls.x + rs.x) / 2;
    const y = (ls.y + rs.y) / 2;

    // Arm's reach is about 1.7 shoulder widths. Shoulders narrow on screen when the
    // player turns sideways, so the torso length is used as a second opinion.
    let size = Math.hypot(ls.x - rs.x, ls.y - rs.y);
    const lh = this.points[L.L_HIP];
    const rh = this.points[L.R_HIP];
    if (lh.visibility >= VISIBLE && rh.visibility >= VISIBLE) {
      const torso = Math.hypot((lh.x + rh.x) / 2 - x, (lh.y + rh.y) / 2 - y);
      size = Math.max(size, torso * 0.7);
    }
    const reach = size * 1.7;
    // Changes slowly, so bubbles do not jump about as the estimate wobbles.
    this.reach = this.reach === 0 ? reach : this.reach + (reach - this.reach) * 0.05;

    return { x, y, reach: this.reach };
  }
}
