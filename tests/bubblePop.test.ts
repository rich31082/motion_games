import { expect, test } from 'vitest';
import {
  BubblePop,
  COUNTDOWN_SECONDS,
  HOLD_SECONDS,
  MAX_BUBBLES,
  RESULTS_LOCK_SECONDS,
} from '../src/host/games/bubblePop.ts';
import type { GameInput, Hand, Point } from '../src/host/games/game.ts';

const STEP = 1 / 60;

/** A repeatable random source, so every test run sees the same bubbles. */
function seeded(seed = 1): () => number {
  let s = seed;
  return () => {
    s = (s * 1664525 + 1013904223) % 4294967296;
    return s / 4294967296;
  };
}

const asHands = (points: Point[]): Hand[] => points.map((p) => ({ x: p.x, y: p.y, side: 'right' }));

function input(hands: Point[] = []): GameInput {
  return { width: 1280, height: 720, hands: asHands(hands), body: { x: 640, y: 300, reach: 250 } };
}

function run(game: BubblePop, seconds: number, hands: () => Point[] = () => []): void {
  for (let t = 0; t < seconds; t += STEP) game.update(STEP, input(hands()));
}

/** Holds the start bubble and waits out the countdown. */
function startRound(game: BubblePop): void {
  const b = game.button(input());
  run(game, HOLD_SECONDS + 0.1, () => [b]);
  expect(game.phase).toBe('countdown');
  run(game, COUNTDOWN_SECONDS + 0.05);
  expect(game.phase).toBe('playing');
}

test('starts only after a hand is held on the start bubble', () => {
  const game = new BubblePop(seeded());
  const b = game.button(input());

  run(game, 2);
  expect(game.phase).toBe('ready');

  run(game, HOLD_SECONDS / 2, () => [b]);
  expect(game.phase).toBe('ready');
  expect(game.hold).toBeGreaterThan(0.3);

  run(game, 1);
  expect(game.hold).toBe(0);

  run(game, HOLD_SECONDS + 0.1, () => [b]);
  expect(game.phase).toBe('countdown');
});

test('spawns bubbles on screen, apart from each other, up to the limit', () => {
  const game = new BubblePop(seeded());
  startRound(game);
  run(game, 3);

  expect(game.bubbles.length).toBeGreaterThan(1);
  expect(game.bubbles.length).toBeLessThanOrEqual(MAX_BUBBLES);
  for (const b of game.bubbles) {
    expect(b.x).toBeGreaterThanOrEqual(b.r0);
    expect(b.x).toBeLessThanOrEqual(1280 - b.r0);
    expect(b.y).toBeGreaterThanOrEqual(b.r0);
    expect(b.y).toBeLessThanOrEqual(720 - b.r0);
  }
});

test('touching a bubble pops it and scores, with a bonus for a run', () => {
  const game = new BubblePop(seeded());
  startRound(game);

  run(game, 0.1);
  const first = game.bubbles[0];
  game.update(STEP, input([first]));
  expect(game.popped).toBe(1);
  expect(game.score).toBe(10);
  expect(game.bubbles).not.toContain(first);

  run(game, 1.2);
  const second = game.bubbles[0];
  game.update(STEP, input([second]));
  expect(game.popped).toBe(2);
  expect(game.streak).toBe(2);
  expect(game.score).toBe(10 + 12);
});

test('a bubble left alone expires and ends the run', () => {
  const game = new BubblePop(seeded());
  startRound(game);

  run(game, 0.1);
  game.update(STEP, input([game.bubbles[0]]));
  expect(game.streak).toBe(1);

  run(game, 5);
  expect(game.missed).toBeGreaterThan(0);
  expect(game.streak).toBe(0);
  expect(game.bestStreak).toBe(1);
});

test('the round ends on time and can be played again', () => {
  const game = new BubblePop(seeded());
  startRound(game);
  run(game, 0.1);
  game.update(STEP, input([game.bubbles[0]]));

  // Stop just after the round ends, so the results screen has only just appeared.
  while (game.phase === 'playing') game.update(STEP, input());
  expect(game.phase).toBe('results');
  expect(game.bubbles).toHaveLength(0);
  expect(game.best).toBe(10);

  // A hand already on the button when the round ends must not restart it at once.
  const b = game.button(input());
  run(game, RESULTS_LOCK_SECONDS - 0.2, () => [b]);
  expect(game.phase).toBe('results');
  expect(game.hold).toBe(0);

  run(game, 0.3 + HOLD_SECONDS, () => [b]);
  expect(game.phase).toBe('countdown');
  expect(game.score).toBe(0);
  expect(game.best).toBe(10);
});

test('works before the player has been seen', () => {
  const game = new BubblePop(seeded());
  const noBody: GameInput = { width: 1280, height: 720, hands: [], body: null };
  const b = game.button(noBody);
  for (let t = 0; t < HOLD_SECONDS + COUNTDOWN_SECONDS + 2; t += STEP) {
    game.update(STEP, { ...noBody, hands: game.phase === 'ready' ? asHands([b]) : [] });
  }
  expect(game.phase).toBe('playing');
  expect(game.bubbles.length).toBeGreaterThan(0);
});

test('holding the menu bubble asks for the game picker', () => {
  const game = new BubblePop(seeded());
  const m = game.menuButton(input());
  run(game, 0.5, () => [m]);
  expect(game.wantsExit).toBe(false);
  run(game, 0.7, () => [m]);
  expect(game.wantsExit).toBe(true);
  expect(game.phase).toBe('ready');
});
