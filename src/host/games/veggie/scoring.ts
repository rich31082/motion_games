// How cuts turn into points: precision, combos and multipliers.

/** A cut this close to the centre (1 is dead centre) is a clean cut. */
export const CLEAN_PRECISION = 0.75;
export const CLEAN_BONUS = 1.5;
/** A combo needs at least this many vegetables. */
export const COMBO_MIN = 3;
/** After a stroke ends, the next cut by the same hand still joins the combo if it comes this soon. */
export const CHAIN_GRACE = 0.45;

/** Points for one cut. `chain` is its place in the current combo, starting at 1. */
export function cutPoints(base: number, clean: boolean, chain: number, multiplier: number): number {
  const chainFactor = Math.min(1 + 0.25 * (chain - 1), 3);
  return Math.round(base * (clean ? CLEAN_BONUS : 1) * chainFactor * multiplier);
}

/** Extra points when a combo of `count` vegetables ends: 30, 80, 150, 240… */
export function comboBonus(count: number, multiplier: number): number {
  if (count < COMBO_MIN) return 0;
  return Math.round(count * (count - 2) * 10 * multiplier);
}

export interface FinishedChain {
  count: number;
  x: number;
  y: number;
}

interface Chain {
  count: number;
  stroke: number;
  lastCut: number;
  x: number;
  y: number;
}

/** Follows each hand's run of cuts and says when a run is over. */
export class Chains {
  private chains = new Map<string, Chain>();

  reset(): void {
    this.chains.clear();
  }

  /**
   * Records a cut and returns its place in the run (1 for the first).
   * If this cut starts a new run, the run before it is returned through `finished`.
   */
  cut(side: string, stroke: number, time: number, x: number, y: number, finished: FinishedChain[]): number {
    let chain = this.chains.get(side);
    if (!chain) {
      chain = { count: 0, stroke: 0, lastCut: 0, x, y };
      this.chains.set(side, chain);
    }
    const continues = chain.count > 0 && (chain.stroke === stroke || time - chain.lastCut < CHAIN_GRACE);
    if (!continues) {
      if (chain.count > 0) finished.push({ count: chain.count, x: chain.x, y: chain.y });
      chain.count = 0;
    }
    chain.count += 1;
    chain.stroke = stroke;
    chain.lastCut = time;
    chain.x = x;
    chain.y = y;
    return chain.count;
  }

  /** Ends a hand's run with nothing to show for it (it hit a hazard). */
  break(side: string): void {
    const chain = this.chains.get(side);
    if (chain) chain.count = 0;
  }

  /** Collects runs that have gone quiet. `activeStroke` gives the stroke a hand is in now, or 0. */
  collect(time: number, activeStroke: (side: string) => number, finished: FinishedChain[]): void {
    for (const [side, chain] of this.chains) {
      if (chain.count === 0) continue;
      if (activeStroke(side) === chain.stroke) continue;
      if (time - chain.lastCut < CHAIN_GRACE) continue;
      finished.push({ count: chain.count, x: chain.x, y: chain.y });
      chain.count = 0;
    }
  }
}
