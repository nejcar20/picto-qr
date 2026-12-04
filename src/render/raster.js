import { buildDrawing } from './drawing.js';
import { parseColor } from '../art/color.js';
import { insideShape } from '../art/photo.js';

const SS = 4; // supersamples per axis for curved edges

function insideRRect(px, py, { x, y, w, h, r }) {
  if (px < x || py < y || px > x + w || py > y + h) return false;
  const [tl, tr, br, bl] = r;
  let cx;
  let cy;
  let rr;
  if (px < x + tl && py < y + tl) { cx = x + tl; cy = y + tl; rr = tl; }
  else if (px > x + w - tr && py < y + tr) { cx = x + w - tr; cy = y + tr; rr = tr; }
  else if (px > x + w - br && py > y + h - br) { cx = x + w - br; cy = y + h - br; rr = br; }
  else if (px < x + bl && py > y + h - bl) { cx = x + bl; cy = y + h - bl; rr = bl; }
  else return true;
  return (px - cx) ** 2 + (py - cy) ** 2 <= rr * rr;
}

function blend(data, o, rgb, cov) {
  if (cov <= 0) return;
  if (cov >= 1) {
    data[o] = rgb[0]; data[o + 1] = rgb[1]; data[o + 2] = rgb[2]; data[o + 3] = 255;
    return;
  }
  for (let c = 0; c < 3; c++) data[o + c] = Math.round(data[o + c] * (1 - cov) + rgb[c] * cov);
}

// Pixel-space bounds of a prim, scaled.
function bounds(p, s, W) {
  const b = p.outer || p;
  return [
    Math.max(0, Math.floor(b.x * s)), Math.max(0, Math.floor(b.y * s)),
    Math.min(W, Math.ceil((b.x + b.w) * s)), Math.min(W, Math.ceil((b.y + b.h) * s)),
  ];
}

/** Draws a drawing into RGBA pixels at `scale` pixels per module. */
export function drawingToPixels(d, { scale = 10 } = {}) {
  const W = Math.round(d.width * scale);
  const data = new Uint8ClampedArray(W * W * 4);
  const bg = parseColor(d.background);
  for (let o = 0; o < data.length; o += 4) {
    data[o] = bg[0]; data[o + 1] = bg[1]; data[o + 2] = bg[2]; data[o + 3] = 255;
  }
  for (const g of d.groups) {
    const rgb = parseColor(g.color);
    for (const p of g.prims) {
      const [x0, y0, x1, y1] = bounds(p, scale, W);
      const curved = p.outer || (p.r && p.r.some((v) => v > 0));
      for (let py = y0; py < y1; py++) {
        for (let px = x0; px < x1; px++) {
          let cov;
          if (!curved) {
            const ox = Math.min(px + 1, (p.x + p.w) * scale) - Math.max(px, p.x * scale);
            const oy = Math.min(py + 1, (p.y + p.h) * scale) - Math.max(py, p.y * scale);
            cov = Math.max(0, ox) * Math.max(0, oy);
          } else {
            let hits = 0;
            for (let sy = 0; sy < SS; sy++) {
              for (let sx = 0; sx < SS; sx++) {
                const mx = (px + (sx + 0.5) / SS) / scale;
                const my = (py + (sy + 0.5) / SS) / scale;
                const inside = p.outer ? insideRRect(mx, my, p.outer) && !insideRRect(mx, my, p.inner) : insideRRect(mx, my, p);
                if (inside) hits++;
              }
            }
            cov = hits / (SS * SS);
          }
          blend(data, (py * W + px) * 4, rgb, cov);
        }
      }
    }
  }
  if (d.photo) drawPhoto(data, W, scale, d.photo, bg);
  return { width: W, height: W, data };
}

// The clear hole in the background colour, then the photo inside it (both anti-aliased).
function drawPhoto(data, W, scale, p, bg) {
  const x0 = Math.max(0, Math.floor(p.holeX * scale));
  const y0 = Math.max(0, Math.floor(p.holeY * scale));
  const x1 = Math.min(W, Math.ceil((p.holeX + p.hole) * scale));
  const y1 = Math.min(W, Math.ceil((p.holeY + p.hole) * scale));
  const { pixels } = p;
  const k = pixels.width / p.side;
  const rgb = [0, 0, 0];
  for (let py = y0; py < y1; py++) {
    for (let px = x0; px < x1; px++) {
      let inHole = 0;
      let inPhoto = 0;
      for (let sy = 0; sy < SS; sy++) {
        for (let sx = 0; sx < SS; sx++) {
          const mx = (px + (sx + 0.5) / SS) / scale;
          const my = (py + (sy + 0.5) / SS) / scale;
          if (insideShape(p.shape, p.holeX, p.holeY, p.hole, mx, my)) inHole++;
          if (insideShape(p.shape, p.x, p.y, p.side, mx, my)) inPhoto++;
        }
      }
      const o = (py * W + px) * 4;
      blend(data, o, bg, inHole / (SS * SS));
      if (!inPhoto) continue;
      // Area-average the photo pixels under this output pixel.
      const u0 = ((px / scale) - p.x) * k;
      const v0 = ((py / scale) - p.y) * k;
      const span = k / scale;
      const n = Math.max(1, Math.min(4, Math.ceil(span)));
      rgb[0] = 0; rgb[1] = 0; rgb[2] = 0;
      for (let ty = 0; ty < n; ty++) {
        for (let tx = 0; tx < n; tx++) {
          const u = Math.min(pixels.width - 1, Math.max(0, Math.floor(u0 + ((tx + 0.5) / n) * span)));
          const v = Math.min(pixels.height - 1, Math.max(0, Math.floor(v0 + ((ty + 0.5) / n) * span)));
          const q = (v * pixels.width + u) * 4;
          rgb[0] += pixels.data[q]; rgb[1] += pixels.data[q + 1]; rgb[2] += pixels.data[q + 2];
        }
      }
      rgb[0] /= n * n; rgb[1] /= n * n; rgb[2] /= n * n;
      blend(data, o, rgb, inPhoto / (SS * SS));
    }
  }
}

/** RGBA pixels of a code, styled like toSVG(). */
export function rasterize(result, options = {}) {
  return drawingToPixels(buildDrawing(result, options), options);
}
