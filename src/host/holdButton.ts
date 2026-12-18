// Hold-to-select: the hands-free way to press a button. A hand resting on the
// target fills it; taking the hand away drains it.

import type { Point } from './games/game.ts';

export const HOLD_SECONDS = 0.8;

export function touching(hands: Point[], x: number, y: number, radius: number): boolean {
  return hands.some((h) => Math.hypot(h.x - x, h.y - y) <= radius);
}

export class HoldButton {
  /** 0 to 1: how far along the hold is. */
  progress = 0;

  reset(): void {
    this.progress = 0;
  }

  /** Returns true on the frame the hold completes, then starts again from empty. */
  update(dt: number, held: boolean, seconds: number = HOLD_SECONDS): boolean {
    // Letting go drains the hold quickly but not at once, so a jittery hand still gets there.
    this.progress = held ? this.progress + dt / seconds : Math.max(0, this.progress - dt * 2);
    if (this.progress < 1) return false;
    this.progress = 0;
    return true;
  }
}
