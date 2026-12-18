// Paints every item twice, once whole and once cut open, onto small off-screen
// canvases when the game loads. During play a vegetable is then a single image
// draw, and a cut half is that image with part of it masked off.
//
// Everything is drawn in "radius units": (0, 0) is the item's centre and 1 is
// its hit radius. The stalk end is up (negative y).

import { ALL_ITEMS, type ItemId } from '../catalogue.ts';

type Ctx = CanvasRenderingContext2D;
type Shades = readonly [light: string, mid: string, dark: string];

const TAU = Math.PI * 2;
/** Half the sprite's width, in radius units. Leaves room for leaves, stalks and handles. */
export const SPRITE_REACH = 1.45;
const SPRITE_PIXELS = 288;
const INK = 'rgba(58, 30, 18, 0.72)';

export interface Sprite {
  whole: HTMLCanvasElement;
  inside: HTMLCanvasElement;
}

/** A repeatable random source, so the art looks the same every time. */
function seeded(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function path(build: (p: Path2D) => void): Path2D {
  const p = new Path2D();
  build(p);
  return p;
}

const ellipse = (x: number, y: number, rx: number, ry: number, rot = 0) => path((p) => p.ellipse(x, y, rx, ry, rot, 0, TAU));

/** Builds a shape from its right-hand outline and mirrors it for the left. `points` are cubic curves from top to bottom. */
function mirrored(topY: number, curves: number[][], bottomY: number): Path2D {
  return path((p) => {
    p.moveTo(0, topY);
    for (const [a, b, c, d, e, f] of curves) p.bezierCurveTo(a, b, c, d, e, f);
    p.lineTo(0, bottomY);
    const back = [...curves].reverse();
    let [, , , , endX, endY] = back[0];
    p.lineTo(-endX, endY);
    for (let i = 0; i < back.length; i++) {
      const [a, b, c, d] = back[i];
      const start = i + 1 < back.length ? back[i + 1].slice(4) : [0, topY];
      p.bezierCurveTo(-c, d, -a, b, -start[0], start[1]);
      [endX, endY] = start;
    }
    p.closePath();
  });
}

/** Fills a shape with a lit, rounded look and loose brush marks. */
function paint(c: Ctx, shape: Path2D, [light, mid, dark]: Shades, rand: () => number, streaks = 12): void {
  c.save();
  c.clip(shape);
  const g = c.createRadialGradient(-0.35, -0.45, 0.05, 0, 0, 1.5);
  g.addColorStop(0, light);
  g.addColorStop(0.45, mid);
  g.addColorStop(1, dark);
  c.fillStyle = g;
  c.fillRect(-2, -2, 4, 4);

  // Brush marks: soft light and dark strokes that follow the form.
  c.lineCap = 'round';
  for (let i = 0; i < streaks; i++) {
    const y = -1.2 + rand() * 2.4;
    c.strokeStyle = rand() < 0.5 ? 'rgba(255,255,255,0.07)' : 'rgba(40,10,0,0.06)';
    c.lineWidth = 0.05 + rand() * 0.12;
    c.beginPath();
    c.moveTo(-1.2, y);
    c.quadraticCurveTo(rand() - 0.5, y + (rand() - 0.5) * 0.5, 1.2, y + (rand() - 0.5) * 0.3);
    c.stroke();
  }
  c.restore();
}

function outline(c: Ctx, shape: Path2D, width = 0.05, color = INK): void {
  c.save();
  c.strokeStyle = color;
  c.lineWidth = width;
  c.lineJoin = 'round';
  c.stroke(shape);
  c.restore();
}

/** A band of colour just inside a shape's edge: the skin, seen on a cut face. */
function rim(c: Ctx, shape: Path2D, color: string, width = 0.09): void {
  c.save();
  c.clip(shape);
  c.strokeStyle = color;
  c.lineWidth = width * 2;
  c.stroke(shape);
  c.restore();
}

function flat(c: Ctx, shape: Path2D, inner: string, outer: string): void {
  c.save();
  c.clip(shape);
  const g = c.createRadialGradient(0, 0, 0.1, 0, 0, 1.3);
  g.addColorStop(0, inner);
  g.addColorStop(1, outer);
  c.fillStyle = g;
  c.fillRect(-2, -2, 4, 4);
  c.restore();
}

function gloss(c: Ctx, x: number, y: number, rx: number, ry: number, rot: number, alpha = 0.45): void {
  c.save();
  c.fillStyle = `rgba(255,255,255,${alpha})`;
  c.beginPath();
  c.ellipse(x, y, rx, ry, rot, 0, TAU);
  c.fill();
  c.restore();
}

function leaf(c: Ctx, x: number, y: number, length: number, width: number, angle: number, color: string, vein = 'rgba(20,60,10,0.45)'): void {
  c.save();
  c.translate(x, y);
  c.rotate(angle);
  c.fillStyle = color;
  c.beginPath();
  c.moveTo(0, 0);
  c.quadraticCurveTo(length * 0.5, -width, length, 0);
  c.quadraticCurveTo(length * 0.5, width, 0, 0);
  c.fill();
  c.strokeStyle = INK;
  c.lineWidth = 0.025;
  c.stroke();
  c.strokeStyle = vein;
  c.beginPath();
  c.moveTo(0, 0);
  c.lineTo(length * 0.9, 0);
  c.stroke();
  c.restore();
}

function line(c: Ctx, color: string, width: number, draw: () => void): void {
  c.save();
  c.strokeStyle = color;
  c.lineWidth = width;
  c.lineCap = 'round';
  c.beginPath();
  draw();
  c.stroke();
  c.restore();
}

function dot(c: Ctx, x: number, y: number, rx: number, ry: number, rot: number, fill: string, stroke?: string): void {
  c.save();
  c.fillStyle = fill;
  c.beginPath();
  c.ellipse(x, y, rx, ry, rot, 0, TAU);
  c.fill();
  if (stroke) {
    c.strokeStyle = stroke;
    c.lineWidth = 0.015;
    c.stroke();
  }
  c.restore();
}

/** Strokes smaller copies of a shape inside itself: onion rings, cabbage layers. */
function rings(c: Ctx, shape: Path2D, scales: number[], color: string, width: number, centreY = 0): void {
  c.save();
  c.clip(shape);
  c.strokeStyle = color;
  for (const s of scales) {
    c.save();
    c.translate(0, centreY * (1 - s));
    c.scale(s, s);
    c.lineWidth = width / s;
    c.stroke(shape);
    c.restore();
  }
  c.restore();
}

// ---- Shapes ----

const SHAPES = {
  carrot: mirrored(-1.02, [[0.3, -1.04, 0.36, -0.95, 0.34, -0.78], [0.3, -0.1, 0.16, 0.8, 0, 1.2]], 1.2),
  tomato: ellipse(0, 0.05, 0.98, 0.9),
  cucumber: path((p) => p.roundRect(-0.36, -1.2, 0.72, 2.4, 0.36)),
  onion: mirrored(-1.08, [[0.12, -0.7, 0.95, -0.55, 0.95, 0.12], [0.95, 0.7, 0.4, 0.95, 0, 0.95]], 0.95),
  pepper: mirrored(-0.72, [[0.5, -0.98, 1.02, -0.5, 0.92, 0.1], [0.86, 0.62, 0.62, 1.02, 0.4, 0.98], [0.26, 0.96, 0.2, 0.84, 0, 0.88]], 0.88),
  eggplant: mirrored(-0.95, [[0.26, -0.95, 0.3, -0.6, 0.42, -0.35], [0.75, 0.05, 0.75, 0.55, 0.62, 0.85], [0.45, 1.2, 0.2, 1.2, 0, 1.2]], 1.2),
  potato: path((p) => {
    p.moveTo(-0.95, 0);
    p.bezierCurveTo(-0.95, -0.6, -0.3, -0.82, 0.2, -0.72);
    p.bezierCurveTo(0.75, -0.62, 1.0, -0.2, 0.95, 0.2);
    p.bezierCurveTo(0.9, 0.65, 0.3, 0.8, -0.2, 0.74);
    p.bezierCurveTo(-0.7, 0.68, -0.95, 0.4, -0.95, 0);
    p.closePath();
  }),
  cabbage: ellipse(0, 0, 0.98, 0.94),
  radish: mirrored(-0.8, [[0.9, -0.8, 0.9, 0.45, 0.14, 0.62], [0.07, 0.8, 0.03, 1.0, 0, 1.22]], 1.22),
  pumpkin: ellipse(0, 0.06, 1.0, 0.82),
  corn: mirrored(-1.15, [[0.42, -0.85, 0.56, 0.1, 0.44, 0.8], [0.4, 1.0, 0.15, 1.05, 0, 1.05]], 1.05),
  garlic: mirrored(-1.05, [[0.1, -0.75, 0.14, -0.6, 0.3, -0.5], [0.95, -0.3, 1.0, 0.5, 0.5, 0.85], [0.3, 0.98, 0.1, 0.98, 0, 0.98]], 0.98),
  daikon: mirrored(-1.03, [[0.36, -1.05, 0.42, -0.98, 0.4, -0.85], [0.42, -0.1, 0.25, 0.8, 0, 1.28]], 1.28),
  ghost: mirrored(-0.82, [[0.3, -0.9, 0.52, -0.6, 0.46, -0.25], [0.5, 0.2, 0.3, 0.5, 0.26, 0.75], [0.2, 1.0, 0.08, 1.15, 0, 1.25]], 1.25),
};

const FLORETS: [number, number, number][] = [
  [-0.52, -0.3, 0.42],
  [0, -0.6, 0.48],
  [0.52, -0.3, 0.42],
  [-0.24, -0.12, 0.4],
  [0.27, -0.1, 0.42],
];
const BROCCOLI_CROWN = path((p) => {
  for (const [x, y, r] of FLORETS) {
    p.moveTo(x + r, y);
    p.arc(x, y, r, 0, TAU);
  }
});
const BROCCOLI_STALK = path((p) => {
  p.moveTo(-0.3, -0.05);
  p.quadraticCurveTo(-0.16, 0.5, -0.2, 1.08);
  p.lineTo(0.2, 1.08);
  p.quadraticCurveTo(0.16, 0.5, 0.3, -0.05);
  p.closePath();
});

// ---- Leafy tops shared by several vegetables ----

function fronds(c: Ctx, y: number, color = '#5c9e31'): void {
  for (const [angle, length] of [[-2.2, 0.42], [-1.85, 0.5], [-1.57, 0.55], [-1.3, 0.5], [-0.95, 0.42]]) {
    leaf(c, 0, y, length, 0.09, angle, color);
  }
}

function stalk(c: Ctx, x: number, y: number, height: number, color = '#5a8a2e'): void {
  c.save();
  c.fillStyle = color;
  c.beginPath();
  c.moveTo(x - 0.09, y);
  c.quadraticCurveTo(x - 0.05, y - height * 0.6, x + 0.06, y - height);
  c.lineTo(x + 0.18, y - height * 0.92);
  c.quadraticCurveTo(x + 0.1, y - height * 0.5, x + 0.1, y);
  c.closePath();
  c.fill();
  c.strokeStyle = INK;
  c.lineWidth = 0.035;
  c.stroke();
  c.restore();
}

// ---- Vegetables: [whole, inside] ----

type Painter = (c: Ctx, rand: () => number) => void;

function carrot(): [Painter, Painter] {
  const s = SHAPES.carrot;
  return [
    (c, rand) => {
      fronds(c, -0.92);
      paint(c, s, ['#ffb85a', '#f28c28', '#c25c14'], rand);
      for (let i = 0; i < 9; i++) {
        const y = -0.8 + i * 0.2 + rand() * 0.06;
        const w = 0.3 * (1 - (y + 1) / 2.4);
        line(c, 'rgba(120,50,0,0.35)', 0.022, () => {
          c.moveTo(-w * (0.3 + rand() * 0.7), y);
          c.quadraticCurveTo(0, y + 0.04, w * (0.2 + rand() * 0.8), y);
        });
      }
      gloss(c, -0.14, -0.4, 0.05, 0.3, 0.05, 0.3);
      outline(c, s);
    },
    (c) => {
      fronds(c, -0.92);
      flat(c, s, '#ffc46e', '#f79a35');
      // The paler core that runs the length of a carrot.
      c.save();
      c.clip(s);
      c.scale(0.38, 1);
      c.fillStyle = '#ffd98c';
      c.fill(s);
      c.restore();
      rim(c, s, '#e37418', 0.05);
      outline(c, s, 0.035);
    },
  ];
}

function tomato(): [Painter, Painter] {
  const s = SHAPES.tomato;
  const calyx = (c: Ctx) => {
    for (let i = 0; i < 5; i++) leaf(c, 0, -0.78, 0.42, 0.1, -Math.PI / 2 + (i - 2) * 0.62 + Math.PI, '#4f9a2c');
    stalk(c, -0.02, -0.76, 0.26);
  };
  return [
    (c, rand) => {
      paint(c, s, ['#ff8a66', '#e0301e', '#9c140d'], rand, 8);
      gloss(c, -0.4, -0.35, 0.2, 0.11, -0.6, 0.5);
      outline(c, s);
      c.save();
      c.translate(0, -0.02);
      for (let i = 0; i < 5; i++) leaf(c, 0, -0.78, 0.4, 0.1, Math.PI / 2 + (i - 2) * 0.62, '#4f9a2c');
      c.restore();
      stalk(c, -0.02, -0.76, 0.26);
    },
    (c, rand) => {
      flat(c, s, '#ff8b72', '#ef4a34');
      // Seed chambers around a pale core.
      for (let i = 0; i < 4; i++) {
        const a = (i / 4) * TAU + 0.4;
        const x = Math.cos(a) * 0.46;
        const y = 0.05 + Math.sin(a) * 0.42;
        dot(c, x, y, 0.3, 0.2, a + Math.PI / 2, '#d8301c', 'rgba(120,10,0,0.3)');
        dot(c, x, y, 0.22, 0.13, a + Math.PI / 2, '#f0683e');
        for (let k = 0; k < 5; k++) {
          const t = (k - 2) * 0.09;
          dot(c, x - Math.sin(a) * t + (rand() - 0.5) * 0.05, y + Math.cos(a) * t + (rand() - 0.5) * 0.05, 0.045, 0.028, a, '#f8e1a0', 'rgba(140,90,20,0.6)');
        }
      }
      dot(c, 0, 0.05, 0.13, 0.12, 0, '#ffd7c4');
      rim(c, s, '#c4190f', 0.06);
      outline(c, s, 0.035);
      calyx(c);
    },
  ];
}

function cucumber(shades: Shades, flesh: [string, string], skin: string, frost: boolean): [Painter, Painter] {
  const s = SHAPES.cucumber;
  return [
    (c, rand) => {
      paint(c, s, shades, rand);
      c.save();
      c.clip(s);
      for (const x of [-0.2, -0.05, 0.12, 0.24]) {
        line(c, 'rgba(255,255,255,0.16)', 0.03, () => {
          c.moveTo(x, -1.15);
          c.lineTo(x + 0.02, 1.15);
        });
      }
      for (let i = 0; i < 26; i++) dot(c, (rand() - 0.5) * 0.6, (rand() - 0.5) * 2.2, 0.022, 0.022, 0, 'rgba(255,255,255,0.3)');
      if (frost) for (let i = 0; i < 60; i++) dot(c, (rand() - 0.5) * 0.7, (rand() - 0.5) * 2.4, 0.03, 0.03, 0, 'rgba(255,255,255,0.75)');
      c.restore();
      gloss(c, -0.16, -0.5, 0.05, 0.4, 0, 0.3);
      outline(c, s);
      if (frost) {
        // Ice crystals.
        for (const [x, y, r] of [[-0.5, -0.7, 0.16], [0.52, 0.2, 0.2], [-0.46, 0.8, 0.13]]) {
          line(c, 'rgba(235,250,255,0.95)', 0.03, () => {
            for (let k = 0; k < 3; k++) {
              const a = (k / 3) * Math.PI;
              c.moveTo(x - Math.cos(a) * r, y - Math.sin(a) * r);
              c.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r);
            }
          });
        }
      }
    },
    (c, rand) => {
      flat(c, s, flesh[0], flesh[1]);
      // The watery seed band down the middle.
      c.save();
      c.clip(s);
      c.fillStyle = 'rgba(170,215,130,0.55)';
      c.beginPath();
      c.roundRect(-0.15, -1.0, 0.3, 2.0, 0.15);
      c.fill();
      c.restore();
      for (let i = 0; i < 11; i++) {
        const y = -0.88 + i * 0.176;
        for (const x of [-0.075, 0.075]) dot(c, x + (rand() - 0.5) * 0.02, y, 0.035, 0.06, x * 2, '#f6f8de', 'rgba(110,150,70,0.7)');
      }
      rim(c, s, skin, 0.045);
      outline(c, s, 0.035);
    },
  ];
}

function onion(): [Painter, Painter] {
  const s = SHAPES.onion;
  const roots = (c: Ctx) =>
    line(c, 'rgba(120,90,50,0.8)', 0.02, () => {
      for (let i = -3; i <= 3; i++) {
        c.moveTo(i * 0.03, 0.93);
        c.lineTo(i * 0.07, 1.1 + Math.abs(i % 2) * 0.05);
      }
    });
  return [
    (c, rand) => {
      roots(c);
      paint(c, s, ['#f7cf86', '#d9953f', '#96551b'], rand);
      c.save();
      c.clip(s);
      for (const k of [-0.75, -0.4, 0, 0.4, 0.75]) {
        line(c, 'rgba(110,55,10,0.35)', 0.022, () => {
          c.moveTo(0, -1.05);
          c.bezierCurveTo(k * 1.3, -0.5, k * 1.3, 0.5, k * 0.2, 0.95);
        });
      }
      c.restore();
      gloss(c, -0.38, -0.2, 0.1, 0.26, 0.4, 0.35);
      outline(c, s);
    },
    (c) => {
      roots(c);
      flat(c, s, '#fffdf2', '#f4eeda');
      rings(c, s, [0.86, 0.72, 0.58, 0.44, 0.3], 'rgba(170,160,110,0.75)', 0.022, 0.25);
      rings(c, s, [0.79, 0.51], 'rgba(190,150,190,0.35)', 0.05, 0.25);
      dot(c, 0, 0.22, 0.08, 0.12, 0, '#dfeab2', 'rgba(130,150,70,0.6)');
      rim(c, s, '#d2913c', 0.045);
      outline(c, s, 0.035);
    },
  ];
}

function pepper(): [Painter, Painter] {
  const s = SHAPES.pepper;
  const stem = (c: Ctx) => stalk(c, -0.03, -0.7, 0.4, '#4d8a2a');
  return [
    (c, rand) => {
      paint(c, s, ['#ff7a55', '#d7261e', '#86100c'], rand, 6);
      c.save();
      c.clip(s);
      for (const k of [-0.34, 0.34]) {
        line(c, 'rgba(90,0,0,0.3)', 0.04, () => {
          c.moveTo(k * 0.5, -0.8);
          c.bezierCurveTo(k * 1.2, -0.3, k * 1.1, 0.5, k * 0.7, 0.95);
        });
      }
      c.restore();
      gloss(c, -0.5, -0.2, 0.1, 0.34, 0.2, 0.5);
      gloss(c, 0.12, -0.3, 0.06, 0.22, 0.05, 0.3);
      outline(c, s);
      stem(c);
    },
    (c, rand) => {
      flat(c, s, '#f4553c', '#e23a26');
      // Hollow inside, with pale ribs and a cluster of seeds under the stalk.
      c.save();
      c.clip(s);
      c.translate(0, 0.05);
      c.scale(0.76, 0.78);
      c.fillStyle = '#a81a12';
      c.fill(s);
      c.restore();
      for (const k of [-0.3, 0.3]) {
        line(c, 'rgba(255,225,200,0.75)', 0.05, () => {
          c.moveTo(k * 0.3, -0.45);
          c.bezierCurveTo(k * 1.4, -0.1, k * 1.2, 0.4, k * 0.9, 0.7);
        });
      }
      dot(c, 0, -0.28, 0.24, 0.3, 0, '#f8efcf', 'rgba(150,110,60,0.5)');
      for (let i = 0; i < 16; i++) {
        dot(c, (rand() - 0.5) * 0.36, -0.28 + (rand() - 0.5) * 0.46, 0.04, 0.03, rand() * 3, '#f1dd9a', 'rgba(150,110,40,0.7)');
      }
      rim(c, s, '#b81810', 0.035);
      outline(c, s, 0.035);
      stem(c);
    },
  ];
}

function eggplant(): [Painter, Painter] {
  const s = SHAPES.eggplant;
  const cap = (c: Ctx) => {
    c.save();
    c.fillStyle = '#5a8f38';
    c.beginPath();
    c.moveTo(-0.32, -0.62);
    c.quadraticCurveTo(-0.3, -1.0, 0, -1.02);
    c.quadraticCurveTo(0.3, -1.0, 0.32, -0.62);
    c.lineTo(0.2, -0.36);
    c.lineTo(0.08, -0.66);
    c.lineTo(-0.04, -0.34);
    c.lineTo(-0.18, -0.66);
    c.closePath();
    c.fill();
    c.strokeStyle = INK;
    c.lineWidth = 0.035;
    c.stroke();
    c.restore();
    stalk(c, -0.02, -0.98, 0.3, '#4a7a2c');
  };
  return [
    (c, rand) => {
      paint(c, s, ['#9566b5', '#4b2a63', '#1e0e29'], rand, 6);
      gloss(c, -0.3, 0.25, 0.07, 0.5, 0.12, 0.42);
      outline(c, s);
      cap(c);
    },
    (c, rand) => {
      flat(c, s, '#f8f2d8', '#e9e2b8');
      for (const side of [-1, 1]) {
        for (let i = 0; i < 12; i++) {
          const t = i / 11;
          dot(c, side * (0.14 + Math.sin(t * Math.PI) * 0.2) + (rand() - 0.5) * 0.04, -0.1 + t * 1.0, 0.028, 0.02, rand() * 3, '#c9b27a');
        }
      }
      rim(c, s, '#4b2a63', 0.045);
      outline(c, s, 0.035);
      cap(c);
    },
  ];
}

function potato(): [Painter, Painter] {
  const s = SHAPES.potato;
  return [
    (c, rand) => {
      paint(c, s, ['#ecd09a', '#c79a5e', '#86612f'], rand);
      c.save();
      c.clip(s);
      for (let i = 0; i < 50; i++) dot(c, (rand() - 0.5) * 2, (rand() - 0.5) * 1.6, 0.012, 0.012, 0, 'rgba(90,55,20,0.4)');
      for (const [x, y] of [[-0.45, -0.2], [0.3, -0.35], [0.5, 0.25], [-0.1, 0.35]]) {
        line(c, 'rgba(80,45,15,0.6)', 0.03, () => c.arc(x, y, 0.07, 0.3, 2.6));
      }
      c.restore();
      outline(c, s);
    },
    (c) => {
      flat(c, s, '#fbf1c0', '#f0dd94');
      rings(c, s, [0.82], 'rgba(200,170,90,0.35)', 0.03);
      rim(c, s, '#b98a4c', 0.03);
      outline(c, s, 0.035);
    },
  ];
}

function broccoli(): [Painter, Painter] {
  return [
    (c, rand) => {
      paint(c, BROCCOLI_STALK, ['#d8ecaa', '#a9cf7a', '#779f4c'], rand, 5);
      outline(c, BROCCOLI_STALK);
      paint(c, BROCCOLI_CROWN, ['#78c456', '#3f8f3a', '#1c5220'], rand, 0);
      c.save();
      c.clip(BROCCOLI_CROWN);
      // The knobbly surface of the florets.
      for (let i = 0; i < 170; i++) {
        const [x, y, r] = FLORETS[i % FLORETS.length];
        const a = rand() * TAU;
        const d = Math.sqrt(rand()) * r;
        dot(c, x + Math.cos(a) * d, y + Math.sin(a) * d, 0.05, 0.05, 0, rand() < 0.5 ? 'rgba(160,225,120,0.4)' : 'rgba(10,50,15,0.3)');
      }
      c.restore();
      for (const [x, y, r] of FLORETS) outline(c, ellipse(x, y, r, r), 0.035);
    },
    (c, rand) => {
      flat(c, BROCCOLI_STALK, '#eef6cc', '#d3e6a4');
      flat(c, BROCCOLI_CROWN, '#a5dc7c', '#7cc05c');
      // Branches running up from the stalk into each floret.
      c.save();
      c.clip(path((p) => {
        p.addPath(BROCCOLI_CROWN);
        p.addPath(BROCCOLI_STALK);
      }));
      for (const [x, y] of FLORETS) {
        line(c, '#dcebb4', 0.13, () => {
          c.moveTo(0, 0.9);
          c.quadraticCurveTo(0, 0.1, x * 0.8, y * 0.8);
        });
        line(c, 'rgba(110,150,70,0.6)', 0.02, () => {
          c.moveTo(0, 0.9);
          c.quadraticCurveTo(0, 0.1, x * 0.8, y * 0.8);
        });
      }
      c.restore();
      rim(c, BROCCOLI_CROWN, '#2f7a30', 0.09);
      c.save();
      c.clip(BROCCOLI_CROWN);
      for (let i = 0; i < 60; i++) {
        const [x, y, r] = FLORETS[i % FLORETS.length];
        const a = rand() * TAU;
        dot(c, x + Math.cos(a) * r * 0.93, y + Math.sin(a) * r * 0.93, 0.05, 0.05, 0, 'rgba(20,70,25,0.5)');
      }
      c.restore();
      outline(c, BROCCOLI_STALK, 0.035);
      for (const [x, y, r] of FLORETS.slice(0, 3)) line(c, INK, 0.035, () => c.arc(x, y, r, Math.PI * 1.05, Math.PI * 1.95));
    },
  ];
}

function cabbage(): [Painter, Painter] {
  const s = SHAPES.cabbage;
  return [
    (c, rand) => {
      paint(c, s, ['#e0f3bd', '#a8d47a', '#699a45'], rand);
      c.save();
      c.clip(s);
      // Overlapping outer leaves and their veins.
      for (const [x, r] of [[-0.75, 1.15], [0.8, 1.2], [0.05, 1.5]]) {
        line(c, 'rgba(60,110,40,0.5)', 0.035, () => c.arc(x, -0.9, r, 0.25, Math.PI - 0.25));
      }
      for (const k of [-0.7, -0.35, 0, 0.35, 0.7]) {
        line(c, 'rgba(245,255,225,0.6)', 0.03, () => {
          c.moveTo(0, 0.92);
          c.quadraticCurveTo(k * 0.5, 0.2, k * 1.1, -0.7);
        });
      }
      c.restore();
      gloss(c, -0.4, -0.4, 0.2, 0.12, -0.6, 0.25);
      outline(c, s);
    },
    (c, rand) => {
      flat(c, s, '#fbfbe2', '#eaf3c4');
      // Tightly packed leaves: wavy layers, closer together towards the outside.
      c.save();
      c.clip(s);
      c.strokeStyle = 'rgba(120,170,80,0.8)';
      c.lineWidth = 0.022;
      for (let k = 1; k <= 11; k++) {
        const scale = 0.18 + (k / 11) ** 0.75 * 0.78;
        const waves = 5 + k;
        const phase = rand() * TAU;
        c.beginPath();
        for (let i = 0; i <= 90; i++) {
          const a = (i / 90) * TAU;
          const wobble = 1 + Math.sin(a * waves + phase) * 0.035;
          const x = Math.cos(a) * 0.98 * scale * wobble;
          const y = 0.12 * (1 - scale) + Math.sin(a) * 0.94 * scale * wobble;
          if (i === 0) c.moveTo(x, y);
          else c.lineTo(x, y);
        }
        c.stroke();
      }
      // The solid white core.
      c.fillStyle = '#fdfdf0';
      c.beginPath();
      c.moveTo(-0.2, 0.96);
      c.quadraticCurveTo(-0.1, 0.4, 0, 0.12);
      c.quadraticCurveTo(0.1, 0.4, 0.2, 0.96);
      c.closePath();
      c.fill();
      c.strokeStyle = 'rgba(150,180,100,0.8)';
      c.stroke();
      c.restore();
      rim(c, s, '#8fc25e', 0.04);
      outline(c, s, 0.035);
    },
  ];
}

function radish(): [Painter, Painter] {
  const s = SHAPES.radish;
  const top = (c: Ctx) => {
    leaf(c, 0, -0.76, 0.6, 0.16, -2.0, '#5c9e31');
    leaf(c, 0, -0.76, 0.66, 0.17, -1.5, '#69ad38');
    leaf(c, 0, -0.76, 0.58, 0.15, -1.0, '#5c9e31');
  };
  return [
    (c, rand) => {
      top(c);
      paint(c, s, ['#ff9fb0', '#e23a5e', '#9c1b3c'], rand, 6);
      // The root fades to white at its tip.
      c.save();
      c.clip(s);
      const g = c.createLinearGradient(0, 0.3, 0, 0.8);
      g.addColorStop(0, 'rgba(255,255,255,0)');
      g.addColorStop(1, 'rgba(255,250,245,0.95)');
      c.fillStyle = g;
      c.fillRect(-1, 0.3, 2, 1);
      c.restore();
      gloss(c, -0.32, -0.3, 0.14, 0.09, -0.6, 0.5);
      outline(c, s);
    },
    (c) => {
      top(c);
      flat(c, s, '#ffffff', '#fbeef0');
      c.save();
      c.clip(s);
      for (let i = 0; i < 14; i++) {
        const a = (i / 14) * TAU;
        line(c, 'rgba(230,180,190,0.35)', 0.015, () => {
          c.moveTo(Math.cos(a) * 0.12, -0.1 + Math.sin(a) * 0.12);
          c.lineTo(Math.cos(a) * 0.7, -0.1 + Math.sin(a) * 0.7);
        });
      }
      c.restore();
      rim(c, s, '#e23a5e', 0.05);
      outline(c, s, 0.035);
    },
  ];
}

function pumpkin(shades: Shades, emperor: boolean): [Painter, Painter] {
  const s = SHAPES.pumpkin;
  const stem = (c: Ctx) => stalk(c, -0.04, -0.68, 0.36, '#7a5a2a');
  const crown = (c: Ctx) => {
    if (!emperor) return;
    c.save();
    c.fillStyle = '#ffd23f';
    c.beginPath();
    c.moveTo(-0.42, -0.72);
    c.lineTo(-0.5, -1.2);
    c.lineTo(-0.25, -0.95);
    c.lineTo(0, -1.32);
    c.lineTo(0.25, -0.95);
    c.lineTo(0.5, -1.2);
    c.lineTo(0.42, -0.72);
    c.closePath();
    c.fill();
    c.strokeStyle = 'rgba(120,70,0,0.85)';
    c.lineWidth = 0.04;
    c.stroke();
    c.restore();
    for (const [x, y] of [[-0.5, -1.2], [0, -1.32], [0.5, -1.2]]) dot(c, x, y, 0.06, 0.06, 0, '#e23a3a', 'rgba(90,0,0,0.8)');
  };
  return [
    (c, rand) => {
      if (!emperor) stem(c);
      paint(c, s, shades, rand, 6);
      c.save();
      c.clip(s);
      for (const rx of [0.25, 0.58, 0.86]) {
        line(c, 'rgba(120,50,0,0.4)', 0.035, () => c.ellipse(0, 0.06, rx, 0.84, 0, 0, TAU));
      }
      if (emperor) {
        c.fillStyle = 'rgba(255,225,120,0.5)';
        c.fillRect(-1, -0.08, 2, 0.26);
        line(c, 'rgba(150,90,0,0.7)', 0.025, () => {
          c.moveTo(-1, -0.08);
          c.lineTo(1, -0.08);
          c.moveTo(-1, 0.18);
          c.lineTo(1, 0.18);
        });
      }
      c.restore();
      gloss(c, -0.42, -0.3, 0.16, 0.1, -0.5, 0.4);
      outline(c, s);
      crown(c);
    },
    (c, rand) => {
      if (!emperor) stem(c);
      flat(c, s, '#ffb95a', '#f39a2c');
      // The hollow: darker, stringy, and full of seeds.
      const hollow = ellipse(0, 0.08, 0.56, 0.42);
      flat(c, hollow, '#d9781a', '#e98e26');
      c.save();
      c.clip(hollow);
      for (let i = 0; i < 26; i++) {
        const a = rand() * TAU;
        line(c, 'rgba(255,215,150,0.6)', 0.018, () => {
          c.moveTo(Math.cos(a) * 0.56, 0.08 + Math.sin(a) * 0.42);
          c.quadraticCurveTo((rand() - 0.5) * 0.4, 0.08 + (rand() - 0.5) * 0.3, Math.cos(a + 1) * 0.2, 0.08 + Math.sin(a + 1) * 0.15);
        });
      }
      c.restore();
      for (let i = 0; i < 9; i++) {
        const a = (i / 9) * TAU + 0.3;
        dot(c, Math.cos(a) * 0.36, 0.08 + Math.sin(a) * 0.25, 0.085, 0.045, a + Math.PI / 2, '#f8eec8', 'rgba(150,110,50,0.8)');
      }
      rim(c, s, shades[2], 0.04);
      outline(c, s, 0.035);
      crown(c);
    },
  ];
}

function corn(): [Painter, Painter] {
  const s = SHAPES.corn;
  const husk = (c: Ctx) => {
    for (const side of [-1, 1]) {
      c.save();
      c.fillStyle = side < 0 ? '#8fbf4a' : '#7cae3e';
      c.beginPath();
      c.moveTo(0, 1.12);
      c.bezierCurveTo(side * 0.5, 1.05, side * 0.72, 0.4, side * 0.6, -0.25);
      c.bezierCurveTo(side * 0.5, 0.2, side * 0.3, 0.6, 0, 0.75);
      c.closePath();
      c.fill();
      c.strokeStyle = INK;
      c.lineWidth = 0.035;
      c.stroke();
      c.restore();
    }
  };
  return [
    (c, rand) => {
      paint(c, s, ['#ffec8f', '#f7cf3a', '#c2901a'], rand, 0);
      c.save();
      c.clip(s);
      // Rows of kernels.
      for (let row = 0; row < 16; row++) {
        const y = -1.1 + row * 0.14;
        for (let col = -4; col <= 4; col++) {
          const x = col * 0.125 + (row % 2) * 0.0625;
          dot(c, x, y, 0.055, 0.06, 0, rand() < 0.3 ? '#ffe87a' : '#f9d648', 'rgba(150,100,10,0.55)');
        }
      }
      c.restore();
      gloss(c, -0.16, -0.4, 0.06, 0.34, 0.05, 0.3);
      outline(c, s);
      husk(c);
    },
    (c) => {
      flat(c, s, '#fbf3cf', '#f1e2a6');
      // Cut lengthways: the pale cob, with kernels standing along both edges.
      c.save();
      c.clip(s);
      for (let i = 0; i < 15; i++) {
        const y = -1.0 + i * 0.135;
        const half = 0.44 * Math.sin(Math.min(1, (y + 1.2) / 1.2) * (Math.PI / 2)) * (y > 0.7 ? 0.85 : 1);
        for (const side of [-1, 1]) dot(c, side * (half - 0.09), y, 0.1, 0.058, 0, '#f9d648', 'rgba(150,100,10,0.6)');
      }
      line(c, 'rgba(190,160,90,0.5)', 0.02, () => {
        c.moveTo(0, -0.9);
        c.lineTo(0, 0.95);
      });
      c.restore();
      outline(c, s, 0.035);
      husk(c);
    },
  ];
}

function garlic(): [Painter, Painter] {
  const s = SHAPES.garlic;
  const roots = (c: Ctx) =>
    line(c, 'rgba(120,100,60,0.8)', 0.02, () => {
      for (let i = -3; i <= 3; i++) {
        c.moveTo(i * 0.04, 0.96);
        c.lineTo(i * 0.08, 1.12);
      }
    });
  return [
    (c, rand) => {
      roots(c);
      paint(c, s, ['#ffffff', '#f0e8d8', '#c4b89e'], rand, 6);
      c.save();
      c.clip(s);
      for (const k of [-0.8, -0.4, 0, 0.4, 0.8]) {
        line(c, k === 0 ? 'rgba(150,110,150,0.4)' : 'rgba(120,100,80,0.4)', 0.025, () => {
          c.moveTo(0, -0.98);
          c.bezierCurveTo(k * 0.3, -0.5, k * 1.4, 0.2, k * 0.45, 0.96);
        });
      }
      c.restore();
      outline(c, s);
    },
    (c) => {
      roots(c);
      flat(c, s, '#f6efdc', '#e9dfc4');
      // Cloves packed side by side.
      for (const [x, tilt] of [[-0.52, 0.32], [-0.18, 0.1], [0.18, -0.1], [0.52, -0.32]]) {
        dot(c, x, 0.22, 0.17, 0.52, tilt, '#fdf8e4', 'rgba(170,150,100,0.9)');
      }
      rim(c, s, '#d6c9ae', 0.035);
      outline(c, s, 0.035);
    },
  ];
}

function daikon(shades: Shades, golden: boolean): [Painter, Painter] {
  const s = SHAPES.daikon;
  const top = (c: Ctx) => {
    const color = golden ? '#c9a227' : '#5c9e31';
    for (const [angle, length] of [[-2.1, 0.4], [-1.75, 0.46], [-1.4, 0.46], [-1.05, 0.4]]) leaf(c, 0, -0.98, length, 0.1, angle, color);
  };
  return [
    (c, rand) => {
      top(c);
      paint(c, s, shades, rand, 8);
      c.save();
      c.clip(s);
      if (!golden) {
        // Green shoulders where the root stood above the soil.
        const g = c.createLinearGradient(0, -1.05, 0, -0.45);
        g.addColorStop(0, 'rgba(170,210,120,0.8)');
        g.addColorStop(1, 'rgba(170,210,120,0)');
        c.fillStyle = g;
        c.fillRect(-1, -1.1, 2, 0.7);
      }
      for (let i = 0; i < 8; i++) {
        const y = -0.6 + i * 0.22;
        line(c, golden ? 'rgba(140,90,0,0.3)' : 'rgba(120,125,100,0.3)', 0.018, () => {
          c.moveTo(-0.4 + rand() * 0.3, y);
          c.lineTo(-0.1 + rand() * 0.4, y + 0.02);
        });
      }
      c.restore();
      gloss(c, -0.17, -0.2, 0.05, 0.5, 0.04, golden ? 0.6 : 0.5);
      outline(c, s);
      if (golden) {
        for (const [x, y, r] of [[0.42, -0.5, 0.14], [-0.44, 0.3, 0.1], [0.3, 0.7, 0.09]]) {
          line(c, 'rgba(255,255,230,0.95)', 0.03, () => {
            c.moveTo(x - r, y);
            c.lineTo(x + r, y);
            c.moveTo(x, y - r);
            c.lineTo(x, y + r);
          });
        }
      }
    },
    (c) => {
      top(c);
      flat(c, s, golden ? '#fff6c2' : '#ffffff', golden ? '#ffdc6a' : '#f2f3e6');
      c.save();
      c.clip(s);
      for (const x of [-0.24, -0.12, 0, 0.12, 0.24]) {
        line(c, golden ? 'rgba(200,150,20,0.3)' : 'rgba(190,195,170,0.4)', 0.015, () => {
          c.moveTo(x, -0.95);
          c.lineTo(x * 0.3, 1.15);
        });
      }
      c.restore();
      rim(c, s, golden ? '#d79a0c' : '#dfe3cf', 0.035);
      outline(c, s, 0.035);
    },
  ];
}

function ghostPepper(): [Painter, Painter] {
  const s = SHAPES.ghost;
  const stem = (c: Ctx) => stalk(c, -0.03, -0.8, 0.36, '#4d8a2a');
  return [
    (c, rand) => {
      paint(c, s, ['#ffc27a', '#ff5a1f', '#9c1c08'], rand, 4);
      c.save();
      c.clip(s);
      // A wrinkled skin.
      for (let i = 0; i < 16; i++) {
        const y = -0.7 + rand() * 1.7;
        const x = (rand() - 0.5) * 0.7;
        line(c, 'rgba(120,10,0,0.35)', 0.025, () => {
          c.moveTo(x, y);
          c.quadraticCurveTo(x + 0.1, y + 0.08, x + 0.04, y + 0.2);
        });
      }
      c.restore();
      gloss(c, -0.2, -0.3, 0.06, 0.26, 0.1, 0.45);
      outline(c, s);
      stem(c);
    },
    (c, rand) => {
      flat(c, s, '#ff8a4a', '#f2561f');
      c.save();
      c.clip(s);
      c.translate(0, 0.02);
      c.scale(0.66, 0.84);
      c.fillStyle = '#b3260c';
      c.fill(s);
      c.restore();
      for (let i = 0; i < 12; i++) dot(c, (rand() - 0.5) * 0.3, -0.5 + rand() * 0.9, 0.04, 0.03, rand() * 3, '#ffe1a8', 'rgba(150,80,20,0.7)');
      outline(c, s, 0.035);
      stem(c);
    },
  ];
}

// ---- Hazards ----

/** A hazard has no inside: when struck it breaks, and the pieces look like the outside. */
const sameBothWays = (painter: Painter): [Painter, Painter] => [painter, painter];

function bowl(): [Painter, Painter] {
  const body = path((p) => {
    p.moveTo(-0.98, -0.32);
    p.bezierCurveTo(-0.9, 0.35, -0.5, 0.6, -0.26, 0.62);
    p.lineTo(-0.3, 0.8);
    p.lineTo(0.3, 0.8);
    p.lineTo(0.26, 0.62);
    p.bezierCurveTo(0.5, 0.6, 0.9, 0.35, 0.98, -0.32);
    p.closePath();
  });
  const mouth = ellipse(0, -0.32, 0.98, 0.2);
  return sameBothWays((c, rand) => {
    paint(c, body, ['#ffffff', '#ece8df', '#b9b3a4'], rand, 4);
    c.save();
    c.clip(body);
    // A blue wave pattern, as on old tableware.
    for (let i = 0; i < 7; i++) {
      const x = -0.9 + i * 0.3;
      line(c, '#2f5f9e', 0.04, () => c.arc(x, 0.02, 0.15, Math.PI, 0));
      line(c, '#2f5f9e', 0.025, () => c.arc(x, 0.02, 0.07, Math.PI, 0));
    }
    line(c, '#2f5f9e', 0.04, () => {
      c.moveTo(-1, 0.3);
      c.quadraticCurveTo(0, 0.55, 1, 0.3);
    });
    c.restore();
    outline(c, body);
    flat(c, mouth, '#d8d2c4', '#f6f3ec');
    outline(c, mouth, 0.04);
  });
}

function pan(): [Painter, Painter] {
  const dish = ellipse(-0.3, 0, 0.74, 0.74);
  const handle = path((p) => p.roundRect(0.36, -0.1, 0.98, 0.2, 0.09));
  return sameBothWays((c, rand) => {
    paint(c, handle, ['#5a5a60', '#2c2c30', '#111114'], rand, 3);
    outline(c, handle);
    dot(c, 1.22, 0, 0.045, 0.045, 0, '#0c0c0e');
    paint(c, dish, ['#6a6a70', '#2e2e33', '#0f0f12'], rand, 8);
    outline(c, dish);
    const inner = ellipse(-0.3, 0, 0.6, 0.6);
    flat(c, inner, '#3a3a40', '#1b1b1f');
    outline(c, inner, 0.03, 'rgba(0,0,0,0.6)');
    line(c, 'rgba(255,255,255,0.28)', 0.05, () => c.arc(-0.3, 0, 0.5, Math.PI * 1.1, Math.PI * 1.45));
  });
}

function soyBottle(): [Painter, Painter] {
  const body = path((p) => {
    p.moveTo(-0.12, -0.92);
    p.lineTo(-0.12, -0.5);
    p.bezierCurveTo(-0.5, -0.4, -0.48, -0.1, -0.46, 0.1);
    p.lineTo(-0.42, 1.05);
    p.quadraticCurveTo(0, 1.18, 0.42, 1.05);
    p.lineTo(0.46, 0.1);
    p.bezierCurveTo(0.48, -0.1, 0.5, -0.4, 0.12, -0.5);
    p.lineTo(0.12, -0.92);
    p.closePath();
  });
  const cap = path((p) => p.roundRect(-0.2, -1.2, 0.4, 0.32, 0.06));
  const label = path((p) => p.roundRect(-0.34, 0.12, 0.68, 0.6, 0.04));
  return sameBothWays((c, rand) => {
    paint(c, body, ['#6b3a1c', '#2a1408', '#0e0603'], rand, 4);
    gloss(c, -0.26, 0.3, 0.05, 0.5, 0, 0.3);
    outline(c, body);
    flat(c, label, '#fbf3dc', '#eadcb6');
    outline(c, label, 0.03);
    // A red seal and two strokes standing in for writing.
    dot(c, 0, 0.3, 0.1, 0.1, 0, '#c8281e');
    line(c, 'rgba(40,20,10,0.8)', 0.04, () => {
      c.moveTo(-0.18, 0.5);
      c.lineTo(0.18, 0.5);
      c.moveTo(-0.12, 0.61);
      c.lineTo(0.12, 0.61);
    });
    paint(c, cap, ['#ff6a55', '#c8281e', '#7d120c'], rand, 2);
    outline(c, cap);
  });
}

function spoon(): [Painter, Painter] {
  const shape = path((p) => {
    p.moveTo(0, -1.25);
    p.bezierCurveTo(0.42, -1.25, 0.44, -0.6, 0.12, -0.38);
    p.lineTo(0.09, 1.2);
    p.quadraticCurveTo(0, 1.28, -0.09, 1.2);
    p.lineTo(-0.12, -0.38);
    p.bezierCurveTo(-0.44, -0.6, -0.42, -1.25, 0, -1.25);
    p.closePath();
  });
  return sameBothWays((c, rand) => {
    paint(c, shape, ['#e8c088', '#c79a5e', '#8a6232'], rand, 5);
    c.save();
    c.clip(shape);
    for (const x of [-0.05, 0.02, 0.06]) {
      line(c, 'rgba(100,60,20,0.3)', 0.015, () => {
        c.moveTo(x, -1.2);
        c.lineTo(x * 0.6, 1.2);
      });
    }
    c.restore();
    const hollow = ellipse(0, -0.82, 0.24, 0.32);
    flat(c, hollow, '#b88a50', '#d6ab70');
    outline(c, hollow, 0.025, 'rgba(90,50,20,0.5)');
    outline(c, shape);
  });
}

function teapot(): [Painter, Painter] {
  const body = ellipse(0, 0.2, 0.74, 0.6);
  const lid = ellipse(0, -0.36, 0.4, 0.12);
  const spout = path((p) => {
    p.moveTo(-0.6, 0.3);
    p.bezierCurveTo(-0.95, 0.25, -0.95, -0.25, -1.22, -0.38);
    p.lineTo(-1.1, -0.48);
    p.bezierCurveTo(-0.8, -0.3, -0.75, -0.1, -0.56, -0.05);
    p.closePath();
  });
  return sameBothWays((c, rand) => {
    // The handle goes on first, so the body overlaps its ends.
    line(c, INK, 0.2, () => c.arc(0.78, 0.12, 0.36, -Math.PI * 0.42, Math.PI * 0.42));
    line(c, '#f1eee6', 0.12, () => c.arc(0.78, 0.12, 0.36, -Math.PI * 0.42, Math.PI * 0.42));
    paint(c, spout, ['#ffffff', '#eeeae2', '#bdb7a8'], rand, 2);
    outline(c, spout);
    paint(c, body, ['#ffffff', '#efece4', '#b7b1a2'], rand, 5);
    c.save();
    c.clip(body);
    // A sprig of blossom in blue.
    line(c, '#3a6aa8', 0.035, () => {
      c.moveTo(-0.4, 0.55);
      c.quadraticCurveTo(-0.1, 0.2, 0.35, 0.05);
    });
    for (const [x, y] of [[-0.2, 0.33], [0.05, 0.2], [0.33, 0.06], [0.12, 0.42]]) {
      for (let k = 0; k < 5; k++) {
        const a = (k / 5) * TAU;
        dot(c, x + Math.cos(a) * 0.06, y + Math.sin(a) * 0.06, 0.045, 0.045, 0, '#4a79b0');
      }
      dot(c, x, y, 0.03, 0.03, 0, '#f4e7a0');
    }
    c.restore();
    gloss(c, -0.32, -0.02, 0.16, 0.08, -0.5, 0.6);
    outline(c, body);
    paint(c, lid, ['#ffffff', '#e9e5dc', '#b7b1a2'], rand, 0);
    outline(c, lid, 0.04);
    dot(c, 0, -0.5, 0.09, 0.08, 0, '#3a6aa8', INK);
  });
}

// ---- Building the sprites ----

function painters(id: ItemId): [Painter, Painter] {
  switch (id) {
    case 'carrot':
      return carrot();
    case 'tomato':
      return tomato();
    case 'cucumber':
      return cucumber(['#86d45e', '#3f8f2f', '#1c541a'], ['#f0f8cf', '#d2e9a6'], '#2f7a26', false);
    case 'onion':
      return onion();
    case 'pepper':
      return pepper();
    case 'eggplant':
      return eggplant();
    case 'potato':
      return potato();
    case 'broccoli':
      return broccoli();
    case 'cabbage':
      return cabbage();
    case 'radish':
      return radish();
    case 'pumpkin':
      return pumpkin(['#ffc56b', '#f28a1e', '#b2540a'], false);
    case 'corn':
      return corn();
    case 'garlic':
      return garlic();
    case 'daikon':
      return daikon(['#ffffff', '#f3f3e8', '#c4c7b3'], false);
    case 'bowl':
      return bowl();
    case 'pan':
      return pan();
    case 'soy':
      return soyBottle();
    case 'spoon':
      return spoon();
    case 'teapot':
      return teapot();
    case 'goldenDaikon':
      return daikon(['#fff8c4', '#ffd23f', '#c48600'], true);
    case 'ghostPepper':
      return ghostPepper();
    case 'frozenCucumber':
      return cucumber(['#eafaff', '#8fd3ee', '#3a88b0'], ['#f4fdff', '#cfeefa'], '#5fb0d2', true);
    case 'emperorPumpkin':
      return pumpkin(['#ffe79a', '#f5a623', '#b06400'], true);
  }
}

function render(painter: Painter, seed: number): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = SPRITE_PIXELS;
  const c = canvas.getContext('2d')!;
  const scale = SPRITE_PIXELS / 2 / SPRITE_REACH;
  c.translate(SPRITE_PIXELS / 2, SPRITE_PIXELS / 2);
  c.scale(scale, scale);
  painter(c, seeded(seed));
  return canvas;
}

/** Paints everything. Takes a few tens of milliseconds, once. */
export function buildSprites(): Map<ItemId, Sprite> {
  const sprites = new Map<ItemId, Sprite>();
  ALL_ITEMS.forEach((item, i) => {
    const [whole, inside] = painters(item.id);
    sprites.set(item.id, { whole: render(whole, 100 + i), inside: render(inside, 200 + i) });
  });
  return sprites;
}

/** Draws a whole item centred on (x, y). `r` is its hit radius in pixels. */
export function drawWhole(ctx: Ctx, image: HTMLCanvasElement, x: number, y: number, r: number, rot: number): void {
  const half = r * SPRITE_REACH;
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rot);
  ctx.drawImage(image, -half, -half, half * 2, half * 2);
  ctx.restore();
}

/**
 * Draws one half of a cut item. (x, y) and `rot` place the whole item as if it
 * were still in one piece. The cut is a line in the item's own frame:
 * `cutAngle` is its direction and `cutShift` how far it lies from the centre,
 * measured across the cut. `side` picks which half: +1 or -1.
 */
export function drawHalf(
  ctx: Ctx,
  image: HTMLCanvasElement,
  x: number,
  y: number,
  r: number,
  rot: number,
  cutAngle: number,
  cutShift: number,
  side: number,
): void {
  const half = r * SPRITE_REACH;
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rot + cutAngle);
  ctx.beginPath();
  if (side > 0) ctx.rect(-half * 1.5, cutShift, half * 3, half * 3);
  else ctx.rect(-half * 1.5, cutShift - half * 3, half * 3, half * 3);
  ctx.clip();
  ctx.rotate(-cutAngle);
  ctx.drawImage(image, -half, -half, half * 2, half * 2);
  ctx.restore();
}
