// Everything a cut leaves behind: the two tumbling halves, the spray of seeds
// and juice, the flash along the blade, and the points floating up.
// All of it is for show; none of it affects the score.

import type { Bits, BitKind, ItemId } from './catalogue.ts';
import { drawHalf, type Sprite } from './art/vegetables.ts';
import { Pool, type Poolable } from './pool.ts';
import type { Snapshot } from './round.ts';

interface Piece extends Poolable {
  id: ItemId;
  /** True to show the cut-open picture, false for the outside (broken crockery). */
  inside: boolean;
  x: number;
  y: number;
  vx: number;
  vy: number;
  rot: number;
  spin: number;
  r: number;
  cutAngle: number;
  cutShift: number;
  side: number;
  age: number;
}

interface Particle extends Poolable {
  kind: BitKind;
  color: string;
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  rot: number;
  spin: number;
  gravity: number;
  life: number;
}

interface Slash extends Poolable {
  x: number;
  y: number;
  angle: number;
  length: number;
  age: number;
}

interface Popup extends Poolable {
  text: string;
  color: string;
  x: number;
  y: number;
  size: number;
  age: number;
}

const PIECE_SECONDS = 3;
const SLASH_SECONDS = 0.16;
const POPUP_SECONDS = 0.9;
const TAU = Math.PI * 2;

export class Effects {
  /** Counts down after a heavy hit; the game shakes the picture while it is above zero. */
  shake = 0;

  private pieces = new Pool<Piece>(64, () => ({
    active: false, id: 'carrot', inside: true, x: 0, y: 0, vx: 0, vy: 0, rot: 0, spin: 0, r: 0, cutAngle: 0, cutShift: 0, side: 1, age: 0,
  }));
  private particles = new Pool<Particle>(420, () => ({
    active: false, kind: 'drop', color: '#fff', x: 0, y: 0, vx: 0, vy: 0, size: 0, rot: 0, spin: 0, gravity: 0, life: 0,
  }));
  private slashes = new Pool<Slash>(12, () => ({ active: false, x: 0, y: 0, angle: 0, length: 0, age: 0 }));
  private popups = new Pool<Popup>(16, () => ({ active: false, text: '', color: '#fff', x: 0, y: 0, size: 0, age: 0 }));
  private rng: () => number;

  constructor(rng: () => number = Math.random) {
    this.rng = rng;
  }

  clear(): void {
    this.pieces.clear();
    this.particles.clear();
    this.slashes.clear();
    this.popups.clear();
    this.shake = 0;
  }

  /**
   * Splits an item in two along the blade. `angle` is the blade's direction and
   * `offset` how far its line passed from the centre, as the round reports them.
   */
  split(item: Snapshot, angle: number, offset: number, bladeVx: number, bladeVy: number, unit: number, inside: boolean): void {
    // Across the cut: the two halves fly apart along this.
    const nx = -Math.sin(angle);
    const ny = Math.cos(angle);
    // A little of the blade's own motion carries into the halves, but not enough to fling them off screen.
    const carry = Math.min(1, (unit * 0.9) / (Math.hypot(bladeVx, bladeVy) || 1)) * 0.22;

    for (const side of [1, -1]) {
      const piece = this.pieces.acquire();
      piece.id = item.spec.id;
      piece.inside = inside;
      piece.x = item.x;
      piece.y = item.y;
      piece.vx = item.vx * 0.6 + nx * side * unit * 0.55 + bladeVx * carry;
      piece.vy = item.vy * 0.6 + ny * side * unit * 0.55 + bladeVy * carry - unit * 0.25;
      piece.rot = item.rot;
      piece.spin = item.spin + side * (1.5 + this.rng() * 2.5);
      piece.r = item.r;
      piece.cutAngle = angle - item.rot;
      piece.cutShift = -offset;
      piece.side = side;
      piece.age = 0;
    }

    const slash = this.slashes.acquire();
    slash.x = item.x - nx * offset;
    slash.y = item.y - ny * offset;
    slash.angle = angle;
    slash.length = item.r * 2.6;
    slash.age = 0;

    if (item.spec.mass >= 1.6) this.shake = Math.max(this.shake, 0.12);
  }

  /** Throws out an item's debris. `angle` is the blade's direction; most of it flies across the cut. */
  burst(bits: Bits[], x: number, y: number, r: number, angle: number, unit: number, scale = 1): void {
    const rng = this.rng;
    for (const bit of bits) {
      const count = Math.round(bit.count * scale);
      for (let i = 0; i < count; i++) {
        const p = this.particles.acquire();
        // Mostly sideways from the cut, with some sprayed along the blade.
        const across = rng() < 0.75;
        const a = (across ? angle + (rng() < 0.5 ? 1 : -1) * Math.PI / 2 : angle) + (rng() - 0.5) * 1.3;
        const speed = unit * (0.5 + rng() * 1.9) * (bit.kind === 'leaf' ? 0.6 : 1) * (bit.kind === 'spark' ? 1.6 : 1);
        p.kind = bit.kind;
        p.color = bit.color;
        p.x = x + (rng() - 0.5) * r;
        p.y = y + (rng() - 0.5) * r;
        p.vx = Math.cos(a) * speed;
        p.vy = Math.sin(a) * speed - unit * 0.4;
        p.size = unit * (bit.kind === 'drop' ? 0.018 + rng() * 0.022 : bit.kind === 'seed' ? 0.02 : 0.03 + rng() * 0.03);
        p.rot = rng() * TAU;
        p.spin = (rng() - 0.5) * 14;
        // Leaves drift; sparks barely fall before they go out.
        p.gravity = unit * (bit.kind === 'leaf' ? 1.2 : bit.kind === 'spark' ? 0.6 : 3.2);
        p.life = bit.kind === 'spark' ? 0.25 + rng() * 0.25 : 0.7 + rng() * 0.7;
      }
    }
  }

  popup(text: string, x: number, y: number, size: number, color = '#fff8e6'): void {
    const popup = this.popups.acquire();
    popup.text = text;
    popup.x = x;
    popup.y = y;
    popup.size = size;
    popup.color = color;
    popup.age = 0;
  }

  /** `dt` should already be scaled by the world's speed, so slow motion slows the debris too. */
  update(dt: number, realDt: number, height: number): void {
    this.shake = Math.max(0, this.shake - realDt);

    for (const p of this.pieces.items) {
      if (!p.active) continue;
      p.age += dt;
      p.vy += this.pieceGravity * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.rot += p.spin * dt;
      if (p.age > PIECE_SECONDS || p.y - p.r * 2 > height) p.active = false;
    }

    for (const p of this.particles.items) {
      if (!p.active) continue;
      p.life -= dt;
      if (p.life <= 0 || p.y > height + 40) {
        p.active = false;
        continue;
      }
      p.vy += p.gravity * dt;
      if (p.kind === 'leaf') {
        // Leaves flutter: air drag, and a sideways sway.
        p.vx *= 1 - 1.5 * dt;
        p.vy *= 1 - 1.2 * dt;
        p.vx += Math.sin(p.life * 9 + p.rot) * 60 * dt;
      }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.rot += p.spin * dt;
    }

    for (const s of this.slashes.items) {
      if (!s.active) continue;
      s.age += realDt;
      if (s.age > SLASH_SECONDS) s.active = false;
    }
    for (const p of this.popups.items) {
      if (!p.active) continue;
      p.age += realDt;
      if (p.age > POPUP_SECONDS) p.active = false;
    }
  }

  /** Set by the game each frame from the player's reach. */
  pieceGravity = 900;

  draw(ctx: CanvasRenderingContext2D, sprites: Map<ItemId, Sprite>): void {
    for (const p of this.pieces.items) {
      if (!p.active) continue;
      const sprite = sprites.get(p.id);
      if (!sprite) continue;
      const fade = Math.min(1, (PIECE_SECONDS - p.age) / 0.4);
      ctx.globalAlpha = fade;
      drawHalf(ctx, p.inside ? sprite.inside : sprite.whole, p.x, p.y, p.r, p.rot, p.cutAngle, p.cutShift, p.side);
    }
    ctx.globalAlpha = 1;

    for (const p of this.particles.items) {
      if (!p.active) continue;
      this.drawParticle(ctx, p);
    }
    ctx.globalAlpha = 1;

    for (const s of this.slashes.items) {
      if (!s.active) continue;
      const t = s.age / SLASH_SECONDS;
      const half = (s.length / 2) * (0.7 + t * 0.6);
      const thick = s.length * 0.05 * (1 - t);
      ctx.save();
      ctx.translate(s.x, s.y);
      ctx.rotate(s.angle);
      ctx.globalAlpha = 1 - t;
      ctx.fillStyle = '#fffdf2';
      ctx.beginPath();
      ctx.moveTo(-half, 0);
      ctx.quadraticCurveTo(0, -thick, half, 0);
      ctx.quadraticCurveTo(0, thick, -half, 0);
      ctx.fill();
      ctx.restore();
    }

    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';
    for (const p of this.popups.items) {
      if (!p.active) continue;
      const t = p.age / POPUP_SECONDS;
      ctx.globalAlpha = t < 0.7 ? 1 : 1 - (t - 0.7) / 0.3;
      ctx.font = `900 ${Math.round(p.size)}px Georgia, "Hiragino Mincho ProN", serif`;
      const y = p.y - p.size * 1.6 * (1 - (1 - t) ** 2);
      ctx.strokeStyle = 'rgba(40,16,8,0.85)';
      ctx.lineWidth = p.size * 0.18;
      ctx.strokeText(p.text, p.x, y);
      ctx.fillStyle = p.color;
      ctx.fillText(p.text, p.x, y);
    }
    ctx.restore();
  }

  private drawParticle(ctx: CanvasRenderingContext2D, p: Particle): void {
    ctx.globalAlpha = Math.min(1, p.life / 0.3);
    ctx.fillStyle = p.color;
    const s = p.size;
    switch (p.kind) {
      case 'drop': {
        // Stretched along its flight, like a flying droplet.
        const stretch = 1 + Math.min(2, Math.hypot(p.vx, p.vy) / 500);
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(Math.atan2(p.vy, p.vx));
        ctx.beginPath();
        ctx.ellipse(0, 0, s * stretch, s, 0, 0, TAU);
        ctx.fill();
        ctx.restore();
        break;
      }
      case 'seed':
        ctx.beginPath();
        ctx.ellipse(p.x, p.y, s, s * 0.55, p.rot, 0, TAU);
        ctx.fill();
        break;
      case 'leaf':
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot);
        ctx.beginPath();
        ctx.moveTo(-s, 0);
        ctx.quadraticCurveTo(0, -s * 0.8, s, 0);
        ctx.quadraticCurveTo(0, s * 0.8, -s, 0);
        ctx.fill();
        ctx.restore();
        break;
      case 'chunk':
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot);
        ctx.fillRect(-s * 0.6, -s * 0.45, s * 1.2, s * 0.9);
        ctx.restore();
        break;
      case 'shard':
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot);
        ctx.beginPath();
        ctx.moveTo(-s, s * 0.5);
        ctx.lineTo(s * 0.9, s * 0.2);
        ctx.lineTo(-s * 0.1, -s * 0.9);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
        break;
      case 'spark': {
        const k = 0.03;
        ctx.strokeStyle = p.color;
        ctx.lineWidth = s * 0.35;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(p.x, p.y);
        ctx.lineTo(p.x - p.vx * k, p.y - p.vy * k);
        ctx.stroke();
        break;
      }
    }
  }
}
