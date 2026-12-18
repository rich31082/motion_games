// The three backdrops: a courtyard at dusk, a lantern-lit kitchen, and a
// garden in the morning. Each is painted once per window size and kept; only
// the lantern glow and the drifting petals and leaves are drawn fresh each frame.

import type { SceneId } from '../modes.ts';

type Ctx = CanvasRenderingContext2D;
const TAU = Math.PI * 2;

function seeded(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function vertical(c: Ctx, w: number, y0: number, y1: number, stops: [number, string][]): void {
  const g = c.createLinearGradient(0, y0, 0, y1);
  for (const [at, color] of stops) g.addColorStop(at, color);
  c.fillStyle = g;
  c.fillRect(0, y0, w, y1 - y0);
}

/** A mountain range as a filled ridge line. `peak` adds one tall cone, as of a far-off volcano. */
function ridge(c: Ctx, w: number, h: number, base: number, height: number, color: string, rand: () => number, peak?: { x: number; height: number }): void {
  const phases = [rand() * TAU, rand() * TAU, rand() * TAU];
  const y = (x: number) => {
    const t = x / w;
    let v = Math.sin(t * 5 + phases[0]) * 0.5 + Math.sin(t * 11 + phases[1]) * 0.3 + Math.sin(t * 23 + phases[2]) * 0.2;
    v = (v + 1) / 2;
    let top = base - v * height;
    if (peak) {
      const d = Math.abs(x - peak.x) / (peak.height * 1.35);
      if (d < 1) top = Math.min(top, base - height * 0.4 - peak.height * (1 - d ** 1.25));
    }
    return top;
  };
  c.fillStyle = color;
  c.beginPath();
  c.moveTo(0, h);
  for (let x = 0; x <= w; x += 6) c.lineTo(x, y(x));
  c.lineTo(w, h);
  c.closePath();
  c.fill();

  if (peak) {
    // Snow on the summit.
    c.fillStyle = 'rgba(255,245,235,0.8)';
    c.beginPath();
    const top = y(peak.x);
    const half = peak.height * 0.3;
    c.moveTo(peak.x, top);
    for (let i = 0; i <= 8; i++) {
      const x = peak.x - half + (i / 8) * half * 2;
      c.lineTo(x, y(x) + (i % 2 ? peak.height * 0.16 : peak.height * 0.07));
    }
    for (let x = peak.x + half; x >= peak.x - half; x -= 6) c.lineTo(x, y(x));
    c.closePath();
    c.fill();
  }
}

/** A cloud in the old woodblock style: stacked rounded bars. */
function cloud(c: Ctx, x: number, y: number, width: number, color: string): void {
  const bar = width * 0.09;
  c.fillStyle = color;
  for (const [dx, dy, len] of [[0, 0, 1], [0.18, -1, 0.6], [-0.12, 1, 0.75], [0.3, 2, 0.4]]) {
    c.beginPath();
    c.roundRect(x + dx * width - (width * len) / 2, y + dy * bar * 1.15, width * len, bar, bar / 2);
    c.fill();
  }
}

function bamboo(c: Ctx, x: number, h: number, thickness: number, lean: number, color: string, leafColor: string, rand: () => number): void {
  const segments = 7;
  c.save();
  for (let i = 0; i < segments; i++) {
    const y0 = h - (i / segments) * h * 1.05;
    const y1 = h - ((i + 1) / segments) * h * 1.05;
    const x0 = x + lean * (i / segments);
    const x1 = x + lean * ((i + 1) / segments);
    const g = c.createLinearGradient(x0 - thickness / 2, 0, x0 + thickness / 2, 0);
    g.addColorStop(0, color);
    g.addColorStop(0.35, 'rgba(255,255,255,0.18)');
    g.addColorStop(1, color);
    c.fillStyle = color;
    c.beginPath();
    c.moveTo(x0 - thickness / 2, y0);
    c.lineTo(x1 - thickness / 2, y1 + 3);
    c.lineTo(x1 + thickness / 2, y1 + 3);
    c.lineTo(x0 + thickness / 2, y0);
    c.closePath();
    c.fill();
    c.fillStyle = g;
    c.fill();
    // The joint between segments.
    c.fillStyle = 'rgba(0,0,0,0.35)';
    c.fillRect(x1 - thickness / 2 - 1, y1, thickness + 2, 3);

    if (i > 1 && rand() < 0.75) {
      const side = rand() < 0.5 ? -1 : 1;
      for (let k = 0; k < 3; k++) {
        const angle = (side < 0 ? Math.PI : 0) + side * (-0.5 + k * 0.4) + (rand() - 0.5) * 0.3;
        const length = thickness * (2.2 + rand() * 1.6);
        c.save();
        c.translate(x1, y1);
        c.rotate(angle);
        c.fillStyle = leafColor;
        c.beginPath();
        c.moveTo(0, 0);
        c.quadraticCurveTo(length * 0.5, -length * 0.14, length, 0);
        c.quadraticCurveTo(length * 0.5, length * 0.14, 0, 0);
        c.fill();
        c.restore();
      }
    }
  }
  c.restore();
}

interface Lantern {
  x: number;
  y: number;
  size: number;
}

function paperLantern(c: Ctx, { x, y, size }: Lantern): void {
  c.save();
  c.strokeStyle = 'rgba(20,10,5,0.9)';
  c.lineWidth = Math.max(1.5, size * 0.03);
  c.beginPath();
  c.moveTo(x, 0);
  c.lineTo(x, y - size * 0.62);
  c.stroke();

  const g = c.createRadialGradient(x, y, size * 0.05, x, y, size * 0.7);
  g.addColorStop(0, '#ffd98a');
  g.addColorStop(0.5, '#f0763a');
  g.addColorStop(1, '#a52a18');
  c.fillStyle = g;
  c.beginPath();
  c.ellipse(x, y, size * 0.46, size * 0.56, 0, 0, TAU);
  c.fill();
  // The bamboo hoops under the paper.
  c.strokeStyle = 'rgba(90,20,10,0.45)';
  c.lineWidth = Math.max(1, size * 0.018);
  for (let i = -3; i <= 3; i++) {
    const dy = (i / 4) * size * 0.56;
    const half = size * 0.46 * Math.sqrt(1 - (dy / (size * 0.56)) ** 2);
    c.beginPath();
    c.ellipse(x, y + dy, half, size * 0.05, 0, 0, Math.PI);
    c.stroke();
  }
  c.fillStyle = '#1c100a';
  c.fillRect(x - size * 0.2, y - size * 0.64, size * 0.4, size * 0.1);
  c.fillRect(x - size * 0.2, y + size * 0.54, size * 0.4, size * 0.1);
  // The tassel.
  c.strokeStyle = '#c8281e';
  c.lineWidth = Math.max(1.5, size * 0.04);
  c.beginPath();
  c.moveTo(x, y + size * 0.64);
  c.lineTo(x, y + size * 0.95);
  c.stroke();
  c.restore();
}

/** A fine grain over everything, like paint on rice paper, and darker corners to draw the eye in. */
function finish(c: Ctx, w: number, h: number, rand: () => number, vignette: string): void {
  for (let i = 0; i < (w * h) / 900; i++) {
    c.fillStyle = rand() < 0.5 ? 'rgba(255,255,255,0.035)' : 'rgba(0,0,0,0.04)';
    c.fillRect(rand() * w, rand() * h, 1 + rand() * 2.5, 1 + rand() * 1.5);
  }
  const g = c.createRadialGradient(w / 2, h * 0.45, Math.min(w, h) * 0.3, w / 2, h * 0.45, Math.hypot(w, h) * 0.62);
  g.addColorStop(0, 'rgba(0,0,0,0)');
  g.addColorStop(1, vignette);
  c.fillStyle = g;
  c.fillRect(0, 0, w, h);
}

function planks(c: Ctx, w: number, top: number, bottom: number, light: string, dark: string, rand: () => number): void {
  vertical(c, w, top, bottom, [[0, light], [1, dark]]);
  c.fillStyle = 'rgba(255,220,170,0.25)';
  c.fillRect(0, top, w, 2);
  const boards = 4;
  for (let i = 1; i < boards; i++) {
    c.fillStyle = 'rgba(0,0,0,0.35)';
    c.fillRect(0, top + ((bottom - top) * i) / boards, w, 2);
  }
  // Wood grain, and the odd seam between boards.
  c.strokeStyle = 'rgba(0,0,0,0.12)';
  c.lineWidth = 1;
  for (let i = 0; i < w / 14; i++) {
    const x = rand() * w;
    const y = top + rand() * (bottom - top);
    c.beginPath();
    c.moveTo(x, y);
    c.lineTo(x + 30 + rand() * 120, y + (rand() - 0.5) * 3);
    c.stroke();
  }
  for (let i = 0; i < w / 260; i++) {
    c.fillStyle = 'rgba(0,0,0,0.3)';
    c.fillRect(rand() * w, top + Math.floor(rand() * boards) * ((bottom - top) / boards), 2, (bottom - top) / boards);
  }
}

function lanternSpots(id: SceneId, w: number, h: number): Lantern[] {
  const size = Math.min(w, h) * 0.13;
  if (id === 'garden') return [];
  if (id === 'kitchen') return [{ x: w * 0.1, y: h * 0.3, size }, { x: w * 0.9, y: h * 0.3, size }];
  return [{ x: w * 0.13, y: h * 0.2, size }, { x: w * 0.87, y: h * 0.16, size: size * 0.9 }];
}

function paintCourtyard(c: Ctx, w: number, h: number, rand: () => number): void {
  const s = Math.min(w, h);
  vertical(c, w, 0, h, [[0, '#241d47'], [0.4, '#6b3b66'], [0.66, '#d9805a'], [0.8, '#f2b87a'], [1, '#f2b87a']]);

  // A low sun behind the mountains.
  const sun = c.createRadialGradient(w * 0.72, h * 0.62, 0, w * 0.72, h * 0.62, s * 0.34);
  sun.addColorStop(0, 'rgba(255,236,170,0.95)');
  sun.addColorStop(0.28, 'rgba(255,200,120,0.75)');
  sun.addColorStop(1, 'rgba(255,170,90,0)');
  c.fillStyle = sun;
  c.fillRect(0, 0, w, h);
  c.fillStyle = '#ffe9b0';
  c.beginPath();
  c.arc(w * 0.72, h * 0.62, s * 0.085, 0, TAU);
  c.fill();

  cloud(c, w * 0.26, h * 0.2, s * 0.42, 'rgba(255,214,190,0.32)');
  cloud(c, w * 0.62, h * 0.33, s * 0.5, 'rgba(255,220,180,0.36)');
  cloud(c, w * 0.9, h * 0.12, s * 0.3, 'rgba(255,214,190,0.24)');

  ridge(c, w, h, h * 0.8, h * 0.16, '#7d5c8c', rand, { x: w * 0.3, height: h * 0.22 });
  vertical(c, w, h * 0.66, h * 0.82, [[0, 'rgba(255,220,200,0)'], [1, 'rgba(255,220,200,0.35)']]);
  ridge(c, w, h, h * 0.84, h * 0.14, '#513f72', rand);
  ridge(c, w, h, h * 0.88, h * 0.1, '#33294f', rand);

  planks(c, w, h * 0.87, h, '#5b3a22', '#24150c', rand);

  for (const [x, lean, thick] of [[0.02, 14, 0.03], [0.065, -8, 0.022], [0.975, -16, 0.03], [0.93, 10, 0.022]]) {
    bamboo(c, w * x, h, s * thick, lean, '#27492c', '#2f5a34', rand);
  }
  finish(c, w, h, rand, 'rgba(12,6,24,0.55)');
}

function paintKitchen(c: Ctx, w: number, h: number, rand: () => number): void {
  const s = Math.min(w, h);
  vertical(c, w, 0, h, [[0, '#3a2414'], [1, '#55371f']]);

  // Sliding paper screens, lit from behind.
  const left = w * 0.06;
  const right = w * 0.94;
  const top = h * 0.13;
  const bottom = h * 0.82;
  const glow = c.createRadialGradient(w / 2, h * 0.45, s * 0.05, w / 2, h * 0.45, Math.max(w, h) * 0.6);
  glow.addColorStop(0, '#c99a62');
  glow.addColorStop(0.6, '#93693f');
  glow.addColorStop(1, '#5e4127');
  c.fillStyle = glow;
  c.fillRect(left, top, right - left, bottom - top);

  // Shadows of leaves on the paper.
  c.fillStyle = 'rgba(60,35,15,0.14)';
  for (let i = 0; i < 26; i++) {
    const x = left + rand() * (right - left) * 0.3 + (i % 2 ? (right - left) * 0.7 : 0);
    const y = top + rand() * (bottom - top) * 0.5;
    c.beginPath();
    c.ellipse(x, y, s * 0.035, s * 0.011, rand() * 3, 0, TAU);
    c.fill();
  }

  // The wooden lattice.
  const panels = Math.max(3, Math.round((right - left) / (s * 0.42)));
  const panelW = (right - left) / panels;
  c.fillStyle = '#2a170c';
  for (let p = 0; p <= panels; p++) c.fillRect(left + p * panelW - s * 0.009, top, s * 0.018, bottom - top);
  c.fillStyle = 'rgba(42,23,12,0.85)';
  for (let p = 0; p < panels; p++) {
    for (let k = 1; k < 3; k++) c.fillRect(left + p * panelW + (panelW * k) / 3 - 1.5, top, 3, bottom - top);
  }
  for (let k = 1; k < 5; k++) c.fillRect(left, top + ((bottom - top) * k) / 5 - 1.5, right - left, 3);

  // The beam overhead, and a short curtain hanging from it.
  vertical(c, w, 0, top, [[0, '#1c0f08'], [1, '#33200f']]);
  c.fillStyle = 'rgba(255,200,140,0.18)';
  c.fillRect(0, top - 2, w, 2);
  const strips = 5;
  const stripW = (w * 0.34) / strips;
  for (let i = 0; i < strips; i++) {
    const x = w * 0.33 + i * stripW;
    c.fillStyle = i % 2 ? '#27335a' : '#2d3b66';
    c.fillRect(x + 2, top, stripW - 4, h * 0.11);
    c.fillStyle = 'rgba(245,240,225,0.85)';
    c.beginPath();
    c.arc(x + stripW / 2, top + h * 0.055, stripW * 0.2, 0, TAU);
    c.fill();
  }

  // The counter along the bottom.
  planks(c, w, h * 0.85, h, '#6a4425', '#2a180c', rand);
  c.fillStyle = 'rgba(0,0,0,0.3)';
  c.fillRect(0, bottom, w, h * 0.85 - bottom);

  finish(c, w, h, rand, 'rgba(15,6,2,0.6)');
}

function paintGarden(c: Ctx, w: number, h: number, rand: () => number): void {
  const s = Math.min(w, h);
  vertical(c, w, 0, h, [[0, '#7fa9bd'], [0.5, '#bcd3cf'], [0.78, '#e6dcc2'], [1, '#e6dcc2']]);

  const sun = c.createRadialGradient(w * 0.24, h * 0.3, 0, w * 0.24, h * 0.3, s * 0.3);
  sun.addColorStop(0, 'rgba(255,250,225,0.9)');
  sun.addColorStop(1, 'rgba(255,250,225,0)');
  c.fillStyle = sun;
  c.fillRect(0, 0, w, h);

  cloud(c, w * 0.66, h * 0.17, s * 0.46, 'rgba(255,255,255,0.4)');
  cloud(c, w * 0.2, h * 0.42, s * 0.34, 'rgba(255,255,255,0.3)');

  ridge(c, w, h, h * 0.76, h * 0.2, '#8fb0ad', rand, { x: w * 0.68, height: h * 0.2 });
  vertical(c, w, h * 0.6, h * 0.78, [[0, 'rgba(240,245,235,0)'], [1, 'rgba(240,245,235,0.55)']]);
  ridge(c, w, h, h * 0.8, h * 0.13, '#6d978a', rand);
  ridge(c, w, h, h * 0.83, h * 0.08, '#4f7c68', rand);

  // Raked sand, with rings drawn around two stones.
  vertical(c, w, h * 0.82, h, [[0, '#d9cfae'], [1, '#b9ad88']]);
  c.strokeStyle = 'rgba(120,105,70,0.4)';
  c.lineWidth = Math.max(1, s * 0.003);
  for (let i = 0; i < 9; i++) {
    const y = h * 0.84 + i * h * 0.02;
    c.beginPath();
    c.moveTo(0, y);
    for (let x = 0; x <= w; x += 20) c.lineTo(x, y + Math.sin(x / (s * 0.25) + i * 0.4) * s * 0.004);
    c.stroke();
  }
  for (const [x, y, r] of [[0.2, 0.92, 0.05], [0.8, 0.9, 0.04]]) {
    for (let k = 3; k >= 1; k--) {
      c.beginPath();
      c.ellipse(w * x, h * y, s * r * (1 + k * 0.45), s * r * 0.45 * (1 + k * 0.45), 0, 0, TAU);
      c.fillStyle = '#cfc4a0';
      c.fill();
      c.stroke();
    }
    c.fillStyle = '#565b57';
    c.beginPath();
    c.ellipse(w * x, h * y - s * r * 0.3, s * r, s * r * 0.7, 0, 0, TAU);
    c.fill();
    c.fillStyle = 'rgba(110,150,80,0.8)';
    c.beginPath();
    c.ellipse(w * x - s * r * 0.2, h * y - s * r * 0.75, s * r * 0.6, s * r * 0.22, -0.2, 0, TAU);
    c.fill();
  }

  for (const [x, lean, thick] of [[0.025, 12, 0.03], [0.07, -6, 0.02], [0.97, -14, 0.03], [0.925, 8, 0.02]]) {
    bamboo(c, w * x, h, s * thick, lean, '#3f7a45', '#4f9150', rand);
  }
  // A light wash to settle the brightness, so pale vegetables still stand out.
  c.fillStyle = 'rgba(30,55,60,0.2)';
  c.fillRect(0, 0, w, h);
  finish(c, w, h, rand, 'rgba(20,40,40,0.45)');
}

interface Drifter {
  x: number;
  y: number;
  speed: number;
  sway: number;
  phase: number;
  size: number;
  spin: number;
}

export class Scenery {
  private cached: { id: SceneId; w: number; h: number; canvas: HTMLCanvasElement } | null = null;
  private drifters: Drifter[] = [];
  private time = 0;

  constructor() {
    const rand = seeded(42);
    for (let i = 0; i < 34; i++) {
      this.drifters.push({
        x: rand(),
        y: rand(),
        speed: 0.03 + rand() * 0.05,
        sway: 0.01 + rand() * 0.03,
        phase: rand() * TAU,
        size: 0.006 + rand() * 0.008,
        spin: 0.5 + rand() * 2,
      });
    }
  }

  update(dt: number): void {
    this.time += dt;
    for (const d of this.drifters) {
      d.y += d.speed * dt;
      d.x += (0.015 + Math.sin(this.time * 0.8 + d.phase) * d.sway) * dt;
      if (d.y > 1.05) {
        d.y = -0.05;
        d.x = (d.x * 7.13 + 0.31) % 1;
      }
      if (d.x > 1.05) d.x = -0.05;
    }
  }

  draw(ctx: Ctx, id: SceneId, w: number, h: number): void {
    const cw = Math.max(1, Math.round(w));
    const ch = Math.max(1, Math.round(h));
    if (!this.cached || this.cached.id !== id || this.cached.w !== cw || this.cached.h !== ch) {
      const canvas = this.cached?.canvas ?? document.createElement('canvas');
      canvas.width = cw;
      canvas.height = ch;
      const c = canvas.getContext('2d')!;
      const rand = seeded(7);
      if (id === 'courtyard') paintCourtyard(c, cw, ch, rand);
      else if (id === 'kitchen') paintKitchen(c, cw, ch, rand);
      else paintGarden(c, cw, ch, rand);
      for (const lantern of lanternSpots(id, cw, ch)) paperLantern(c, lantern);
      this.cached = { id, w: cw, h: ch, canvas };
    }
    ctx.drawImage(this.cached.canvas, 0, 0, w, h);

    // Lantern light, flickering a little like a flame.
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    lanternSpots(id, w, h).forEach((lantern, i) => {
      const flicker = 0.85 + Math.sin(this.time * 7 + i * 2) * 0.05 + Math.sin(this.time * 13.3 + i) * 0.04;
      const r = lantern.size * 3.2;
      const g = ctx.createRadialGradient(lantern.x, lantern.y, 0, lantern.x, lantern.y, r);
      g.addColorStop(0, `rgba(255,170,80,${0.32 * flicker})`);
      g.addColorStop(1, 'rgba(255,150,60,0)');
      ctx.fillStyle = g;
      ctx.fillRect(lantern.x - r, lantern.y - r, r * 2, r * 2);
    });
    ctx.restore();
  }

  /** Cherry petals in the courtyard and kitchen; falling leaves in the garden. Drawn over the scene, under the action. */
  drawDrifters(ctx: Ctx, id: SceneId, w: number, h: number): void {
    const s = Math.min(w, h);
    ctx.save();
    const count = id === 'kitchen' ? 10 : this.drifters.length;
    for (let i = 0; i < count; i++) {
      const d = this.drifters[i];
      const size = d.size * s;
      ctx.save();
      ctx.translate(d.x * w, d.y * h);
      ctx.rotate(this.time * d.spin + d.phase);
      // Turning over as it falls: the petal narrows and widens.
      ctx.scale(1, 0.35 + Math.abs(Math.sin(this.time * d.spin * 0.7 + d.phase)) * 0.65);
      if (id === 'garden') ctx.fillStyle = i % 3 === 0 ? 'rgba(214,170,70,0.75)' : 'rgba(110,160,80,0.75)';
      else ctx.fillStyle = i % 4 === 0 ? 'rgba(255,240,240,0.8)' : 'rgba(255,190,205,0.8)';
      ctx.beginPath();
      ctx.moveTo(-size, 0);
      ctx.quadraticCurveTo(0, -size * 0.9, size, 0);
      ctx.quadraticCurveTo(0, size * 0.9, -size, 0);
      ctx.fill();
      ctx.restore();
    }
    ctx.restore();
  }
}
