// Procedural pictures for the README gallery. Drawn in plain JS so the repo carries no
// third-party artwork. Each returns { width, height, data } RGBA pixels.

import { samplePicture } from '../src/index.js';

const SS = 3;

// Renders layers [colour, hit(x, y)] back to front, with SS x SS supersampling.
function paint(size, bg, layers) {
  const data = new Uint8ClampedArray(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const acc = [0, 0, 0];
      for (let sy = 0; sy < SS; sy++) {
        for (let sx = 0; sx < SS; sx++) {
          const px = ((x + (sx + 0.5) / SS) * 400) / size;
          const py = ((y + (sy + 0.5) / SS) * 400) / size;
          let c = bg;
          for (const [col, hit] of layers) {
            const v = hit(px, py);
            if (v) c = typeof v === 'object' ? v : col;
          }
          acc[0] += c[0]; acc[1] += c[1]; acc[2] += c[2];
        }
      }
      data.set([acc[0] / SS / SS, acc[1] / SS / SS, acc[2] / SS / SS, 255], (y * size + x) * 4);
    }
  }
  return { width: size, height: size, data };
}

function inPolygon(x, y, pts) {
  let inside = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const [xi, yi] = pts[i];
    const [xj, yj] = pts[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

const disc = (cx, cy, r) => (x, y) => (x - cx) ** 2 + (y - cy) ** 2 < r * r;

export function planet(size = 400) {
  const cx = 200;
  const cy = 200;
  const R = 92;
  const tilt = (-18 * Math.PI) / 180;
  // Ring coordinates: rotate into the ring's frame and normalise to the ellipse.
  const ring = (x, y) => {
    const dx = x - cx;
    const dy = y - cy;
    const u = dx * Math.cos(tilt) + dy * Math.sin(tilt);
    const v = -dx * Math.sin(tilt) + dy * Math.cos(tilt);
    return { r: Math.hypot(u / 178, v / 50), front: v > 0 };
  };
  const onRing = (x, y) => {
    const { r } = ring(x, y);
    return r > 0.7 && r < 1;
  };
  const band = (x, y) => {
    const dy = (y - cy) / R + 0.18 * ((x - cx) / R);
    if (dy < -0.55) return [236, 190, 120];
    if (dy < -0.2) return [196, 104, 58];
    if (dy < 0.1) return [236, 190, 120];
    if (dy < 0.42) return [176, 82, 46];
    return [222, 160, 96];
  };
  return paint(size, [244, 240, 232], [
    [[52, 62, 92], (x, y) => onRing(x, y) && !ring(x, y).front],
    [null, (x, y) => (disc(cx, cy, R)(x, y) ? band(x, y) : false)],
    [[52, 62, 92], (x, y) => onRing(x, y) && ring(x, y).front],
    [[52, 62, 92], disc(78, 92, 9)],
    [[52, 62, 92], disc(330, 318, 7)],
    [[52, 62, 92], disc(320, 70, 5)],
  ]);
}

export function rocket(size = 400) {
  const half = (y) => (y < 175 ? 58 * Math.sqrt(Math.max(0, (y - 60) / 115)) : 58);
  const body = (grow) => (x, y) => y > 60 - grow && y < 300 + grow && Math.abs(x - 200) < half(y) + grow;
  const fin = (s, grow) => (x, y) => inPolygon(s * (x - 200) + 200, y, [
    [140 + grow, 215 - grow * 2], [82 - grow, 318 + grow], [150 + grow, 296 + grow],
  ]);
  return paint(size, [244, 240, 232], [
    [[214, 72, 58], fin(1, 0)],
    [[214, 72, 58], fin(-1, 0)],
    [[38, 48, 68], body(13)],
    [[236, 240, 246], body(0)],
    [[38, 48, 68], disc(200, 168, 36)],
    [[120, 176, 226], disc(200, 168, 23)],
    [[38, 48, 68], (x, y) => y > 300 && y < 322 && Math.abs(x - 200) < 36],
    [[243, 156, 50], (x, y) => y > 322 && y < 388 && Math.abs(x - 200) < 30 * Math.sqrt(1 - (y - 322) / 66)],
    [[250, 215, 90], (x, y) => y > 322 && y < 362 && Math.abs(x - 200) < 15 * Math.sqrt(1 - (y - 322) / 40)],
  ]);
}

export const mountains = (size = 400) => samplePicture(size);

// A photo-like sunset (soft gradients, glow, rippled water, grain) for the photo examples.
export function sunset(size = 400) {
  const data = new Uint8ClampedArray(size * size * 4);
  let seed = 11;
  const rand = () => ((seed = (Math.imul(seed, 1103515245) + 12345) >>> 0) / 4294967296);
  const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
  const horizon = 0.62;
  const sun = [0.5, 0.5, 0.11];
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const v = y / size;
      let c;
      if (v < horizon) {
        const t = v / horizon;
        c = t < 0.55 ? mix([38, 30, 86], [196, 72, 98], t / 0.55) : mix([196, 72, 98], [252, 168, 82], (t - 0.55) / 0.45);
        const d = Math.hypot(u - sun[0], v - sun[1]);
        if (d < sun[2]) c = [255, 236, 190];
        else c = mix(c, [255, 200, 120], Math.max(0, 0.55 - (d - sun[2]) * 2.2));
        // Two soft clouds.
        for (const [cx, cy, w] of [[0.26, 0.28, 0.2], [0.72, 0.4, 0.16]]) {
          const k = Math.exp(-(((u - cx) / w) ** 2) - (((v - cy) / (w * 0.22)) ** 2) * 1.5);
          c = mix(c, [120, 52, 96], k * 0.75);
        }
      } else {
        const t = (v - horizon) / (1 - horizon);
        c = mix([150, 70, 90], [20, 24, 58], Math.pow(t, 0.6));
        // Sun reflection: broken horizontal streaks.
        const streak = Math.sin(v * 380 + Math.sin(u * 40) * 2) > 0.2 ? 1 : 0.25;
        const k = Math.max(0, 1 - Math.abs(u - sun[0]) / (0.07 + 0.12 * t)) * streak * (1 - t * 0.7);
        c = mix(c, [255, 214, 150], k);
      }
      const n = (rand() - 0.5) * 14;
      data.set([c[0] + n, c[1] + n, c[2] + n, 255], (y * size + x) * 4);
    }
  }
  return { width: size, height: size, data };
}
