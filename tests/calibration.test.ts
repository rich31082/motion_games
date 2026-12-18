import { expect, test } from 'vitest';
import { assess, Calibration, CALIBRATION_HOLD_SECONDS, type Rect } from '../src/host/calibration.ts';
import type { Body } from '../src/host/games/game.ts';
import type { TrackedPoint } from '../src/host/player.ts';
import { L, LANDMARK_COUNT } from '../src/shared/protocol.ts';

/** A phone held upright: the camera's view is 750 wide and 1000 tall. */
const portrait: Rect = { left: 100, top: 0, width: 750, height: 1000 };

/** A player placed by their shoulder centre and reach, with head and hips where a body has them. */
function player(x: number, y: number, reach: number, hipsVisible = true): { points: TrackedPoint[]; body: Body } {
  const points: TrackedPoint[] = Array.from({ length: LANDMARK_COUNT }, () => ({ x: 0, y: 0, visibility: 0 }));
  points[L.NOSE] = { x, y: y - reach * 0.4, visibility: 1 };
  const hip = { y: y + reach * 0.77, visibility: hipsVisible ? 1 : 0.1 };
  points[L.L_HIP] = { x: x - reach * 0.15, ...hip };
  points[L.R_HIP] = { x: x + reach * 0.15, ...hip };
  return { points, body: { x, y, reach } };
}

function advice(frame: Rect, p: ReturnType<typeof player>): string {
  return assess(frame, p.points, p.body).advice;
}

test('a well placed player passes every check', () => {
  const p = player(475, 420, 200);
  const result = assess(portrait, p.points, p.body);
  expect(result.checks.map((c) => c.ok)).toEqual([true, true, true, true, true]);
  expect(result.ready).toBe(true);
});

test('asks an unseen player to step into view', () => {
  const result = assess(portrait, player(475, 420, 200).points, null);
  expect(result.ready).toBe(false);
  expect(result.advice).toMatch(/Stand where/);
});

test('too close: step back', () => {
  // Reach of 450 cannot fit above the shoulders or beside them.
  expect(advice(portrait, player(475, 420, 450, false))).toBe('Step back');
});

test('no room above but plenty below: tilt the phone up', () => {
  expect(advice(portrait, player(475, 150, 200))).toBe('Tilt the phone up');
});

test('hips cut off but plenty of room above: tilt the phone down', () => {
  expect(advice(portrait, player(475, 850, 200))).toBe('Tilt the phone down');
  expect(advice(portrait, player(475, 850, 200, false))).toBe('Tilt the phone down');
});

test('off to one side: move towards the middle', () => {
  // Near the left edge of the screen, which in a mirror is the player's own left.
  expect(advice(portrait, player(250, 420, 200))).toBe('Move to your right');
  expect(advice(portrait, player(700, 420, 200))).toBe('Move to your left');
});

test('arms wider than an upright view: suggest turning the phone', () => {
  // Fits top to bottom, but 2 x 390 is wider than 750.
  expect(advice(portrait, player(475, 450, 390))).toBe('Step back, or turn the phone sideways');
});

test('too far away: come closer', () => {
  const p = player(475, 420, 100);
  const result = assess(portrait, p.points, p.body);
  expect(result.checks.at(-1)).toEqual({ label: 'Close enough', ok: false });
  expect(result.advice).toBe('Come closer');
});

test('setup finishes only after the position stays good', () => {
  const calibration = new Calibration();
  const step = 1 / 60;
  let done = false;

  for (let t = 0; t < CALIBRATION_HOLD_SECONDS / 2; t += step) done = calibration.update(step, true);
  expect(done).toBe(false);

  for (let t = 0; t < 1; t += step) done = calibration.update(step, false);
  expect(calibration.progress).toBe(0);

  for (let t = 0; t < CALIBRATION_HOLD_SECONDS + 0.1 && !done; t += step) done = calibration.update(step, true);
  expect(done).toBe(true);
});
