// The four ways to play, as data. The round reads these; nothing else checks the mode by name.

import type { SpecialId } from './catalogue.ts';

export type ModeId = 'trial' | 'clock' | 'zen' | 'chef';
export type SceneId = 'courtyard' | 'kitchen' | 'garden';

export interface Mode {
  id: ModeId;
  name: string;
  jp: string;
  blurb: string;
  scene: SceneId;
  /** Lives or strikes before the round ends. 0 for none. */
  lives: number;
  /** Length of the round in seconds. 0 for no limit. */
  seconds: number;
  hazards: boolean;
  /** A vegetable that falls uncut costs a life. */
  missCostsLife: boolean;
  /** Points lost for hitting a hazard, in modes without lives. */
  hazardPenalty: number;
  /** `periodic`: a recipe now and then. `always`: the round is nothing but recipes. */
  recipes: 'none' | 'periodic' | 'always';
  /** Slicing a vegetable that is not on the recipe card costs a life. */
  wrongCostsLife: boolean;
  specials: SpecialId[];
  /** Seconds a recipe stays on offer. */
  recipeSeconds: number;
}

export const MODES: Mode[] = [
  {
    id: 'trial',
    name: 'Samurai Trial',
    jp: '侍の試練',
    blurb: 'Three lives. Do not drop a vegetable.',
    scene: 'courtyard',
    lives: 3,
    seconds: 0,
    hazards: true,
    missCostsLife: true,
    hazardPenalty: 0,
    recipes: 'periodic',
    wrongCostsLife: false,
    specials: ['goldenDaikon', 'ghostPepper', 'frozenCucumber', 'emperorPumpkin'],
    recipeSeconds: 22,
  },
  {
    id: 'clock',
    name: 'Against the Clock',
    jp: '時間勝負',
    blurb: 'Sixty seconds. Combos and clean cuts.',
    scene: 'courtyard',
    lives: 0,
    seconds: 60,
    hazards: true,
    missCostsLife: false,
    hazardPenalty: 50,
    recipes: 'periodic',
    wrongCostsLife: false,
    specials: ['goldenDaikon', 'ghostPepper', 'frozenCucumber', 'emperorPumpkin'],
    recipeSeconds: 18,
  },
  {
    id: 'zen',
    name: 'Zen Garden',
    jp: '禅の庭',
    blurb: 'No score to chase. Just slice.',
    scene: 'garden',
    lives: 0,
    seconds: 0,
    hazards: false,
    missCostsLife: false,
    hazardPenalty: 0,
    recipes: 'none',
    wrongCostsLife: false,
    specials: ['goldenDaikon', 'emperorPumpkin'],
    recipeSeconds: 0,
  },
  {
    id: 'chef',
    name: 'Master Chef',
    jp: '料理長',
    blurb: 'Slice only what the recipe needs.',
    scene: 'kitchen',
    lives: 3,
    seconds: 0,
    hazards: true,
    missCostsLife: false,
    hazardPenalty: 0,
    recipes: 'always',
    wrongCostsLife: true,
    specials: ['goldenDaikon', 'frozenCucumber'],
    recipeSeconds: 35,
  },
];

export function mode(id: ModeId): Mode {
  return MODES.find((m) => m.id === id)!;
}
