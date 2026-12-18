// High scores, lifetime records and volume settings, kept in the browser between visits.

import type { ModeId } from './modes.ts';
import type { Stats } from './round.ts';

export interface Records {
  best: Record<ModeId, number>;
  bestCombo: number;
  sliced: number;
  recipes: number;
  rounds: number;
}

export interface Prefs {
  /** 0 to 1. */
  music: number;
  effects: number;
}

export interface Save {
  records: Records;
  prefs: Prefs;
}

/** The part of the browser's localStorage that is used, so tests can stand in for it. */
export interface Store {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

const KEY = 'veggie-samurai';

export function blankSave(): Save {
  return {
    records: { best: { trial: 0, clock: 0, zen: 0, chef: 0 }, bestCombo: 0, sliced: 0, recipes: 0, rounds: 0 },
    prefs: { music: 0.6, effects: 0.8 },
  };
}

function defaultStore(): Store | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    // Storage can be blocked (private browsing, embedded pages). The game still plays; it just forgets.
    return null;
  }
}

export function loadSave(store: Store | null = defaultStore()): Save {
  const save = blankSave();
  try {
    const raw = store?.getItem(KEY);
    if (!raw) return save;
    const data = JSON.parse(raw) as Partial<Save>;
    // Merge field by field, so a save from an older version still loads.
    Object.assign(save.records.best, data.records?.best);
    for (const key of ['bestCombo', 'sliced', 'recipes', 'rounds'] as const) {
      const value = data.records?.[key];
      if (typeof value === 'number') save.records[key] = value;
    }
    for (const key of ['music', 'effects'] as const) {
      const value = data.prefs?.[key];
      if (typeof value === 'number') save.prefs[key] = Math.min(1, Math.max(0, value));
    }
  } catch {
    // A damaged save is treated as no save.
  }
  return save;
}

export function storeSave(save: Save, store: Store | null = defaultStore()): void {
  try {
    store?.setItem(KEY, JSON.stringify(save));
  } catch {
    // Full or blocked storage: nothing useful to do.
  }
}

/** Adds a finished round to the records. Returns true if it set a new best score for its mode. */
export function recordRound(save: Save, modeId: ModeId, score: number, stats: Stats): boolean {
  const records = save.records;
  records.rounds += 1;
  records.sliced += stats.sliced;
  records.recipes += stats.recipes;
  records.bestCombo = Math.max(records.bestCombo, stats.bestCombo);
  if (score <= records.best[modeId]) return false;
  records.best[modeId] = score;
  return true;
}
