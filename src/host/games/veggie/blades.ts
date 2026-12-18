// Each tracked hand is a blade. A blade cuts only while the hand moves fast:
// one swing of the arm is one stroke.

import type { Hand } from '../game.ts';

/** Speeds are in reaches per second, so they suit a player at any distance from the camera. */
export const START_SPEED = 2.0;
/** Lower than the start speed, so a stroke does not flicker on and off near the limit. */
export const STOP_SPEED = 1.0;

/** Speed is measured over this long, because poses arrive less often than the screen redraws. */
const SPEED_WINDOW = 0.1;
const TRAIL_SECONDS = 0.28;
/** A jump this many reaches in one frame is the tracker losing the hand, not a swing. */
const GLITCH_REACHES = 1.5;

export interface TrailPoint {
  x: number;
  y: number;
  age: number;
}

export interface Blade {
  side: 'left' | 'right';
  x: number;
  y: number;
  /** Where the hand was last frame: the path from there to here is what cuts. */
  prevX: number;
  prevY: number;
  vx: number;
  vy: number;
  /** Pixels per second. */
  speed: number;
  active: boolean;
  /** A number unique to the current stroke, or the last one. */
  stroke: number;
  strokeLength: number;
  /** True once this stroke has been reported as a long one. */
  longReported: boolean;
  trail: TrailPoint[];
  history: { x: number; y: number; t: number }[];
}

export interface BladeEvents {
  started: Blade[];
  /** Strokes that have just passed two reaches in length. */
  long: Blade[];
  ended: Blade[];
}

export class Blades {
  readonly blades: Blade[] = [];
  private time = 0;
  private nextStroke = 1;
  private events: BladeEvents = { started: [], long: [], ended: [] };

  clear(): void {
    this.blades.length = 0;
  }

  /** `unit` is the player's reach in pixels. The returned lists are reused on the next call. */
  update(dt: number, hands: Hand[], unit: number): BladeEvents {
    const events = this.events;
    events.started.length = events.long.length = events.ended.length = 0;
    this.time += dt;

    // A hand that has gone out of view takes its blade with it.
    for (let i = this.blades.length - 1; i >= 0; i--) {
      const blade = this.blades[i];
      if (hands.some((h) => h.side === blade.side)) continue;
      if (blade.active) events.ended.push(blade);
      blade.active = false;
      this.blades.splice(i, 1);
    }

    for (const hand of hands) {
      let blade = this.blades.find((b) => b.side === hand.side);
      if (!blade) {
        blade = {
          side: hand.side,
          x: hand.x,
          y: hand.y,
          prevX: hand.x,
          prevY: hand.y,
          vx: 0,
          vy: 0,
          speed: 0,
          active: false,
          stroke: 0,
          strokeLength: 0,
          longReported: false,
          trail: [],
          history: [],
        };
        this.blades.push(blade);
      }
      this.move(blade, hand, dt, unit, events);
    }
    return events;
  }

  private move(blade: Blade, hand: Hand, dt: number, unit: number, events: BladeEvents): void {
    const step = Math.hypot(hand.x - blade.x, hand.y - blade.y);
    if (step > unit * GLITCH_REACHES) {
      if (blade.active) events.ended.push(blade);
      blade.active = false;
      blade.history.length = 0;
      blade.trail.length = 0;
      blade.x = hand.x;
      blade.y = hand.y;
    }

    blade.prevX = blade.x;
    blade.prevY = blade.y;
    blade.x = hand.x;
    blade.y = hand.y;

    const history = blade.history;
    history.push({ x: hand.x, y: hand.y, t: this.time });
    while (history.length > 2 && this.time - history[0].t > SPEED_WINDOW) history.shift();

    const span = this.time - history[0].t;
    if (span >= 0.02) {
      let path = 0;
      for (let i = 1; i < history.length; i++) {
        path += Math.hypot(history[i].x - history[i - 1].x, history[i].y - history[i - 1].y);
      }
      blade.speed = path / span;
      blade.vx = (hand.x - history[0].x) / span;
      blade.vy = (hand.y - history[0].y) / span;
    } else {
      blade.speed = 0;
    }

    for (const p of blade.trail) p.age += dt;
    while (blade.trail.length && blade.trail[0].age > TRAIL_SECONDS) blade.trail.shift();

    if (!blade.active && blade.speed >= START_SPEED * unit) {
      blade.active = true;
      blade.stroke = this.nextStroke++;
      blade.strokeLength = 0;
      blade.longReported = false;
      blade.trail.push({ x: blade.prevX, y: blade.prevY, age: 0 });
      events.started.push(blade);
    } else if (blade.active && blade.speed < STOP_SPEED * unit) {
      blade.active = false;
      events.ended.push(blade);
    }

    if (blade.active) {
      const moved = Math.hypot(blade.x - blade.prevX, blade.y - blade.prevY);
      blade.strokeLength += moved;
      if (moved > 0.5) blade.trail.push({ x: blade.x, y: blade.y, age: 0 });
      if (!blade.longReported && blade.strokeLength > unit * 2) {
        blade.longReported = true;
        events.long.push(blade);
      }
    }
  }
}
