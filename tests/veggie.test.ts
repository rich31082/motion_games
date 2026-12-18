import { describe, expect, test } from 'vitest';
import type { GameInput, Hand } from '../src/host/games/game.ts';
import { Blades, START_SPEED } from '../src/host/games/veggie/blades.ts';
import { ALL_ITEMS, spec, VEGETABLES } from '../src/host/games/veggie/catalogue.ts';
import { precision, sliceCircle } from '../src/host/games/veggie/geometry.ts';
import { mode } from '../src/host/games/veggie/modes.ts';
import { Pool } from '../src/host/games/veggie/pool.ts';
import { recipeBonus, RECIPES, RecipeTracker } from '../src/host/games/veggie/recipes.ts';
import { type Item, Round, type RoundEvent } from '../src/host/games/veggie/round.ts';
import { Chains, comboBonus, cutPoints, type FinishedChain } from '../src/host/games/veggie/scoring.ts';
import { planLaunch, Spawner, type Launch, type Zone } from '../src/host/games/veggie/spawner.ts';
import { blankSave, loadSave, recordRound, storeSave, type Store } from '../src/host/games/veggie/storage.ts';

const STEP = 1 / 60;
const UNIT = 250;

function seeded(seed = 1): () => number {
  let s = seed;
  return () => {
    s = (s * 1664525 + 1013904223) % 4294967296;
    return s / 4294967296;
  };
}

function input(hands: Hand[] = []): GameInput {
  return { width: 1280, height: 720, hands, body: { x: 640, y: 320, reach: UNIT } };
}

describe('cutting geometry', () => {
  test('a swipe through the middle hits dead centre', () => {
    const cut = sliceCircle(0, 100, 200, 100, 100, 100, 30)!;
    expect(cut.angle).toBeCloseTo(0);
    expect(cut.offset).toBeCloseTo(0);
    expect(precision(cut.offset, 30)).toBeCloseTo(1);
  });

  test('a very fast swipe that starts and ends far outside still hits', () => {
    expect(sliceCircle(-5000, 80, 5000, 120, 100, 100, 30)).not.toBeNull();
  });

  test('a swipe that passes beside the circle misses', () => {
    expect(sliceCircle(0, 0, 200, 0, 100, 100, 30)).toBeNull();
  });

  test('a swipe that stops short misses, however well aimed', () => {
    expect(sliceCircle(0, 100, 50, 100, 100, 100, 30)).toBeNull();
  });

  test('an off-centre cut is less precise, and the side is signed', () => {
    const below = sliceCircle(0, 115, 200, 115, 100, 100, 30)!;
    const above = sliceCircle(0, 85, 200, 85, 100, 100, 30)!;
    expect(precision(below.offset, 30)).toBeCloseTo(0.5);
    expect(Math.sign(below.offset)).toBe(-Math.sign(above.offset));
  });

  test('the cut follows a diagonal blade', () => {
    expect(sliceCircle(0, 0, 200, 200, 100, 100, 30)!.angle).toBeCloseTo(Math.PI / 4);
  });

  test('a hand that has not moved cuts what drifts onto it, along its last direction', () => {
    const cut = sliceCircle(100, 110, 100, 110, 100, 100, 30, Math.PI / 2)!;
    expect(cut.angle).toBeCloseTo(Math.PI / 2);
    expect(sliceCircle(100, 150, 100, 150, 100, 100, 30)).toBeNull();
  });
});

describe('blades', () => {
  /** Moves the right hand at a steady speed (in reaches per second) for some time. */
  function swing(blades: Blades, from: number, speed: number, seconds: number) {
    let x = from;
    const seen = { started: 0, long: 0, ended: 0 };
    for (let t = 0; t < seconds; t += STEP) {
      x += speed * UNIT * STEP;
      const events = blades.update(STEP, [{ side: 'right', x, y: 300 }], UNIT);
      seen.started += events.started.length;
      seen.long += events.long.length;
      seen.ended += events.ended.length;
    }
    return { x, ...seen };
  }

  test('a slow hand is not a blade', () => {
    const blades = new Blades();
    const seen = swing(blades, 100, START_SPEED * 0.5, 1);
    expect(seen.started).toBe(0);
    expect(blades.blades[0].active).toBe(false);
  });

  test('a fast hand starts one stroke, which ends when it stops', () => {
    const blades = new Blades();
    const fast = swing(blades, 100, 6, 0.3);
    expect(fast.started).toBe(1);
    expect(blades.blades[0].active).toBe(true);
    const first = blades.blades[0].stroke;

    const still = swing(blades, fast.x, 0, 0.3);
    expect(still.ended).toBe(1);
    expect(blades.blades[0].active).toBe(false);

    swing(blades, fast.x, 6, 0.3);
    expect(blades.blades[0].stroke).not.toBe(first);
  });

  test('speed is steady even when the pose updates only every other frame', () => {
    const blades = new Blades();
    let x = 100;
    let flickers = 0;
    for (let i = 0; i < 40; i++) {
      if (i % 2 === 0) x += 6 * UNIT * STEP * 2;
      const events = blades.update(STEP, [{ side: 'right', x, y: 300 }], UNIT);
      if (i > 10) flickers += events.ended.length + events.started.length;
    }
    expect(blades.blades[0].active).toBe(true);
    expect(flickers).toBe(0);
  });

  test('a long stroke is reported once', () => {
    const blades = new Blades();
    expect(swing(blades, 0, 6, 0.6).long).toBe(1);
  });

  test('a hand that leaves the view ends its stroke', () => {
    const blades = new Blades();
    swing(blades, 100, 6, 0.3);
    const events = blades.update(STEP, [], UNIT);
    expect(events.ended).toHaveLength(1);
    expect(blades.blades).toHaveLength(0);
  });

  test('a tracking glitch is not a swing', () => {
    const blades = new Blades();
    blades.update(STEP, [{ side: 'right', x: 100, y: 300 }], UNIT);
    blades.update(STEP, [{ side: 'right', x: 100, y: 300 }], UNIT);
    const events = blades.update(STEP, [{ side: 'right', x: 100 + UNIT * 3, y: 300 }], UNIT);
    expect(events.started).toHaveLength(0);
    expect(blades.blades[0].active).toBe(false);
  });
});

describe('scoring', () => {
  test('clean cuts and later cuts in a combo are worth more', () => {
    expect(cutPoints(10, false, 1, 1)).toBe(10);
    expect(cutPoints(10, true, 1, 1)).toBe(15);
    expect(cutPoints(10, false, 3, 1)).toBe(15);
    expect(cutPoints(10, false, 3, 2)).toBe(30);
    expect(cutPoints(10, false, 50, 1)).toBe(30);
  });

  test('a combo needs three', () => {
    expect(comboBonus(2, 1)).toBe(0);
    expect(comboBonus(3, 1)).toBe(30);
    expect(comboBonus(5, 1)).toBe(150);
  });

  test('cuts in one stroke chain; a later stroke starts again', () => {
    const chains = new Chains();
    const done: FinishedChain[] = [];
    expect(chains.cut('right', 1, 0.0, 0, 0, done)).toBe(1);
    expect(chains.cut('right', 1, 0.1, 0, 0, done)).toBe(2);
    expect(chains.cut('right', 1, 0.2, 5, 6, done)).toBe(3);
    expect(done).toHaveLength(0);

    // Still mid-stroke: nothing to collect, however long it lasts.
    chains.collect(5, () => 1, done);
    expect(done).toHaveLength(0);

    chains.collect(5, () => 0, done);
    expect(done).toEqual([{ count: 3, x: 5, y: 6 }]);
    expect(chains.cut('right', 2, 5.1, 0, 0, done)).toBe(1);
  });

  test('a quick follow-up stroke joins the combo; each hand has its own', () => {
    const chains = new Chains();
    const done: FinishedChain[] = [];
    chains.cut('right', 1, 0, 0, 0, done);
    expect(chains.cut('right', 2, 0.3, 0, 0, done)).toBe(2);
    expect(chains.cut('left', 3, 0.35, 0, 0, done)).toBe(1);
    expect(chains.cut('right', 4, 2, 0, 0, done)).toBe(1);
    expect(done).toEqual([{ count: 2, x: 0, y: 0 }]);
  });

  test('a broken combo pays nothing', () => {
    const chains = new Chains();
    const done: FinishedChain[] = [];
    for (let i = 0; i < 4; i++) chains.cut('right', 1, i * 0.1, 0, 0, done);
    chains.break('right');
    chains.collect(9, () => 0, done);
    expect(done).toHaveLength(0);
  });
});

describe('recipes', () => {
  test('every recipe uses real vegetables', () => {
    const ids = new Set(VEGETABLES.map((v) => v.id));
    for (const recipe of RECIPES) {
      for (const id of Object.keys(recipe.needs)) expect(ids.has(id as never)).toBe(true);
      expect(recipeBonus(recipe)).toBeGreaterThanOrEqual(200);
    }
  });

  test('fills as ingredients are cut and completes on the last', () => {
    const tracker = new RecipeTracker();
    // The first recipe needs daikon, onion and potato.
    tracker.offer(() => 0, 20);
    expect(tracker.missing().sort()).toEqual(['daikon', 'onion', 'potato']);
    expect(tracker.cut('tomato')).toBe('wrong');
    expect(tracker.cut('onion')).toBe('needed');
    expect(tracker.cut('onion')).toBe('spare');
    expect(tracker.cut('daikon')).toBe('needed');
    expect(tracker.cut('potato')).toBe('complete');
    expect(tracker.recipe).toBeNull();
    expect(tracker.completed).toBe(1);
    expect(tracker.cut('potato')).toBe('none');
  });

  test('runs out of time', () => {
    const tracker = new RecipeTracker();
    tracker.offer(() => 0, 2);
    expect(tracker.update(1.5)).toBe(false);
    expect(tracker.update(1)).toBe(true);
    expect(tracker.recipe).toBeNull();
  });

  test('does not offer the same dish twice running', () => {
    const tracker = new RecipeTracker();
    const rng = seeded(7);
    let last = tracker.offer(rng, 10);
    for (let i = 0; i < 50; i++) {
      const next = tracker.offer(rng, 10);
      expect(next).not.toBe(last);
      last = next;
    }
  });
});

describe('spawner', () => {
  const zone: Zone = { x: 640, y: 320, unit: UNIT, width: 1280, height: 720 };

  test('every throw peaks within reach, on screen, and comes back down', () => {
    const rng = seeded(3);
    for (const item of ALL_ITEMS) {
      for (let i = 0; i < 40; i++) {
        const f = planLaunch(item, zone, rng);
        expect(f.vy).toBeLessThan(0);
        expect(Math.abs(f.apexX - zone.x)).toBeLessThanOrEqual(UNIT * 0.96);
        expect(f.apexY).toBeGreaterThan(0);
        expect(f.apexY).toBeLessThan(zone.y + UNIT * 0.7);

        // Fly it and check where it really turns.
        let { x, y, vy } = f;
        while (vy < 0) {
          vy += f.gravity * 0.001;
          x += f.vx * 0.001;
          y += vy * 0.001;
        }
        expect(x).toBeCloseTo(f.apexX, -1);
        expect(y).toBeCloseTo(f.apexY, -1);
      }
    }
  });

  test('heavy vegetables peak lower than light ones', () => {
    const average = (id: 'pumpkin' | 'garlic') => {
      const rng = seeded(5);
      let sum = 0;
      for (let i = 0; i < 200; i++) sum += planLaunch(spec(id), zone, rng).apexY;
      return sum / 200;
    };
    expect(average('pumpkin')).toBeGreaterThan(average('garlic') + UNIT * 0.1);
  });

  function throwsOver(seconds: number, difficulty: number, modeId: 'trial' | 'zen' = 'trial'): Launch[] {
    const spawner = new Spawner(seeded(11));
    const out: Launch[] = [];
    for (let t = 0; t < seconds; t += STEP) {
      spawner.update(STEP, { difficulty, airborne: 0, needs: [], mode: mode(modeId) }, out);
    }
    return out;
  }

  test('throws more, and more hazards, as difficulty rises', () => {
    const easy = throwsOver(60, 0.1);
    const hard = throwsOver(60, 1);
    const hazards = (list: Launch[]) => list.filter((l) => spec(l.id).kind === 'hazard').length;
    expect(hard.length).toBeGreaterThan(easy.length * 1.5);
    expect(hazards(hard)).toBeGreaterThan(hazards(easy));
  });

  test('no hazards in the first waves, and none at all in Zen Garden', () => {
    expect(throwsOver(8, 1).every((l) => spec(l.id).kind !== 'hazard')).toBe(true);
    expect(throwsOver(120, 1, 'zen').every((l) => spec(l.id).kind !== 'hazard')).toBe(true);
  });

  test('waits while the air is full', () => {
    const spawner = new Spawner(seeded(2));
    const out: Launch[] = [];
    for (let t = 0; t < 10; t += STEP) spawner.update(STEP, { difficulty: 0.5, airborne: 9, needs: [], mode: mode('trial') }, out);
    expect(out).toHaveLength(0);
  });

  test('favours what the recipe needs', () => {
    const spawner = new Spawner(seeded(4));
    const out: Launch[] = [];
    for (let t = 0; t < 120; t += STEP) spawner.update(STEP, { difficulty: 0.5, airborne: 0, needs: ['garlic'], mode: mode('chef') }, out);
    const garlic = out.filter((l) => l.id === 'garlic').length;
    expect(garlic / out.length).toBeGreaterThan(0.4);
  });
});

describe('a round', () => {
  /** Holds an item still in the air, so a test can aim at it. */
  function freeze(item: Item): Item {
    item.vx = item.vy = item.gravity = 0;
    return item;
  }

  /** Runs a round with no hands until a vegetable is near the top of its arc, and holds it there. */
  function untilAirborne(round: Round): Item {
    for (let i = 0; i < 60 * 60; i++) {
      round.update(STEP, input(), []);
      const item = round.items.items.find((it) => it.active && it.spec.kind === 'veg' && it.vy > -50 && it.y < 700);
      if (item) return freeze(item);
    }
    throw new Error('nothing came by');
  }

  /** Puts something in the air by hand; waiting for a rare throw would make a slow test. */
  function place(round: Round, id: Parameters<typeof spec>[0]): Item {
    const item = round.items.acquire();
    const s = spec(id);
    Object.assign(item, {
      spec: s, x: 640, y: 300, vx: 0, vy: 0, rot: 0, spin: 1, r: s.radius * UNIT, gravity: 0,
      cutsLeft: s.cuts, lastStroke: 0, costly: false, flash: 0,
    });
    return item;
  }

  /** One fast horizontal swing through a point. Returns the events it caused. */
  function swingThrough(round: Round, blades: Blades, x: number, y: number): RoundEvent[] {
    const side = 'right';
    const events: RoundEvent[] = [];
    for (let i = -6; i <= 6; i++) {
      const hand: Hand = { side, x: x + i * 40, y };
      blades.update(STEP, [hand], UNIT);
      round.update(STEP, input([hand]), blades.blades);
      events.push(...round.events);
    }
    for (let i = 0; i < 12; i++) {
      const hand: Hand = { side, x: x + 240, y };
      blades.update(STEP, [hand], UNIT);
      round.update(STEP, input([hand]), blades.blades);
      events.push(...round.events);
    }
    return events;
  }

  test('a swing through a vegetable cuts it along the blade and scores', () => {
    const round = new Round(mode('zen'), seeded(1));
    const blades = new Blades();
    const item = untilAirborne(round);
    const events = swingThrough(round, blades, item.x, item.y);

    const cut = events.find((e) => e.type === 'cut');
    expect(cut).toBeDefined();
    if (cut?.type !== 'cut') return;
    expect(Math.cos(cut.angle)).toBeCloseTo(1, 1);
    expect(cut.final).toBe(true);
    expect(round.stats.sliced).toBeGreaterThanOrEqual(1);
    expect(round.score).toBeGreaterThanOrEqual(cut.points);
  });

  test('a slow hand passing through cuts nothing', () => {
    const round = new Round(mode('zen'), seeded(1));
    const blades = new Blades();
    const item = untilAirborne(round);
    for (let i = 0; i < 30; i++) {
      const hand: Hand = { side: 'right', x: item.x - 30 + i * 2, y: item.y };
      blades.update(STEP, [hand], UNIT);
      round.update(STEP, input([hand]), blades.blades);
    }
    expect(round.stats.sliced).toBe(0);
  });

  test('Samurai Trial: dropped vegetables cost lives until the round ends', () => {
    const round = new Round(mode('trial'), seeded(1));
    const seen: string[] = [];
    for (let i = 0; i < 60 * 120 && !round.over; i++) {
      round.update(STEP, input(), []);
      for (const e of round.events) seen.push(e.type);
    }
    expect(round.over).toBe(true);
    expect(round.lives).toBe(0);
    expect(round.stats.missed).toBe(3);
    expect(seen.filter((t) => t === 'lifeLost')).toHaveLength(3);
    expect(seen.at(-1)).toBe('over');
  });

  test('Samurai Trial eases off for a struggling player', () => {
    const round = new Round(mode('trial'), seeded(1));
    const before = round.skill;
    for (let i = 0; i < 60 * 30 && round.stats.missed < 2; i++) round.update(STEP, input(), []);
    expect(round.skill).toBeLessThan(before);
  });

  test('Against the Clock ends after sixty seconds and never takes lives', () => {
    const round = new Round(mode('clock'), seeded(1));
    let frames = 0;
    while (!round.over && frames < 60 * 70) {
      round.update(STEP, input(), []);
      frames++;
    }
    expect(round.over).toBe(true);
    expect(frames / 60).toBeCloseTo(60, 0);
    expect(round.stats.missed).toBeGreaterThan(0);
  });

  test('Zen Garden never ends by itself', () => {
    const round = new Round(mode('zen'), seeded(1));
    for (let i = 0; i < 60 * 120; i++) round.update(STEP, input(), []);
    expect(round.over).toBe(false);
    expect(round.recipes.recipe).toBeNull();
  });

  test('hitting a hazard costs a life and pays no points', () => {
    const round = new Round(mode('trial'), seeded(3));
    const hazard = place(round, 'teapot');
    const events = swingThrough(round, new Blades(), hazard.x, hazard.y);
    expect(events.some((e) => e.type === 'hazard')).toBe(true);
    expect(hazard.active).toBe(false);
    expect(round.lives).toBe(2);
    expect(round.stats.hazards).toBe(1);
    expect(round.stats.sliced).toBe(0);
    expect(round.score).toBe(0);
  });

  test('Against the Clock: a hazard costs points, not lives, and breaks the combo', () => {
    const round = new Round(mode('clock'), seeded(3));
    round.score = 120;
    const hazard = place(round, 'pan');
    const events = swingThrough(round, new Blades(), hazard.x, hazard.y);
    expect(events.find((e) => e.type === 'hazard')).toMatchObject({ penalty: 50 });
    expect(round.score).toBe(70);
    expect(round.over).toBe(false);
  });

  test('a recipe is offered, and slicing its ingredients completes it', () => {
    const round = new Round(mode('chef'), seeded(1));
    const blades = new Blades();
    let offered = false;
    let done = false;

    for (let guard = 0; guard < 400 && !done && !round.over; guard++) {
      round.update(STEP, input(), []);
      if (round.recipes.recipe) offered = true;
      const needs = round.recipes.missing();
      const item = round.items.items.find(
        (it) => it.active && it.spec.kind === 'veg' && needs.includes(it.spec.id as never) && it.vy > -80 && it.y < 650,
      );
      if (!item) {
        for (let i = 0; i < 6; i++) round.update(STEP, input(), []);
        continue;
      }
      freeze(item);
      const events = swingThrough(round, blades, item.x, item.y);
      if (events.some((e) => e.type === 'recipeDone')) done = true;
    }

    expect(offered).toBe(true);
    expect(done).toBe(true);
    expect(round.stats.recipes).toBe(1);
    expect(round.focus).toBeGreaterThan(0);
    expect(round.multiplier).toBe(2);
  });

  test('Master Chef: slicing what the recipe does not want costs a life', () => {
    const round = new Round(mode('chef'), seeded(1));
    for (let guard = 0; guard < 600 && round.lives === 3; guard++) {
      round.update(STEP, input(), []);
      if (!round.recipes.recipe) continue;
      const wanted = Object.keys(round.recipes.recipe.needs);
      const item = round.items.items.find(
        (it) => it.active && it.spec.kind === 'veg' && !wanted.includes(it.spec.id) && it.vy > -80 && it.y < 650,
      );
      if (!item) continue;
      freeze(item);
      const events = swingThrough(round, new Blades(), item.x, item.y);
      const cut = events.find((e) => e.type === 'cut' && e.wrong);
      if (cut) {
        expect(cut.type === 'cut' && cut.points).toBe(0);
        break;
      }
    }
    expect(round.lives).toBe(2);
  });

  test("the Emperor's Pumpkin takes four separate swings, then showers vegetables", () => {
    const round = new Round(mode('zen'), seeded(1));
    const pumpkin = place(round, 'emperorPumpkin');
    const blades = new Blades();

    let finals = 0;
    let chips = 0;
    for (let swing = 0; swing < 4; swing++) {
      // Each hit knocks it upwards; hold it still again for the next swing.
      freeze(pumpkin);
      for (const e of swingThrough(round, blades, pumpkin.x, pumpkin.y)) {
        if (e.type !== 'cut' || e.item.spec.id !== 'emperorPumpkin') continue;
        if (e.final) finals++;
        else chips++;
      }
    }
    expect(chips).toBe(3);
    expect(finals).toBe(1);
    expect(round.score).toBeGreaterThanOrEqual(200);
    // The shower: bonus vegetables that cost nothing if dropped.
    const shower = round.items.items.filter((it) => it.active && it.spec.kind === 'veg' && !it.costly);
    expect(shower.length).toBeGreaterThanOrEqual(5);
  });

  test('the Ghost Pepper speeds the world up and doubles scores; the Frozen Cucumber slows it', () => {
    const round = new Round(mode('zen'), seeded(1));
    expect(round.speed).toBe(1);
    round.ghost = 3;
    expect(round.speed).toBeGreaterThan(1);
    expect(round.multiplier).toBe(2);
    round.ghost = 0;
    round.frozen = 3;
    expect(round.speed).toBeLessThan(1);
    for (let i = 0; i < 60 * 4; i++) round.update(STEP, input(), []);
    expect(round.frozen).toBe(0);
    expect(round.speed).toBe(1);
  });
});

describe('pool', () => {
  test('reuses objects and never grows', () => {
    const pool = new Pool(3, () => ({ active: false, n: 0 }));
    const a = pool.acquire();
    pool.acquire();
    pool.acquire();
    expect(pool.activeCount).toBe(3);
    a.active = false;
    expect(pool.acquire()).toBe(a);
    // All taken: the oldest is handed out again.
    expect(pool.items).toContain(pool.acquire());
    expect(pool.items).toHaveLength(3);
  });
});

describe('saved records', () => {
  function memoryStore(): Store & { data: Map<string, string> } {
    const data = new Map<string, string>();
    return { data, getItem: (k) => data.get(k) ?? null, setItem: (k, v) => void data.set(k, v) };
  }
  const stats = { sliced: 12, clean: 4, missed: 1, hazards: 0, bestCombo: 5, recipes: 2, seconds: 60 };

  test('keeps the best score for each mode and running totals', () => {
    const save = blankSave();
    expect(recordRound(save, 'clock', 300, stats)).toBe(true);
    expect(recordRound(save, 'clock', 200, stats)).toBe(false);
    expect(save.records.best.clock).toBe(300);
    expect(save.records.best.trial).toBe(0);
    expect(save.records.sliced).toBe(24);
    expect(save.records.bestCombo).toBe(5);
    expect(save.records.rounds).toBe(2);
  });

  test('survives being stored and loaded', () => {
    const store = memoryStore();
    const save = blankSave();
    recordRound(save, 'trial', 420, stats);
    save.prefs.music = 0.25;
    storeSave(save, store);
    expect(loadSave(store)).toEqual(save);
  });

  test('a missing, damaged or blocked save gives a fresh one', () => {
    expect(loadSave(memoryStore())).toEqual(blankSave());
    const broken = memoryStore();
    broken.data.set('veggie-samurai', '{not json');
    expect(loadSave(broken)).toEqual(blankSave());
    expect(loadSave(null)).toEqual(blankSave());
  });
});
