// Everything that can fly through the kitchen: vegetables, hazards and rare specials.

export type VegId =
  | 'carrot'
  | 'tomato'
  | 'cucumber'
  | 'onion'
  | 'pepper'
  | 'eggplant'
  | 'potato'
  | 'broccoli'
  | 'cabbage'
  | 'radish'
  | 'pumpkin'
  | 'corn'
  | 'garlic'
  | 'daikon';

export type HazardId = 'bowl' | 'pan' | 'soy' | 'spoon' | 'teapot';
export type SpecialId = 'goldenDaikon' | 'ghostPepper' | 'frozenCucumber' | 'emperorPumpkin';
export type ItemId = VegId | HazardId | SpecialId;

/** The character of the sound a cut or a collision makes. */
export type SoundKind =
  | 'snap'
  | 'splat'
  | 'watery'
  | 'layered'
  | 'hollow'
  | 'squish'
  | 'dense'
  | 'branch'
  | 'rustle'
  | 'crisp'
  | 'thud'
  | 'pops'
  | 'papery'
  | 'ceramic'
  | 'clang'
  | 'glass'
  | 'wood'
  | 'porcelain';

export type BitKind = 'drop' | 'seed' | 'leaf' | 'chunk' | 'shard' | 'spark';

/** Debris thrown out by a cut or a collision. */
export interface Bits {
  kind: BitKind;
  color: string;
  count: number;
}

export interface ItemSpec {
  id: ItemId;
  kind: 'veg' | 'hazard' | 'special';
  name: string;
  /** Size as a share of the player's reach. */
  radius: number;
  /** 1 is average. Heavy things fly lower and turn more slowly. */
  mass: number;
  points: number;
  sound: SoundKind;
  bits: Bits[];
  /** Strokes needed to finish it. Only the Emperor's Pumpkin needs more than one. */
  cuts: number;
}

function veg(id: VegId, name: string, radius: number, mass: number, points: number, sound: SoundKind, bits: Bits[]): ItemSpec {
  return { id, kind: 'veg', name, radius, mass, points, sound, bits, cuts: 1 };
}

function hazard(id: HazardId, name: string, radius: number, mass: number, sound: SoundKind, bits: Bits[]): ItemSpec {
  return { id, kind: 'hazard', name, radius, mass, points: 0, sound, bits, cuts: 1 };
}

const drop = (color: string, count: number): Bits => ({ kind: 'drop', color, count });
const seed = (color: string, count: number): Bits => ({ kind: 'seed', color, count });
const leaf = (color: string, count: number): Bits => ({ kind: 'leaf', color, count });
const chunk = (color: string, count: number): Bits => ({ kind: 'chunk', color, count });
const shard = (color: string, count: number): Bits => ({ kind: 'shard', color, count });
const spark = (color: string, count: number): Bits => ({ kind: 'spark', color, count });

export const VEGETABLES: ItemSpec[] = [
  veg('carrot', 'Carrot', 0.17, 0.9, 10, 'snap', [chunk('#f28c28', 6), leaf('#5c9e31', 3)]),
  veg('tomato', 'Tomato', 0.145, 0.9, 10, 'splat', [drop('#e0301e', 14), seed('#f4d58a', 8)]),
  veg('cucumber', 'Cucumber', 0.18, 1.0, 10, 'watery', [drop('#c9e8a0', 9), seed('#eef5d0', 6)]),
  veg('onion', 'Onion', 0.145, 0.9, 10, 'layered', [chunk('#f3ead8', 7), drop('#f7f2e4', 4)]),
  veg('pepper', 'Bell pepper', 0.155, 0.8, 10, 'hollow', [chunk('#d7261e', 5), seed('#f6ecc4', 10)]),
  veg('eggplant', 'Eggplant', 0.18, 1.1, 15, 'squish', [chunk('#efe6c8', 6), chunk('#4b2a63', 3)]),
  veg('potato', 'Potato', 0.14, 1.2, 10, 'dense', [chunk('#f1e1a6', 7)]),
  veg('broccoli', 'Broccoli', 0.17, 0.9, 15, 'branch', [leaf('#3f8f3a', 10), chunk('#a9cf7a', 4)]),
  veg('cabbage', 'Cabbage', 0.21, 1.6, 15, 'rustle', [leaf('#b9dd8a', 12), leaf('#e3f1c4', 6)]),
  veg('radish', 'Radish', 0.115, 0.6, 15, 'crisp', [chunk('#fdf6f2', 5), leaf('#5c9e31', 3)]),
  veg('pumpkin', 'Pumpkin', 0.24, 2.2, 20, 'thud', [chunk('#f29a2e', 9), seed('#f3e6b8', 9)]),
  veg('corn', 'Corn', 0.18, 1.1, 15, 'pops', [seed('#f7cf3a', 14), leaf('#8fbf4a', 3)]),
  veg('garlic', 'Garlic', 0.11, 0.6, 20, 'papery', [chunk('#f6f0e2', 5), leaf('#e6dcc6', 4)]),
  veg('daikon', 'Daikon', 0.22, 1.7, 15, 'dense', [chunk('#fbfbf4', 8), leaf('#5c9e31', 3)]),
];

export const HAZARDS: ItemSpec[] = [
  hazard('bowl', 'Ceramic bowl', 0.17, 1.4, 'ceramic', [shard('#f4f1ea', 12), shard('#3b6ea5', 5)]),
  hazard('pan', 'Cast-iron pan', 0.2, 2.4, 'clang', [spark('#ffd27a', 12)]),
  hazard('soy', 'Soy sauce bottle', 0.16, 1.2, 'glass', [drop('#2a1408', 14), shard('#5a3a22', 6)]),
  hazard('spoon', 'Wooden spoon', 0.17, 0.7, 'wood', [chunk('#c79a5e', 7)]),
  hazard('teapot', 'Porcelain teapot', 0.18, 1.3, 'porcelain', [shard('#fbfaf6', 12), shard('#4a79b0', 6), drop('#b98a4a', 6)]),
];

export const SPECIALS: ItemSpec[] = [
  {
    id: 'goldenDaikon',
    kind: 'special',
    name: 'Golden Daikon',
    radius: 0.22,
    mass: 1.4,
    points: 150,
    sound: 'dense',
    bits: [spark('#ffe37a', 16), chunk('#ffd23f', 8)],
    cuts: 1,
  },
  {
    id: 'ghostPepper',
    kind: 'special',
    name: 'Ghost Pepper',
    radius: 0.15,
    mass: 0.7,
    points: 30,
    sound: 'hollow',
    bits: [spark('#ff7a3c', 14), seed('#ffe1a8', 8)],
    cuts: 1,
  },
  {
    id: 'frozenCucumber',
    kind: 'special',
    name: 'Frozen Cucumber',
    radius: 0.18,
    mass: 1.0,
    points: 30,
    sound: 'glass',
    bits: [shard('#d8f3ff', 14), spark('#ffffff', 8)],
    cuts: 1,
  },
  {
    id: 'emperorPumpkin',
    kind: 'special',
    name: 'Emperor’s Pumpkin',
    radius: 0.3,
    mass: 2.6,
    points: 40,
    sound: 'thud',
    bits: [chunk('#f29a2e', 8), spark('#ffd23f', 8)],
    cuts: 4,
  },
];

export const ALL_ITEMS: ItemSpec[] = [...VEGETABLES, ...HAZARDS, ...SPECIALS];

const BY_ID = new Map<ItemId, ItemSpec>(ALL_ITEMS.map((s) => [s.id, s]));

export function spec(id: ItemId): ItemSpec {
  return BY_ID.get(id)!;
}

export const VEG_IDS: VegId[] = VEGETABLES.map((v) => v.id as VegId);

/** The ordinary vegetable each special is a rare form of. It counts as that vegetable in a recipe. */
export const SPECIAL_BASE: Record<SpecialId, VegId> = {
  goldenDaikon: 'daikon',
  ghostPepper: 'pepper',
  frozenCucumber: 'cucumber',
  emperorPumpkin: 'pumpkin',
};

/** The vegetable an item is, for recipes and for its picture. Null for hazards. */
export function vegOf(item: ItemSpec): VegId | null {
  if (item.kind === 'veg') return item.id as VegId;
  if (item.kind === 'special') return SPECIAL_BASE[item.id as SpecialId];
  return null;
}
