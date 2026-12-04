// A photo in the middle of the code.
//
// Most generators paste a logo over the code and let error correction rebuild the squares
// it hides. Here the squares under the photo are chosen too: we predict how a scanner will
// read each hidden square (dark or light) from the photo itself, and the solver gives those
// predictions first claim on the free bits. Error correction only has to cover the squares
// that could not be matched, or that the photo leaves in doubt (mid-tones).

export const PHOTO_SHAPES = ['circle', 'rounded', 'square'];

const PX_PER_MODULE = 16;
const MAX_PIXELS = 512;

const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);

/** Corner radius of a photo/hole shape of side `side`. */
export function shapeRadius(shape, side) {
  return shape === 'circle' ? side / 2 : shape === 'rounded' ? side * 0.22 : 0;
}

/** True when point (px, py) is inside the shape of side `side` with top-left (x, y). */
export function insideShape(shape, x, y, side, px, py) {
  if (px < x || py < y || px > x + side || py > y + side) return false;
  const r = shapeRadius(shape, side);
  if (!r) return true;
  const cx = Math.min(Math.max(px, x + r), x + side - r);
  const cy = Math.min(Math.max(py, y + r), y + side - r);
  return (px - cx) ** 2 + (py - cy) ** 2 <= r * r;
}

// Bilinear sample of RGBA pixels at fractional coordinates.
function sample(img, fx, fy, out) {
  const { width: w, height: h, data } = img;
  const x = Math.min(Math.max(fx - 0.5, 0), w - 1);
  const y = Math.min(Math.max(fy - 0.5, 0), h - 1);
  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  const x1 = Math.min(x0 + 1, w - 1);
  const y1 = Math.min(y0 + 1, h - 1);
  const ax = x - x0;
  const ay = y - y0;
  for (let c = 0; c < 4; c++) {
    const a = data[(y0 * w + x0) * 4 + c] * (1 - ax) + data[(y0 * w + x1) * 4 + c] * ax;
    const b = data[(y1 * w + x0) * 4 + c] * (1 - ax) + data[(y1 * w + x1) * 4 + c] * ax;
    out[c] = a * (1 - ay) + b * ay;
  }
}

/**
 * Crops, zooms and adjusts the photo into a square of pixels.
 * x / y (0..1) pick the point of the photo that sits in the middle; zoom >= 1 crops in.
 * brightness / contrast / saturation are -1..1; grayscale is a boolean.
 */
function framePhoto(image, side, { zoom = 1, x = 0.5, y = 0.5, brightness = 0, contrast = 0, saturation = 0, grayscale = false }) {
  const { width: w, height: h } = image;
  if (!w || !h || !image.data || image.data.length < w * h * 4) {
    throw new TypeError('photo.image must be { width, height, data } with RGBA bytes (like ImageData)');
  }
  // Largest centred square ("cover"), shrunk by zoom, then moved towards (x, y).
  const crop = Math.min(w, h) / Math.max(1, zoom);
  const left = Math.min(Math.max(x * w - crop / 2, 0), w - crop);
  const top = Math.min(Math.max(y * h - crop / 2, 0), h - crop);
  const k = crop / side;
  // Box-average when shrinking a lot, so the result is not aliased.
  const taps = Math.max(1, Math.min(4, Math.round(k)));

  const sat = 1 + saturation;
  const con = 1 + contrast;
  const bri = brightness * 255 * 0.5;
  const out = new Uint8ClampedArray(side * side * 4);
  const px = [0, 0, 0, 0];
  for (let j = 0; j < side; j++) {
    for (let i = 0; i < side; i++) {
      let r = 0;
      let g = 0;
      let b = 0;
      let a = 0;
      for (let ty = 0; ty < taps; ty++) {
        for (let tx = 0; tx < taps; tx++) {
          sample(image, left + (i + (tx + 0.5) / taps) * k, top + (j + (ty + 0.5) / taps) * k, px);
          // Transparent parts of the photo sit on white.
          const al = px[3] / 255;
          r += px[0] * al + 255 * (1 - al);
          g += px[1] * al + 255 * (1 - al);
          b += px[2] * al + 255 * (1 - al);
          a++;
        }
      }
      r /= a; g /= a; b /= a;
      const luma = 0.2126 * r + 0.7152 * g + 0.0722 * b;
      const s = grayscale ? 0 : sat;
      r = luma + (r - luma) * s;
      g = luma + (g - luma) * s;
      b = luma + (b - luma) * s;
      r = (r - 128) * con + 128 + bri;
      g = (g - 128) * con + 128 + bri;
      b = (b - 128) * con + 128 + bri;
      const o = (j * side + i) * 4;
      out[o] = r; out[o + 1] = g; out[o + 2] = b; out[o + 3] = 255;
    }
  }
  return { width: side, height: side, data: out };
}

/**
 * Lays a photo out on a code of `codeSize` modules.
 *
 * @param {object} p
 * @param {{width:number,height:number,data:Uint8Array|Uint8ClampedArray}} p.image  RGBA pixels.
 * @param {number} [p.size=0.3]   Photo width as a fraction of the code (0.1..0.45).
 * @param {'circle'|'rounded'|'square'} [p.shape='circle']
 * @param {number} [p.border=1]   Clear ring around the photo, in modules (0..3).
 * @param {number} [p.zoom=1] [p.x=0.5] [p.y=0.5]  Framing.
 * @param {number} [p.brightness=0] [p.contrast=0] [p.saturation=0]  -1..1.
 * @param {boolean} [p.grayscale=false]
 * @returns photo layout: pixels plus, per module (shown coordinates), whether it is hidden
 *   and how a scanner will most likely read it.
 */
export function placePhoto(p, codeSize) {
  if (!p || !p.image) throw new TypeError('photo needs an image ({ image: { width, height, data } })');
  const shape = p.shape ?? 'circle';
  if (!PHOTO_SHAPES.includes(shape)) throw new RangeError(`photo.shape must be one of ${PHOTO_SHAPES.join(', ')}`);
  const frac = Math.min(0.45, Math.max(0.1, p.size ?? 0.3));
  const border = Math.min(3, Math.max(0, Math.round(p.border ?? 1)));
  // Odd sizes keep the photo centred on the (odd-sized) grid.
  let side = Math.max(3, Math.round(frac * codeSize));
  if (side % 2 === 0) side++;
  const hole = side + 2 * border;
  const holeX = (codeSize - hole) / 2;
  const x = holeX + border;

  const res = Math.min(MAX_PIXELS, side * PX_PER_MODULE);
  const pixels = framePhoto(p.image, res, p);

  // Per module: hidden by the hole? predicted reading? confident?
  const n = codeSize * codeSize;
  const hidden = new Uint8Array(n);
  const predict = new Uint8Array(n);
  const sure = new Uint8Array(n);
  const pxPerModule = res / side;
  for (let my = 0; my < codeSize; my++) {
    for (let mx = 0; mx < codeSize; mx++) {
      const cx = mx + 0.5;
      const cy = my + 0.5;
      if (!insideShape(shape, holeX, holeX, hole, cx, cy)) continue;
      const i = my * codeSize + mx;
      hidden[i] = 1;
      if (!insideShape(shape, x, x, side, cx, cy)) {
        // The clear ring is drawn in the light colour.
        predict[i] = 0;
        sure[i] = 1;
        continue;
      }
      // Mean luma over the middle of the module, where a scanner samples.
      let sum = 0;
      let cnt = 0;
      const u0 = (mx + 0.25 - x) * pxPerModule;
      const v0 = (my + 0.25 - x) * pxPerModule;
      const span = 0.5 * pxPerModule;
      const steps = Math.max(2, Math.round(span));
      for (let sy = 0; sy < steps; sy++) {
        for (let sx = 0; sx < steps; sx++) {
          const u = Math.min(res - 1, Math.max(0, Math.floor(u0 + ((sx + 0.5) / steps) * span)));
          const v = Math.min(res - 1, Math.max(0, Math.floor(v0 + ((sy + 0.5) / steps) * span)));
          const o = (v * res + u) * 4;
          sum += 0.2126 * pixels.data[o] + 0.7152 * pixels.data[o + 1] + 0.0722 * pixels.data[o + 2];
          cnt++;
        }
      }
      const luma = sum / cnt / 255;
      predict[i] = luma < 0.5 ? 1 : 0;
      sure[i] = Math.abs(luma - 0.5) > 0.18 ? 1 : 0;
    }
  }

  return {
    shape,
    side,
    border,
    hole,
    x,
    y: x,
    holeX,
    holeY: holeX,
    pixels,
    hidden,
    predict,
    sure,
    settings: { size: frac, shape, border, zoom: p.zoom ?? 1, x: p.x ?? 0.5, y: p.y ?? 0.5, brightness: p.brightness ?? 0, contrast: p.contrast ?? 0, saturation: p.saturation ?? 0, grayscale: !!p.grayscale },
  };
}

/**
 * How much error correction the photo uses: hidden squares a scanner may misread
 * (unmatched or mid-tone), counted as damaged codewords per block.
 * Returns { hidden, misread, worst } where worst is the highest share of a block's
 * correction capacity used (0 = none, 1 = at the limit, >1 = will not read).
 */
export function photoBudget(photo, modules, sys, toSymbolIndex) {
  const bad = sys.blocks.map(() => new Set());
  let hidden = 0;
  let misread = 0;
  const n = modules.length;
  for (let i = 0; i < n; i++) {
    if (!photo.hidden[i]) continue;
    hidden++;
    if (photo.sure[i] && modules[i] === photo.predict[i]) continue;
    const s = toSymbolIndex(i);
    const bi = sys.modBlock[s];
    if (bi < 0) continue; // function pattern or remainder: not part of the data
    misread++;
    bad[bi].add(sys.modPos[s] >>> 3);
  }
  let worst = 0;
  sys.blocks.forEach((b, bi) => {
    const cap = Math.floor(b.eccLen / 2);
    worst = Math.max(worst, cap ? bad[bi].size / cap : bad[bi].size ? Infinity : 0);
  });
  return { hidden, misread, worst };
}
