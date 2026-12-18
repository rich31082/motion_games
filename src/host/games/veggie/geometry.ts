// Blade against vegetable: does a hand's path between two frames cut through a circle?

export interface Cut {
  /** Direction of the blade, in radians. */
  angle: number;
  /** How far the blade's line passes from the centre. Signed: positive when the centre is to the right of travel. */
  offset: number;
}

/**
 * Tests the whole path from (ax, ay) to (bx, by), so a hand that crosses a
 * vegetable between two frames still cuts it. `fallbackAngle` is used when the
 * path has no length (the hand did not move this frame).
 */
export function sliceCircle(
  ax: number,
  ay: number,
  bx: number,
  by: number,
  cx: number,
  cy: number,
  r: number,
  fallbackAngle = 0,
): Cut | null {
  const dx = bx - ax;
  const dy = by - ay;
  const lengthSq = dx * dx + dy * dy;

  if (lengthSq < 1e-6) {
    if (Math.hypot(cx - ax, cy - ay) > r) return null;
    const ux = Math.cos(fallbackAngle);
    const uy = Math.sin(fallbackAngle);
    return { angle: fallbackAngle, offset: ux * (cy - ay) - uy * (cx - ax) };
  }

  // The closest point of the path to the centre.
  const t = Math.min(1, Math.max(0, ((cx - ax) * dx + (cy - ay) * dy) / lengthSq));
  if (Math.hypot(cx - (ax + dx * t), cy - (ay + dy * t)) > r) return null;

  const length = Math.sqrt(lengthSq);
  return { angle: Math.atan2(dy, dx), offset: (dx * (cy - ay) - dy * (cx - ax)) / length };
}

/** 1 for a cut through the dead centre, 0 for one that only grazes the edge. */
export function precision(offset: number, radius: number): number {
  return Math.max(0, 1 - Math.abs(offset) / radius);
}
