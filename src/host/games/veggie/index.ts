// Veggie Samurai: the game as the app sees it. This file owns the screens
// (title, menus, play, pause, results) and turns what happens in a round into
// pictures and sound. The rules themselves live in round.ts.

import type { Game, GameInput } from '../game.ts';
import { HoldButton, touching } from '../../holdButton.ts';
import { brushText, drawTrail } from './art/brush.ts';
import { type ButtonLook, drawHud, drawRecipe, GOLD, INK, label, lanternButton, paper, PAPER, seal, SEAL } from './art/hud.ts';
import { Scenery } from './art/scene.ts';
import { buildSprites, drawWhole, type Sprite } from './art/vegetables.ts';
import { audioLocked, setMusicDucked, setVolumes } from './audio/engine.ts';
import { Music } from './audio/music.ts';
import * as sfx from './audio/sfx.ts';
import { Blades, START_SPEED } from './blades.ts';
import type { ItemId } from './catalogue.ts';
import { Effects } from './effects.ts';
import { mode, type ModeId, MODES } from './modes.ts';
import { Round, type RoundEvent } from './round.ts';
import { loadSave, recordRound, storeSave } from './storage.ts';

type Screen = 'title' | 'modes' | 'settings' | 'records' | 'playing' | 'paused' | 'results';

interface MenuItem extends ButtonLook {
  act(): void;
}

interface Banner {
  text: string;
  sub: string;
  color: string;
  x: number;
  y: number;
  size: number;
  age: number;
}

const BANNER_SECONDS = 1.6;
/** Hands are ignored for a moment after a screen appears, so a hand already there does not pick something. */
const MENU_LOCK_SECONDS = 0.7;
const PAUSE_HOLD_SECONDS = 1.2;
const TAU = Math.PI * 2;
const clamp = (v: number, lo: number, hi: number) => Math.min(Math.max(v, lo), hi);

const AURA: Partial<Record<ItemId, string>> = {
  goldenDaikon: '255,227,122',
  ghostPepper: '255,106,60',
  frozenCucumber: '154,220,245',
  emperorPumpkin: '255,210,63',
};

const SPECIAL_NAMES: Record<string, [string, string]> = {
  goldenDaikon: ['Golden Daikon!', '+150'],
  ghostPepper: ['Ghost Pepper!', 'Faster, and double points'],
  frozenCucumber: ['Frozen Cucumber!', 'Time slows'],
  emperorPumpkin: ['Emperor’s Pumpkin!', '+200 and a feast'],
};

export class VeggieSamurai implements Game {
  readonly drawsHands = true;
  wantsExit = false;

  private screen: Screen = 'title';
  private screenTime = 0;
  private save = loadSave();
  private sprites: Map<ItemId, Sprite> | null = null;
  private scenery = new Scenery();
  private blades = new Blades();
  private effects = new Effects();
  private music = new Music();

  private round: Round | null = null;
  /** Vegetables to slice for fun behind the menus. No score, no end. */
  private demo = new Round(mode('zen'));
  private lastMode: ModeId = 'trial';
  private newBest = false;

  private holds = Array.from({ length: 6 }, () => new HoldButton());
  private hot: boolean[] = [];
  /** False from when a screen appears until hands are clear of its buttons. */
  private armed = false;
  private pauseHold = new HoldButton();
  private banners: Banner[] = [];
  /** Seconds since the last combo cut, counted down: while above zero the blade rings. */
  private comboHeat = 0;
  /** Counts down after a mistake, for a red flash. */
  private flash = 0;
  private suspended = false;

  // ---- Coming and going ----

  enter(): void {
    this.sprites ??= buildSprites();
    setVolumes(this.save.prefs.music, this.save.prefs.effects);
    this.round = null;
    this.demo = new Round(mode('zen'));
    this.effects.clear();
    this.blades.clear();
    this.go('title');
    this.music.setMood('menu');
    setMusicDucked(false);

    // ?mode=trial (or clock, zen, chef) in the address goes straight into a round.
    const wanted = typeof location === 'undefined' ? null : new URLSearchParams(location.search).get('mode');
    const direct = MODES.find((m) => m.id === wanted);
    if (direct && !this.skippedMenu) {
      this.skippedMenu = true;
      this.startRound(direct.id);
    }
  }

  /** The address's ?mode= applies once, on arrival, not every time the game is re-entered. */
  private skippedMenu = false;

  leave(): void {
    this.music.setMood('off');
  }

  setSuspended(suspended: boolean): void {
    this.suspended = suspended;
    setMusicDucked(suspended || this.screen === 'paused');
  }

  togglePause(): void {
    if (this.screen === 'playing') this.go('paused');
    else if (this.screen === 'paused') this.go('playing');
  }

  private go(screen: Screen): void {
    this.screen = screen;
    this.screenTime = 0;
    for (const hold of this.holds) hold.reset();
    this.hot.length = 0;
    this.armed = false;
    this.pauseHold.reset();
    setMusicDucked(this.suspended || screen === 'paused');
  }

  private startRound(id: ModeId): void {
    this.lastMode = id;
    this.round = new Round(mode(id));
    this.effects.clear();
    this.banners.length = 0;
    this.newBest = false;
    this.music.setMood(id === 'zen' ? 'zen' : 'play');
    this.music.setIntensity(0);
    this.go('playing');
  }

  private endRound(): void {
    const round = this.round;
    if (!round) return;
    sfx.gong();
    this.newBest = recordRound(this.save, round.mode.id, round.score, round.stats);
    storeSave(this.save);
    this.demo = new Round(mode('zen'));
    this.music.setMood('menu');
    this.go('results');
  }

  // ---- Menus ----

  private menu(): MenuItem[] {
    const back = (to: Screen): MenuItem => ({ glyph: '戻', label: 'Back', act: () => this.go(to) });
    switch (this.screen) {
      case 'title':
        return [
          { glyph: '記', label: 'Records', act: () => this.go('records') },
          { glyph: '出', label: 'Other games', act: () => (this.wantsExit = true) },
          { glyph: '始', label: 'Play', act: () => this.go('modes') },
          { glyph: '設', label: 'Settings', act: () => this.go('settings') },
        ];
      case 'modes':
        return [
          back('title'),
          ...MODES.map((m) => ({ glyph: m.jp[0], label: m.name, note: m.blurb, act: () => this.startRound(m.id) })),
        ];
      case 'settings': {
        const prefs = this.save.prefs;
        // Each hold steps the volume up a notch; after full it goes back to silent.
        const step = (key: 'music' | 'effects') => () => {
          prefs[key] = prefs[key] >= 0.99 ? 0 : Math.min(1, Math.round((prefs[key] + 0.25) * 4) / 4);
          setVolumes(prefs.music, prefs.effects);
          storeSave(this.save);
          if (key === 'effects') sfx.comboStep(4);
        };
        const pips = (v: number) => '●'.repeat(Math.round(v * 4)) + '○'.repeat(4 - Math.round(v * 4));
        return [
          back('title'),
          { glyph: '楽', label: 'Music', note: pips(prefs.music), act: step('music') },
          { glyph: '効', label: 'Effects', note: pips(prefs.effects), act: step('effects') },
        ];
      }
      case 'records':
        return [back('title')];
      case 'paused':
        return [
          { glyph: '終', label: 'End round', act: () => this.endRound() },
          { glyph: '続', label: 'Resume', act: () => this.go('playing') },
          { glyph: '再', label: 'Restart', act: () => this.startRound(this.lastMode) },
        ];
      case 'results':
        return [
          { glyph: '戻', label: 'Modes', act: () => this.go('modes') },
          { glyph: '再', label: 'Again', act: () => this.startRound(this.lastMode) },
        ];
      default:
        return [];
    }
  }

  private unit(input: GameInput): number {
    return input.body?.reach ?? Math.min(input.width, input.height) * 0.3;
  }

  /**
   * Menu buttons sit within reach on either side of the player: the first half
   * down the left, the rest down the right. The space above the head is left
   * clear for the screen's title.
   */
  private spots(input: GameInput, count: number): { x: number; y: number; r: number }[] {
    const unit = this.unit(input);
    const cx = input.body?.x ?? input.width / 2;
    const cy = input.body?.y ?? input.height * 0.45;
    const r = unit * 0.19;
    const leftCount = Math.floor(count / 2);
    // Angles from straight up, in degrees, for one, two or three buttons on a side.
    const ANGLES = [[], [85], [62, 112], [48, 93, 138]];
    const spots = [];
    for (let i = 0; i < count; i++) {
      const left = i < leftCount;
      const column = ANGLES[left ? leftCount : count - leftCount];
      const angle = ((column[left ? i : i - leftCount] * Math.PI) / 180) * (left ? -1 : 1);
      spots.push({
        x: clamp(cx + Math.sin(angle) * unit * 0.98, r * 1.3, input.width - r * 1.3),
        y: clamp(cy - Math.cos(angle) * unit * 0.98, r * 1.3, input.height - r * 2.4),
        r,
      });
    }
    return spots;
  }

  private updateMenu(dt: number, input: GameInput): void {
    const items = this.menu();
    if (this.screenTime < MENU_LOCK_SECONDS) return;
    const spots = this.spots(input, items.length);
    const reach = this.unit(input) * 0.1;

    // A new screen's buttons do nothing until every hand has moved off them.
    // Otherwise the hand that chose "Play" would go on to choose whatever appears under it.
    if (!this.armed) {
      this.armed = !spots.some((spot) => touching(input.hands, spot.x, spot.y, spot.r + reach));
      return;
    }

    for (let i = 0; i < items.length; i++) {
      const held = touching(input.hands, spots[i].x, spots[i].y, spots[i].r + reach);
      if (held && !this.hot[i]) sfx.click();
      this.hot[i] = held;
      if (this.holds[i].update(dt, held)) {
        sfx.select();
        items[i].act();
        return;
      }
    }
  }

  // ---- Each frame ----

  update(dt: number, input: GameInput): void {
    const unit = this.unit(input);
    this.screenTime += dt;
    this.scenery.update(dt);
    this.effects.pieceGravity = unit * 3.2;
    this.comboHeat = Math.max(0, this.comboHeat - dt);
    this.flash = Math.max(0, this.flash - dt);
    for (const banner of this.banners) banner.age += dt;
    this.banners = this.banners.filter((b) => b.age < BANNER_SECONDS);

    const strokes = this.blades.update(dt, input.hands, unit);
    for (const blade of strokes.started) {
      sfx.swoosh(clamp((blade.speed / unit - START_SPEED) / 5, 0, 1), false, this.comboHeat > 0);
    }
    for (let i = 0; i < strokes.long.length; i++) sfx.swoosh(1, true, this.comboHeat > 0);

    if (this.screen === 'playing' && this.round) {
      const round = this.round;
      round.update(dt, input, this.blades.blades);
      for (const event of round.events) this.react(event, unit, false);
      this.effects.update(dt * round.speed, dt, input.height);
      this.music.setIntensity(round.difficulty * (round.ghost > 0 ? 1.25 : 1));

      if (this.screen === 'playing') {
        const p = this.pauseSpot(input);
        if (this.pauseHold.update(dt, touching(input.hands, p.x, p.y, p.r + unit * 0.08), PAUSE_HOLD_SECONDS)) {
          sfx.select();
          this.go('paused');
        }
      }
      return;
    }

    if (this.screen !== 'paused') {
      this.demo.update(dt, input, this.blades.blades);
      for (const event of this.demo.events) this.react(event, unit, true);
      this.effects.update(dt, dt, input.height);
    }
    this.updateMenu(dt, input);
  }

  /** Turns something that happened in a round into sound and pictures. `quiet` is the menu's practice round: no scores. */
  private react(e: RoundEvent, unit: number, quiet: boolean): void {
    const fx = this.effects;
    const text = unit * 0.13;
    switch (e.type) {
      case 'launch':
        sfx.launch(e.item.spec.mass);
        break;

      case 'cut': {
        const { item } = e;
        if (!e.final) {
          sfx.chip();
          fx.burst(item.spec.bits, item.x, item.y, item.r, e.angle, unit, 0.6);
          fx.shake = 0.12;
          if (!quiet) fx.popup(`+${e.points}`, item.x, item.y - item.r, text);
          break;
        }
        fx.split(item, e.angle, e.offset, e.bladeVx, e.bladeVy, unit, true);
        fx.burst(item.spec.bits, item.x, item.y, item.r, e.angle, unit);
        sfx.cut(item.spec.sound, item.spec.radius / 0.16);
        if (e.chain >= 2) {
          sfx.comboStep(e.chain);
          this.comboHeat = 1.2;
        }
        if (quiet) break;
        if (e.wrong) fx.popup('Not in the recipe', item.x, item.y - item.r, text * 0.9, '#ff9a80');
        else fx.popup(e.clean ? `+${e.points} clean` : `+${e.points}`, item.x, item.y - item.r, text, e.clean ? GOLD : '#fff8e6');
        break;
      }

      case 'hazard': {
        const { item } = e;
        // Crockery breaks in two and scatters; the pieces show its outside, since it has no inside to show.
        fx.split(item, e.angle, 0, 0, 0, unit, false);
        fx.burst(item.spec.bits, item.x, item.y, item.r, e.angle, unit, 1.4);
        fx.shake = 0.25;
        this.flash = 0.3;
        sfx.hazard(item.spec.sound);
        if (!quiet && e.penalty > 0) fx.popup(`−${e.penalty}`, item.x, item.y - item.r, text, '#ff9a80');
        break;
      }

      case 'miss':
        if (e.item.spec.kind !== 'hazard') sfx.drop();
        break;

      case 'combo':
        sfx.comboFinish(e.count);
        if (quiet) break;
        // Bigger combos earn grander words: "splendid", then "magnificent".
        this.banner(e.count >= 7 ? '天晴！' : e.count >= 5 ? '見事！' : `${e.count} Combo`, e.count >= 5 ? `${e.count} combo  +${e.bonus}` : `+${e.bonus}`, e.x, e.y, e.count >= 5 ? SEAL : INK, e.count >= 5 ? 1.5 : 1);
        break;

      case 'special': {
        sfx.special(e.id);
        const [name, sub] = SPECIAL_NAMES[e.id];
        if (!quiet) this.banner(name, sub, e.x, e.y, INK, 1);
        break;
      }

      case 'recipeOffer':
        sfx.ingredient(0);
        break;
      case 'recipeProgress':
        sfx.ingredient(Object.values(this.round?.recipes.have ?? {}).reduce((sum, n) => sum + (n ?? 0), 0));
        break;
      case 'recipeDone':
        sfx.recipeDone();
        this.banner(`${e.recipe.name} 完成！`, `+${e.bonus}  Chef’s Focus`, -1, -1, SEAL, 1.2);
        break;
      case 'recipeExpired':
        break;

      case 'lifeLost':
        sfx.lifeLost();
        this.flash = 0.3;
        break;

      case 'over':
        this.endRound();
        break;
    }
  }

  /** A burst of brush lettering. Pass a negative position to centre it. */
  private banner(text: string, sub: string, x: number, y: number, color: string, size: number): void {
    if (this.banners.length >= 3) this.banners.shift();
    this.banners.push({ text, sub, color, x, y, size, age: 0 });
  }

  private pauseSpot(input: GameInput): { x: number; y: number; r: number } {
    const unit = this.unit(input);
    const r = unit * 0.11;
    const cx = input.body?.x ?? input.width / 2;
    const cy = input.body?.y ?? input.height * 0.45;
    return {
      x: clamp(cx + unit * 1.08, r * 1.5, input.width - r * 1.5),
      y: clamp(cy - unit * 0.82, r * 1.5 + 100, input.height - r * 3),
      r,
    };
  }

  // ---- Drawing ----

  drawBackground(ctx: CanvasRenderingContext2D, input: GameInput): void {
    const inRound = this.round && (this.screen === 'playing' || this.screen === 'paused' || this.screen === 'results');
    const scene = inRound ? this.round!.mode.scene : 'courtyard';
    this.scenery.draw(ctx, scene, input.width, input.height);
    this.scenery.drawDrifters(ctx, scene, input.width, input.height);
  }

  draw(ctx: CanvasRenderingContext2D, input: GameInput): void {
    const { width: w, height: h } = input;
    const sprites = this.sprites;
    if (!sprites) return;
    const s = Math.min(w, h) / 720;
    const unit = this.unit(input);
    const inRound = (this.screen === 'playing' || this.screen === 'paused') && this.round;
    const round = inRound ? this.round! : this.demo;

    ctx.save();
    if (this.effects.shake > 0) {
      const k = this.effects.shake * unit * 0.12;
      ctx.translate((Math.random() - 0.5) * k, (Math.random() - 0.5) * k);
    }
    if (this.screen !== 'results') this.drawItems(ctx, round, sprites);
    this.effects.draw(ctx, sprites);
    ctx.restore();

    this.drawBlades(ctx, unit, inRound ? this.round! : null);

    if (inRound) {
      const r = this.round!;
      // The whole picture takes on the colour of whatever is in effect.
      if (r.frozen > 0) {
        ctx.fillStyle = `rgba(120,190,255,${0.14 * Math.min(1, r.frozen)})`;
        ctx.fillRect(0, 0, w, h);
      }
      if (r.ghost > 0) {
        const g = ctx.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.3, w / 2, h / 2, Math.hypot(w, h) * 0.55);
        g.addColorStop(0, 'rgba(255,80,20,0)');
        g.addColorStop(1, `rgba(255,80,20,${0.3 * Math.min(1, r.ghost)})`);
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, w, h);
      }
      drawHud(ctx, r, this.save.records.best[r.mode.id], w, s, sprites);
      drawRecipe(ctx, r, 24 * s, 124 * s, s, sprites);
    }

    if (this.flash > 0) {
      ctx.fillStyle = `rgba(200,30,20,${this.flash})`;
      ctx.fillRect(0, 0, w, h);
    }

    switch (this.screen) {
      case 'playing': {
        const p = this.pauseSpot(input);
        // Faint until a hand rests on it, so it does not hide what flies behind.
        ctx.save();
        ctx.globalAlpha = this.pauseHold.progress > 0 ? 1 : 0.55;
        lanternButton(ctx, { glyph: '休', label: this.round?.mode.id === 'zen' ? 'Pause / finish' : 'Pause' }, p.x, p.y, p.r, this.pauseHold.progress, this.pauseHold.progress > 0);
        ctx.restore();
        break;
      }
      case 'paused':
        ctx.fillStyle = 'rgba(20,8,4,0.5)';
        ctx.fillRect(0, 0, w, h);
        brushText(ctx, 'Paused', w / 2, 80 * s, 84 * s, PAPER, { shadow: INK });
        break;
      case 'title':
        this.drawTitle(ctx, w, s);
        break;
      case 'modes':
        brushText(ctx, 'Choose your path', w / 2, 72 * s, Math.min(72 * s, w / 11), PAPER, { shadow: INK });
        break;
      case 'settings':
        brushText(ctx, 'Settings', w / 2, 72 * s, 72 * s, PAPER, { shadow: INK });
        label(ctx, 'Hold a lantern to step the volume', w / 2, 128 * s, 22 * s, PAPER, 'center', 500);
        break;
      case 'records':
        this.drawRecords(ctx, s);
        break;
      case 'results':
        this.drawResults(ctx, s);
        break;
    }

    if (this.screen !== 'playing') this.drawMenu(ctx, input);
    this.drawBanners(ctx, w, h, s);

    if (audioLocked() && this.screen !== 'playing') {
      label(ctx, 'Click the big screen once to turn on sound', w / 2, h - 28 * s, 20 * s, GOLD, 'center', 500);
    }
  }

  private drawItems(ctx: CanvasRenderingContext2D, round: Round, sprites: Map<ItemId, Sprite>): void {
    for (const item of round.items.items) {
      if (!item.active) continue;
      const sprite = sprites.get(item.spec.id);
      if (!sprite) continue;

      // Rare vegetables glow; things not to hit carry a faint red warning.
      const aura = AURA[item.spec.id] ?? (item.spec.kind === 'hazard' ? '210,40,30' : null);
      if (aura) {
        const strength = item.spec.kind === 'hazard' ? 0.3 : 0.5 + Math.sin(this.screenTime * 6) * 0.15;
        const g = ctx.createRadialGradient(item.x, item.y, item.r * 0.4, item.x, item.y, item.r * 1.9);
        g.addColorStop(0, `rgba(${aura},${strength})`);
        g.addColorStop(1, `rgba(${aura},0)`);
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(item.x, item.y, item.r * 1.9, 0, TAU);
        ctx.fill();
      }

      drawWhole(ctx, sprite.whole, item.x, item.y, item.r * (1 + item.flash * 0.8), item.rot);

      // The Emperor's Pumpkin shows how many more strokes it needs.
      if (item.spec.cuts > 1) {
        for (let i = 0; i < item.cutsLeft; i++) {
          ctx.fillStyle = GOLD;
          ctx.beginPath();
          ctx.arc(item.x + (i - (item.cutsLeft - 1) / 2) * item.r * 0.3, item.y - item.r * 1.55, item.r * 0.09, 0, TAU);
          ctx.fill();
        }
      }
    }
  }

  private drawBlades(ctx: CanvasRenderingContext2D, unit: number, round: Round | null): void {
    const edge = round?.focus ? '#8fe0a0' : round?.ghost ? '#ff8a4a' : round?.frozen ? '#bfe9ff' : '#ffd98a';
    const width = unit * (round?.focus ? 0.085 : 0.05);
    for (const blade of this.blades.blades) {
      drawTrail(ctx, blade.trail, width, edge);
      // The hand itself: a bright point while cutting, a quiet ring otherwise.
      ctx.save();
      ctx.shadowColor = edge;
      ctx.shadowBlur = unit * 0.08;
      ctx.beginPath();
      ctx.arc(blade.x, blade.y, unit * (blade.active ? 0.035 : 0.045), 0, TAU);
      if (blade.active) {
        ctx.fillStyle = '#fffdf4';
        ctx.fill();
      } else {
        ctx.strokeStyle = 'rgba(255,253,244,0.85)';
        ctx.lineWidth = unit * 0.014;
        ctx.stroke();
      }
      ctx.restore();
    }
  }

  private drawMenu(ctx: CanvasRenderingContext2D, input: GameInput): void {
    const items = this.menu();
    const spots = this.spots(input, items.length);
    // Buttons fade in while they are still ignoring hands.
    ctx.save();
    ctx.globalAlpha = clamp(this.screenTime / MENU_LOCK_SECONDS, 0.25, 1);
    items.forEach((item, i) => {
      lanternButton(ctx, item, spots[i].x, spots[i].y, spots[i].r, this.holds[i].progress, this.hot[i] ?? false);
    });
    ctx.restore();
  }

  private drawTitle(ctx: CanvasRenderingContext2D, w: number, s: number): void {
    const t = this.screenTime;
    const size = Math.min(92 * s, w / 9.5);
    // Stamps on, then drifts gently.
    const scale = t < 0.35 ? 1.5 - (t / 0.35) * 0.5 : 1;
    const y = 86 * s + Math.sin(t * 1.4) * 4 * s;
    brushText(ctx, 'Veggie Samurai', w / 2, y, size, PAPER, { scale, shadow: INK, alpha: clamp(t / 0.25, 0, 1) });
    if (t > 0.35) {
      seal(ctx, '侍', w / 2 + size * 4.05, y + size * 0.05, size * 0.62);
      label(ctx, '野菜侍  ·  Swing a hand to slice. Hold a lantern to choose.', w / 2, y + size * 0.82, 22 * s, PAPER, 'center', 500);
    }
  }

  private drawRecords(ctx: CanvasRenderingContext2D, s: number): void {
    const records = this.save.records;
    const pw = 400 * s;
    const x = 28 * s;
    const y = 28 * s;
    paper(ctx, x, y, pw, 400 * s);
    brushText(ctx, 'Records', x + 24 * s, y + 46 * s, 52 * s, INK, { align: 'left' });
    seal(ctx, '記', x + pw - 50 * s, y + 46 * s, 50 * s);
    const rows: [string, string][] = [
      ...MODES.filter((m) => m.id !== 'zen').map((m): [string, string] => [m.name, `${records.best[m.id]}`]),
      ['Best combo', `${records.bestCombo}`],
      ['Vegetables sliced', `${records.sliced}`],
      ['Recipes completed', `${records.recipes}`],
      ['Rounds played', `${records.rounds}`],
    ];
    this.rows(ctx, rows, x + 26 * s, y + 112 * s, pw - 52 * s, 40 * s, s);
  }

  private drawResults(ctx: CanvasRenderingContext2D, s: number): void {
    const round = this.round;
    if (!round) return;
    const { stats } = round;
    const zen = round.mode.id === 'zen';
    const pw = 400 * s;
    const x = 28 * s;
    const y = 28 * s;
    paper(ctx, x, y, pw, (zen ? 330 : 470) * s);
    brushText(ctx, round.mode.name, x + 24 * s, y + 44 * s, 40 * s, INK, { align: 'left' });

    let top = y + 96 * s;
    if (!zen) {
      brushText(ctx, `${round.score}`, x + 24 * s, y + 124 * s, 92 * s, SEAL, { align: 'left' });
      if (this.newBest) {
        seal(ctx, '新', x + pw - 58 * s, y + 118 * s, 64 * s, 0.08);
        label(ctx, 'New best', x + pw - 58 * s, y + 166 * s, 18 * s, SEAL, 'center');
      } else {
        ctx.save();
        ctx.font = `500 ${Math.round(20 * s)}px Georgia, "Hiragino Mincho ProN", serif`;
        ctx.textAlign = 'right';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = INK;
        ctx.fillText(`Best ${this.save.records.best[round.mode.id]}`, x + pw - 26 * s, y + 132 * s);
        ctx.restore();
      }
      top = y + 206 * s;
    }

    const tried = stats.sliced + stats.missed;
    const rows: [string, string][] = [
      ['Sliced', `${stats.sliced}`],
      ['Clean cuts', `${stats.clean}`],
      ['Best combo', `${stats.bestCombo}`],
    ];
    if (!zen) {
      rows.push(['Caught', tried ? `${Math.round((stats.sliced / tried) * 100)}%` : '–']);
      if (round.mode.recipes !== 'none') rows.push(['Recipes', `${stats.recipes}`]);
      if (round.mode.hazards) rows.push(['Hazards hit', `${stats.hazards}`]);
    }
    rows.push(['Time', `${Math.floor(stats.seconds / 60)}:${String(Math.floor(stats.seconds % 60)).padStart(2, '0')}`]);
    this.rows(ctx, rows, x + 26 * s, top, pw - 52 * s, 38 * s, s);
  }

  /** A list of name and value pairs, written in ink on a paper panel. */
  private rows(ctx: CanvasRenderingContext2D, rows: [string, string][], x: number, y: number, width: number, step: number, s: number): void {
    ctx.save();
    ctx.textBaseline = 'middle';
    ctx.fillStyle = INK;
    rows.forEach(([name, value], i) => {
      const ry = y + i * step;
      ctx.font = `500 ${Math.round(23 * s)}px Georgia, "Hiragino Mincho ProN", serif`;
      ctx.textAlign = 'left';
      ctx.fillText(name, x, ry);
      ctx.font = `800 ${Math.round(25 * s)}px Georgia, "Hiragino Mincho ProN", serif`;
      ctx.textAlign = 'right';
      ctx.fillText(value, x + width, ry);
      ctx.fillStyle = 'rgba(74,44,22,0.18)';
      ctx.fillRect(x, ry + step * 0.46, width, 1);
      ctx.fillStyle = INK;
    });
    ctx.restore();
  }

  private drawBanners(ctx: CanvasRenderingContext2D, w: number, h: number, s: number): void {
    this.banners.forEach((b, i) => {
      // Stamps on large, settles, then fades.
      const scale = b.age < 0.12 ? 1.6 - (b.age / 0.12) * 0.6 : 1;
      const alpha = b.age > 1.2 ? 1 - (b.age - 1.2) / (BANNER_SECONDS - 1.2) : 1;
      const size = 64 * s * b.size;
      const centred = b.x < 0;
      const x = centred ? w / 2 : clamp(b.x, size * 2.2, w - size * 2.2);
      const y = centred ? h * 0.24 + i * size * 1.6 : clamp(b.y - size, size, h - size * 2);
      brushText(ctx, b.text, x, y, size, b.color === INK ? PAPER : '#ffe9c9', { scale, alpha, shadow: b.color === INK ? INK : SEAL });
      ctx.save();
      ctx.globalAlpha = alpha;
      label(ctx, b.sub, x, y + size * 0.72, size * 0.36, GOLD, 'center');
      ctx.restore();
    });
  }
}
