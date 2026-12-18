// Decides what gets thrown and when, and works out each throw's flight.

import { HAZARDS, type ItemId, type ItemSpec, VEG_IDS, type VegId } from './catalogue.ts';
import type { Mode } from './modes.ts';

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const clamp = (v: number, lo: number, hi: number) => Math.min(Math.max(v, lo), hi);

/** Downward pull, in reaches per second squared. Gentle, because arms are slower than fingers. */
export const GRAVITY = 3.0;

/** The furthest, in reaches, that a throw from the side of the screen may travel to its peak. */
const SIDE_RANGE = 2.6;

export interface Launch {
  id: ItemId;
  /** Seconds from now. */
  delay: number;
}

export interface SpawnContext {
  /** 0 (gentle) to 1 (frantic). */
  difficulty: number;
  /** Things in the air now. */
  airborne: number;
  /** Vegetables the current recipe still lacks. */
  needs: VegId[];
  mode: Mode;
}

export class Spawner {
  wave = 0;
  private timer = 1.2;
  private rng: () => number;

  constructor(rng: () => number = Math.random) {
    this.rng = rng;
  }

  /** Adds this frame's throws, if a wave is due, to `out`. */
  update(dt: number, context: SpawnContext, out: Launch[]): void {
    this.timer -= dt;
    if (this.timer > 0) return;

    const { difficulty: d, mode, needs } = context;
    // Too much in the air already: let the player catch up.
    if (context.airborne >= Math.round(lerp(3, 6, d))) {
      this.timer = 0.3;
      return;
    }

    this.wave += 1;
    const rng = this.rng;
    // A round opens gently: one at a time, then pairs, before full waves.
    const most = this.wave <= 2 ? 1 : this.wave <= 4 ? 2 : 5;
    const count = Math.min(most, 1 + Math.floor(rng() * lerp(1.6, 4.2, d)));
    // The first few waves are all vegetables, so a new player learns to slice before learning to hold back.
    const hazardChance = mode.hazards && this.wave > 3 ? lerp(0.06, 0.22, d) : 0;
    const specialChance = mode.specials.length > 0 && this.wave > 4 ? 0.05 : 0;
    const recipeBias = mode.recipes === 'always' ? 0.55 : 0.4;

    let hazards = 0;
    let special = false;
    for (let i = 0; i < count; i++) {
      let id: ItemId;
      // Never a wave of nothing but hazards.
      if (i > 0 && hazards < Math.ceil(count / 2) && rng() < hazardChance) {
        id = HAZARDS[Math.floor(rng() * HAZARDS.length)].id;
        hazards += 1;
      } else if (!special && rng() < specialChance) {
        id = mode.specials[Math.floor(rng() * mode.specials.length)];
        special = true;
      } else if (needs.length > 0 && rng() < recipeBias) {
        id = needs[Math.floor(rng() * needs.length)];
      } else {
        id = VEG_IDS[Math.floor(rng() * VEG_IDS.length)];
      }
      out.push({ id, delay: i * lerp(0.38, 0.16, d) * (0.8 + 0.4 * rng()) });
    }

    this.timer = lerp(2.8, 1.5, d) + count * 0.15;
  }
}

/** Where the player is and how big, in pixels. Throws are aimed at this. */
export interface Zone {
  x: number;
  y: number;
  unit: number;
  width: number;
  height: number;
}

export interface Flight {
  x: number;
  y: number;
  vx: number;
  vy: number;
  spin: number;
  gravity: number;
  /** The top of the arc. */
  apexX: number;
  apexY: number;
}

/**
 * Plans a throw from the bottom or a side of the screen whose highest point
 * is within the player's reach. Heavy things peak lower and fall faster.
 */
export function planLaunch(item: ItemSpec, zone: Zone, rng: () => number): Flight {
  const { unit, width, height } = zone;
  const r = item.radius * unit;
  const gravity = GRAVITY * unit * (0.85 + 0.15 * item.mass);

  const apexX = clamp(zone.x + (rng() * 2 - 1) * unit * 0.95, r, width - r);
  const heaviness = (item.mass - 1) * 0.2;
  let apexY = zone.y + (lerp(-0.85, 0.15, rng()) + heaviness) * unit;
  apexY = clamp(apexY, r + height * 0.04, height - r * 2);

  let x: number;
  let y: number;
  // From a side, but only one that is near enough: across a wide screen the
  // vegetable would have to cross too fast to be hit.
  const fromLeft = rng() < 0.5;
  const sideX = fromLeft ? -r : width + r;
  if (rng() < 0.3 && Math.abs(sideX - apexX) <= unit * SIDE_RANGE) {
    x = sideX;
    y = clamp(zone.y + (0.5 + 0.5 * rng()) * unit, apexY + unit * 0.4, height);
  } else {
    x = clamp(apexX + (rng() * 2 - 1) * unit * 0.9, r, width - r);
    y = height + r;
  }

  const rise = Math.max(y - apexY, unit * 0.3);
  const vy = -Math.sqrt(2 * gravity * rise);
  const timeUp = -vy / gravity;
  return {
    x,
    y,
    vx: (apexX - x) / timeUp,
    vy,
    spin: ((rng() * 2 - 1) * 3.2) / item.mass,
    gravity,
    apexX,
    apexY: y - rise,
  };
}
