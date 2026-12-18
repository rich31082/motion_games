// One round of play: what is in the air, what the blades hit, and the score.
// It draws nothing and makes no sound; it reports what happened as events,
// and the game turns those into pictures and noise.

import type { GameInput } from '../game.ts';
import type { Blade } from './blades.ts';
import { type ItemId, type ItemSpec, type SpecialId, spec, VEG_IDS, vegOf } from './catalogue.ts';
import { precision, sliceCircle } from './geometry.ts';
import type { Mode } from './modes.ts';
import { Pool, type Poolable } from './pool.ts';
import { type Recipe, recipeBonus, RecipeTracker } from './recipes.ts';
import { Chains, CLEAN_PRECISION, COMBO_MIN, comboBonus, cutPoints, type FinishedChain } from './scoring.ts';
import { type Launch, planLaunch, Spawner, type Zone } from './spawner.ts';

export const GHOST_SECONDS = 6;
export const FROZEN_SECONDS = 5;
export const FOCUS_SECONDS = 8;
const RECIPE_GAP_SECONDS = 12;
const EMPEROR_REWARD = 200;
const EMPEROR_SHOWER = 7;

export interface Item extends Poolable {
  spec: ItemSpec;
  x: number;
  y: number;
  vx: number;
  vy: number;
  rot: number;
  spin: number;
  /** Radius in pixels. */
  r: number;
  gravity: number;
  cutsLeft: number;
  /** The stroke that last hit it, so one swing cannot count twice. */
  lastStroke: number;
  /** False for bonus vegetables: dropping one costs nothing. */
  costly: boolean;
  /** Counts down after a hit that did not finish it, for a flash. */
  flash: number;
}

/** A copy of an item at the moment something happened to it. The item itself may be reused at once. */
export interface Snapshot {
  spec: ItemSpec;
  x: number;
  y: number;
  vx: number;
  vy: number;
  rot: number;
  spin: number;
  r: number;
}

export type RoundEvent =
  | { type: 'launch'; item: Snapshot }
  | {
      type: 'cut';
      item: Snapshot;
      angle: number;
      offset: number;
      clean: boolean;
      points: number;
      chain: number;
      bladeVx: number;
      bladeVy: number;
      /** False for a hit on the Emperor's Pumpkin that did not finish it. */
      final: boolean;
      /** True when the recipe did not want it (Master Chef). */
      wrong: boolean;
    }
  | { type: 'hazard'; item: Snapshot; angle: number; penalty: number }
  | { type: 'miss'; item: Snapshot }
  | { type: 'combo'; count: number; bonus: number; x: number; y: number }
  | { type: 'special'; id: SpecialId; x: number; y: number }
  | { type: 'recipeOffer'; recipe: Recipe }
  | { type: 'recipeProgress' }
  | { type: 'recipeDone'; recipe: Recipe; bonus: number }
  | { type: 'recipeExpired' }
  | { type: 'lifeLost'; livesLeft: number }
  | { type: 'over' };

export interface Stats {
  sliced: number;
  clean: number;
  missed: number;
  hazards: number;
  bestCombo: number;
  recipes: number;
  seconds: number;
}

function blankItem(): Item {
  return {
    active: false,
    spec: spec('carrot'),
    x: 0,
    y: 0,
    vx: 0,
    vy: 0,
    rot: 0,
    spin: 0,
    r: 0,
    gravity: 0,
    cutsLeft: 1,
    lastStroke: 0,
    costly: true,
    flash: 0,
  };
}

function snapshot(item: Item): Snapshot {
  return { spec: item.spec, x: item.x, y: item.y, vx: item.vx, vy: item.vy, rot: item.rot, spin: item.spin, r: item.r };
}

const clamp = (v: number, lo: number, hi: number) => Math.min(Math.max(v, lo), hi);

export class Round {
  readonly mode: Mode;
  readonly items = new Pool<Item>(32, blankItem);
  /** What happened in the last update. Read it before the next one. */
  readonly events: RoundEvent[] = [];
  readonly recipes = new RecipeTracker();
  readonly stats: Stats = { sliced: 0, clean: 0, missed: 0, hazards: 0, bestCombo: 0, recipes: 0, seconds: 0 };

  score = 0;
  lives: number;
  timeLeft: number;
  over = false;

  /** Seconds left of each temporary effect. */
  ghost = 0;
  frozen = 0;
  focus = 0;

  /** 0 to 1: how well the player is keeping up lately. Eases the pace after misses. */
  skill = 0.8;

  private rng: () => number;
  private spawner: Spawner;
  private pending: Launch[] = [];
  private chains = new Chains();
  private finished: FinishedChain[] = [];
  private recipeIn: number;
  private blades: Blade[] = [];
  private offered: Recipe | null = null;

  constructor(mode: Mode, rng: () => number = Math.random) {
    this.mode = mode;
    this.rng = rng;
    this.spawner = new Spawner(rng);
    this.lives = mode.lives;
    this.timeLeft = mode.seconds;
    this.recipeIn = mode.recipes === 'always' ? 1 : RECIPE_GAP_SECONDS;
  }

  get wave(): number {
    return this.spawner.wave;
  }

  /** How fast the world runs: quicker under the Ghost Pepper, slower under the Frozen Cucumber. */
  get speed(): number {
    return (this.ghost > 0 ? 1.3 : 1) * (this.frozen > 0 ? 0.45 : 1);
  }

  get multiplier(): number {
    return (this.ghost > 0 ? 2 : 1) * (this.focus > 0 ? 2 : 1);
  }

  /** 0 (gentle) to 1 (frantic). */
  get difficulty(): number {
    switch (this.mode.id) {
      case 'trial':
        // Rises with each wave, held back while the player is dropping things.
        return clamp((this.spawner.wave / 24) * (0.55 + 0.45 * this.skill), 0, 1);
      case 'clock':
        return 0.35 + 0.5 * (1 - this.timeLeft / this.mode.seconds);
      case 'zen':
        return 0.2;
      case 'chef':
        return Math.min(1, 0.2 + this.recipes.completed * 0.12);
    }
  }

  update(dt: number, input: GameInput, blades: Blade[]): void {
    this.events.length = 0;
    if (this.over) return;
    this.blades = blades;

    const unit = input.body?.reach ?? Math.min(input.width, input.height) * 0.3;
    const zone: Zone = {
      x: input.body?.x ?? input.width / 2,
      y: input.body?.y ?? input.height * 0.45,
      unit,
      width: input.width,
      height: input.height,
    };

    // Effects and the clock run in real time; the world runs at its own speed.
    const worldDt = dt * this.speed;
    this.ghost = Math.max(0, this.ghost - dt);
    this.frozen = Math.max(0, this.frozen - dt);
    this.focus = Math.max(0, this.focus - dt);
    this.stats.seconds += dt;

    if (this.mode.seconds > 0) {
      this.timeLeft -= dt;
      if (this.timeLeft <= 0) {
        this.timeLeft = 0;
        this.finish();
        return;
      }
    }

    this.updateRecipe(dt);
    this.spawn(worldDt, zone);
    this.fly(worldDt, input.height);
    this.cut(unit);

    this.chains.collect(this.stats.seconds, this.activeStroke, this.finished);
    this.awardCombos();
  }

  /** Ends the round now (the player quit, or the rules say so). */
  finish(): void {
    if (this.over) return;
    this.chains.collect(Infinity, () => 0, this.finished);
    this.awardCombos();
    this.over = true;
    this.events.push({ type: 'over' });
  }

  private activeStroke = (side: string): number => {
    const blade = this.blades.find((b) => b.side === side);
    return blade?.active ? blade.stroke : 0;
  };

  private updateRecipe(dt: number): void {
    if (this.mode.recipes === 'none') return;
    if (this.recipes.recipe) {
      if (this.recipes.update(dt)) {
        this.events.push({ type: 'recipeExpired' });
        this.recipeIn = this.mode.recipes === 'always' ? 1.5 : RECIPE_GAP_SECONDS;
        if (this.mode.wrongCostsLife) this.loseLife();
      }
      return;
    }
    this.recipeIn -= dt;
    if (this.recipeIn <= 0) {
      this.offered = this.recipes.offer(this.rng, this.mode.recipeSeconds);
      this.events.push({ type: 'recipeOffer', recipe: this.offered });
    }
  }

  private spawn(dt: number, zone: Zone): void {
    this.spawner.update(
      dt,
      { difficulty: this.difficulty, airborne: this.items.activeCount, needs: this.recipes.missing(), mode: this.mode },
      this.pending,
    );
    for (let i = this.pending.length - 1; i >= 0; i--) {
      const launch = this.pending[i];
      launch.delay -= dt;
      if (launch.delay > 0) continue;
      this.pending.splice(i, 1);
      this.launch(launch.id, zone);
    }
  }

  private launch(id: ItemId, zone: Zone): void {
    const item = this.items.acquire();
    const s = spec(id);
    const flight = planLaunch(s, zone, this.rng);
    item.spec = s;
    item.x = flight.x;
    item.y = flight.y;
    item.vx = flight.vx;
    item.vy = flight.vy;
    item.rot = this.rng() * Math.PI * 2;
    item.spin = flight.spin;
    item.r = s.radius * zone.unit;
    item.gravity = flight.gravity;
    item.cutsLeft = s.cuts;
    item.lastStroke = 0;
    item.costly = s.kind === 'veg';
    item.flash = 0;
    this.events.push({ type: 'launch', item: snapshot(item) });
  }

  private fly(dt: number, height: number): void {
    for (const item of this.items.items) {
      if (!item.active) continue;
      item.vy += item.gravity * dt;
      item.x += item.vx * dt;
      item.y += item.vy * dt;
      item.rot += item.spin * dt;
      item.flash = Math.max(0, item.flash - dt);

      if (item.vy > 0 && item.y - item.r > height) {
        item.active = false;
        this.events.push({ type: 'miss', item: snapshot(item) });
        if (item.costly) {
          this.stats.missed += 1;
          this.skill += (0 - this.skill) * 0.15;
          if (this.mode.missCostsLife) this.loseLife();
        }
      }
    }
  }

  private cut(unit: number): void {
    // The recipe reward is a wider blade, which forgives a near miss.
    const bladeWidth = unit * (this.focus > 0 ? 0.14 : 0.07);
    for (const blade of this.blades) {
      if (!blade.active) continue;
      const fallback = Math.atan2(blade.vy, blade.vx);
      for (const item of this.items.items) {
        if (!item.active || item.lastStroke === blade.stroke) continue;
        const hit = sliceCircle(blade.prevX, blade.prevY, blade.x, blade.y, item.x, item.y, item.r + bladeWidth, fallback);
        if (!hit) continue;
        item.lastStroke = blade.stroke;
        if (item.spec.kind === 'hazard') this.hitHazard(item, blade, hit.angle);
        else this.slice(item, blade, hit.angle, hit.offset, unit);
        if (this.over) return;
      }
    }
  }

  private hitHazard(item: Item, blade: Blade, angle: number): void {
    item.active = false;
    this.chains.break(blade.side);
    this.stats.hazards += 1;
    const penalty = Math.min(this.score, this.mode.hazardPenalty);
    this.score -= penalty;
    this.events.push({ type: 'hazard', item: snapshot(item), angle, penalty });
    if (this.mode.lives > 0) this.loseLife();
  }

  private slice(item: Item, blade: Blade, angle: number, offset: number, unit: number): void {
    const base = { item: snapshot(item), angle, offset, bladeVx: blade.vx, bladeVy: blade.vy };

    // The Emperor's Pumpkin takes several swings. Each one knocks it back up.
    if (item.cutsLeft > 1) {
      item.cutsLeft -= 1;
      item.flash = 0.15;
      item.vy = Math.min(item.vy, 0) - unit * 0.9;
      item.spin = -item.spin * 1.2;
      const points = cutPoints(item.spec.points, false, 1, this.multiplier);
      this.score += points;
      this.events.push({ type: 'cut', ...base, clean: false, points, chain: 1, final: false, wrong: false });
      return;
    }

    item.active = false;
    const veg = vegOf(item.spec)!;
    const result = this.recipes.cut(veg);

    if (this.mode.wrongCostsLife && result === 'wrong' && item.spec.kind === 'veg') {
      this.chains.break(blade.side);
      this.events.push({ type: 'cut', ...base, clean: false, points: 0, chain: 0, final: true, wrong: true });
      this.loseLife();
      return;
    }

    const clean = precision(offset, item.r) >= CLEAN_PRECISION;
    const chain = this.chains.cut(blade.side, blade.stroke, this.stats.seconds, item.x, item.y, this.finished);
    const points = cutPoints(item.spec.points, clean, chain, this.multiplier);
    this.score += points;
    this.stats.sliced += 1;
    if (clean) this.stats.clean += 1;
    this.skill += (1 - this.skill) * 0.08;
    this.events.push({ type: 'cut', ...base, clean, points, chain, final: true, wrong: false });

    if (item.spec.kind === 'special') this.applySpecial(item, unit);

    if (result === 'needed') {
      this.events.push({ type: 'recipeProgress' });
    } else if (result === 'complete') {
      this.completeRecipe();
    }
  }

  private completeRecipe(): void {
    // The tracker has already cleared the dish, so use our own note of what was on offer.
    const recipe = this.offered!;
    const bonus = recipeBonus(recipe) * this.multiplier;
    this.score += bonus;
    this.stats.recipes += 1;
    this.focus = FOCUS_SECONDS;
    this.recipeIn = this.mode.recipes === 'always' ? 1.5 : RECIPE_GAP_SECONDS;
    this.events.push({ type: 'recipeDone', recipe, bonus });
  }

  private applySpecial(item: Item, unit: number): void {
    const id = item.spec.id as SpecialId;
    this.events.push({ type: 'special', id, x: item.x, y: item.y });
    if (id === 'ghostPepper') this.ghost = GHOST_SECONDS;
    else if (id === 'frozenCucumber') this.frozen = FROZEN_SECONDS;
    else if (id === 'emperorPumpkin') {
      this.score += EMPEROR_REWARD * this.multiplier;
      // A shower of bonus vegetables, thrown up and out from where the pumpkin burst.
      for (let i = 0; i < EMPEROR_SHOWER; i++) {
        const s = spec(VEG_IDS[Math.floor(this.rng() * VEG_IDS.length)]);
        const bonus = this.items.acquire();
        bonus.spec = s;
        bonus.x = item.x;
        bonus.y = item.y;
        bonus.vx = (this.rng() * 2 - 1) * unit * 1.1;
        bonus.vy = -(1.3 + this.rng() * 0.9) * unit;
        bonus.rot = this.rng() * Math.PI * 2;
        bonus.spin = (this.rng() * 2 - 1) * 4;
        bonus.r = s.radius * unit * 0.85;
        bonus.gravity = item.gravity * 0.75;
        bonus.cutsLeft = 1;
        bonus.lastStroke = item.lastStroke;
        bonus.costly = false;
        bonus.flash = 0;
      }
    }
  }

  private awardCombos(): void {
    for (const chain of this.finished) {
      if (chain.count > this.stats.bestCombo) this.stats.bestCombo = chain.count;
      if (chain.count < COMBO_MIN) continue;
      const bonus = comboBonus(chain.count, this.multiplier);
      this.score += bonus;
      this.events.push({ type: 'combo', count: chain.count, bonus, x: chain.x, y: chain.y });
    }
    this.finished.length = 0;
  }

  private loseLife(): void {
    if (this.mode.lives === 0 || this.over) return;
    this.lives -= 1;
    this.events.push({ type: 'lifeLost', livesLeft: this.lives });
    if (this.lives <= 0) this.finish();
  }
}
