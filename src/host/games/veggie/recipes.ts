// Recipe challenges: a dish appears, and slicing its ingredients fills the card.

import type { VegId } from './catalogue.ts';

export interface Recipe {
  name: string;
  /** The dish's name in Japanese, shown as decoration on the card. */
  jp: string;
  needs: Partial<Record<VegId, number>>;
}

export const RECIPES: Recipe[] = [
  { name: 'Miso Soup', jp: '味噌汁', needs: { daikon: 1, onion: 1, potato: 1 } },
  { name: 'Tempura', jp: '天ぷら', needs: { eggplant: 1, pumpkin: 1, pepper: 1 } },
  { name: 'Yakisoba', jp: '焼きそば', needs: { cabbage: 1, carrot: 1, onion: 1 } },
  { name: 'Sunomono', jp: '酢の物', needs: { cucumber: 2, radish: 1 } },
  { name: 'Curry Rice', jp: 'カレーライス', needs: { potato: 1, carrot: 1, onion: 1 } },
  { name: 'Tsukemono', jp: '漬物', needs: { daikon: 1, cucumber: 1, cabbage: 1 } },
  { name: 'Yasai Itame', jp: '野菜炒め', needs: { pepper: 1, cabbage: 1, carrot: 1, broccoli: 1 } },
  { name: 'Nimono', jp: '煮物', needs: { pumpkin: 1, daikon: 1, carrot: 1 } },
  { name: 'Grilled Corn', jp: '焼きとうもろこし', needs: { corn: 2, garlic: 1 } },
  { name: 'Garden Salad', jp: 'サラダ', needs: { tomato: 2, cucumber: 1, radish: 1 } },
  { name: 'Garlic Stir-fry', jp: 'にんにく炒め', needs: { garlic: 1, broccoli: 1, pepper: 1 } },
  { name: 'Nasu Dengaku', jp: '茄子田楽', needs: { eggplant: 2, onion: 1 } },
];

export type CutResult = 'needed' | 'complete' | 'spare' | 'wrong' | 'none';

export class RecipeTracker {
  recipe: Recipe | null = null;
  have: Partial<Record<VegId, number>> = {};
  timeLeft = 0;
  /** How long the current recipe was given, for drawing the timer. */
  duration = 0;
  completed = 0;

  private last: Recipe | null = null;

  /** Picks a dish different from the last one. */
  offer(rng: () => number, seconds: number): Recipe {
    let recipe: Recipe;
    do {
      recipe = RECIPES[Math.floor(rng() * RECIPES.length)];
    } while (recipe === this.last);
    this.recipe = this.last = recipe;
    this.have = {};
    this.timeLeft = this.duration = seconds;
    return recipe;
  }

  clear(): void {
    this.recipe = null;
  }

  /** Vegetables the card still lacks, one entry per missing piece. */
  missing(): VegId[] {
    const out: VegId[] = [];
    if (!this.recipe) return out;
    for (const [id, need] of Object.entries(this.recipe.needs) as [VegId, number][]) {
      for (let i = this.have[id] ?? 0; i < need; i++) out.push(id);
    }
    return out;
  }

  /**
   * - `needed`: the card wanted it. `complete`: it was the last one.
   * - `spare`: on the card, but the card already has enough.
   * - `wrong`: not on the card at all. `none`: no recipe is showing.
   */
  cut(id: VegId): CutResult {
    if (!this.recipe) return 'none';
    const need = this.recipe.needs[id];
    if (need === undefined) return 'wrong';
    const have = this.have[id] ?? 0;
    if (have >= need) return 'spare';
    this.have[id] = have + 1;
    if (this.missing().length > 0) return 'needed';
    this.completed += 1;
    this.recipe = null;
    return 'complete';
  }

  /** Returns true if the recipe ran out of time this frame. */
  update(dt: number): boolean {
    if (!this.recipe) return false;
    this.timeLeft -= dt;
    if (this.timeLeft > 0) return false;
    this.recipe = null;
    return true;
  }
}

/** Bonus points for finishing a dish: more for longer ingredient lists. */
export function recipeBonus(recipe: Recipe): number {
  let pieces = 0;
  for (const n of Object.values(recipe.needs)) pieces += n;
  return 100 + 50 * pieces;
}
