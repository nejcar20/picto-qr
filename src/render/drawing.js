// Colour and shape decisions shared by the SVG and raster renderers.
//
// A drawing is { width, background, groups: [{ color, prims }], photo? } in module units,
// where a prim is a rect { x, y, w, h }, a rounded rect { x, y, w, h, r: [tl, tr, br, bl] },
// or a ring { outer, inner } of two rounded rects. photo (when the code has one) is
// { x, y, side, holeX, holeY, hole, shape, pixels }: a hole in the light colour with the
// photo inside it.

import { KIND } from '../art/create.js';
import { parseColor, toHex, clampLightness, rgbToOklab, oklabToRgb, kmeans } from '../art/color.js';

export const COLOR_MODES = ['mono', 'palette', 'picture'];
export const SHAPES = ['square', 'rounded', 'dot', 'fluid'];

// Lightness bounds that keep picture colours readable as dark or light modules.
const DARK_MAX_L = 0.35;
const LIGHT_MIN_L = 0.9;

function baseColors(result, { colors, dark, light }) {
  const pal = result.analysis?.palette;
  if (colors === 'mono' || !pal) return { dark: parseColor(dark ?? '#000000'), light: parseColor(light ?? '#ffffff') };
  return { dark: dark ? parseColor(dark) : pal.dark, light: light ? parseColor(light) : pal.light };
}

// Per-module colours for 'picture' mode, quantised to keep one path per colour manageable.
function pictureColors(result, base, maxColors) {
  const { size, modules, kind, analysis } = result;
  const out = new Array(size * size).fill(null);
  for (const polarity of [1, 0]) {
    const ids = [];
    const pts = [];
    for (let i = 0; i < size * size; i++) {
      if (kind[i] !== KIND.data || modules[i] !== polarity || analysis.figure[i] < 0.5) continue;
      const rgb = [analysis.rgb[i * 3], analysis.rgb[i * 3 + 1], analysis.rgb[i * 3 + 2]];
      const fixed = polarity ? clampLightness(rgb, 0, DARK_MAX_L) : clampLightness(rgb, LIGHT_MIN_L, 1);
      ids.push(i);
      pts.push(rgbToOklab(fixed));
    }
    if (!ids.length) continue;
    const k = Math.max(1, Math.floor(maxColors / 2));
    const { centers, assign } = kmeans(pts, pts.map(() => 1), k);
    const colors = centers.map((c) => {
      const rgb = oklabToRgb(c);
      return polarity ? clampLightness(rgb, 0, DARK_MAX_L) : clampLightness(rgb, LIGHT_MIN_L, 1);
    });
    ids.forEach((i, n) => {
      const c = colors[assign[n]];
      // Light modules the same colour as the background need no shape of their own.
      if (!polarity && toHex(c) === toHex(base.light)) return;
      out[i] = c;
    });
  }
  return out;
}

const fmtR = (r) => [r, r, r, r];

// One dark module drawn in the given shape (fluid rounds the corners that face no neighbour).
function basePrim(shape, px, py, x, y, isDark) {
  if (shape === 'square') return { x: px, y: py, w: 1, h: 1, r: fmtR(0) };
  if (shape === 'rounded') return { x: px + 0.06, y: py + 0.06, w: 0.88, h: 0.88, r: fmtR(0.3) };
  if (shape === 'dot') return { x: px + 0.08, y: py + 0.08, w: 0.84, h: 0.84, r: fmtR(0.42) };
  const up = isDark(x, y - 1);
  const down = isDark(x, y + 1);
  const left = isDark(x - 1, y);
  const right = isDark(x + 1, y);
  const rr = 0.5;
  return {
    x: px, y: py, w: 1, h: 1,
    r: [!up && !left ? rr : 0, !up && !right ? rr : 0, !down && !right ? rr : 0, !down && !left ? rr : 0],
  };
}

// Scales a module prim about its cell centre and morphs its corners towards a circle.
function movePrim(p, { s = 1, m = 0 }) {
  const cx = Math.floor(p.x) + 0.5;
  const cy = Math.floor(p.y) + 0.5;
  const w = p.w * s;
  const h = p.h * s;
  const full = Math.min(w, h) / 2;
  return {
    x: cx - w / 2,
    y: cy - h / 2,
    w,
    h,
    r: p.r.map((r) => Math.min(full, r * s + (full - r * s) * m)),
  };
}

/**
 * @param {object} result  From createArtQR / encodeText (needs size and modules).
 * @param {object} [o]
 * @param {'mono'|'palette'|'picture'} [o.colors='picture']
 * @param {'square'|'rounded'|'dot'|'fluid'} [o.shape='fluid']
 * @param {string} [o.dark] [o.light]  Hex colours; override the palette.
 * @param {number} [o.margin=2]  Quiet zone in modules.
 * @param {'auto'|'square'|'rounded'|'circle'} [o.finder='auto']
 * @param {number} [o.maxColors=24]  'picture' mode colour budget.
 * @param {(x:number, y:number, kind:number) => ({s?:number, m?:number}|null)} [o.motion]
 *   Per dark module: scale s (about its centre) and morph m (0 = its shape, 1 = a dot).
 *   Used for animation frames; the modules themselves never change.
 */
export function buildDrawing(result, {
  colors = 'picture', shape = 'fluid', dark, light, margin = 2, finder = 'auto', maxColors = 24, motion = null,
} = {}) {
  if (!COLOR_MODES.includes(colors)) throw new RangeError(`colors must be one of ${COLOR_MODES.join(', ')}`);
  if (!SHAPES.includes(shape)) throw new RangeError(`shape must be one of ${SHAPES.join(', ')}`);
  const { size, modules } = result;
  const kind = result.kind || new Uint8Array(size * size);
  const base = baseColors(result, { colors, dark, light });
  const perModule = colors === 'picture' && result.analysis ? pictureColors({ ...result, kind }, base, maxColors) : null;

  const finderStyle = finder === 'auto' ? { square: 'square', rounded: 'rounded', dot: 'circle', fluid: 'rounded' }[shape] : finder;
  const styledFinders = finderStyle !== 'square' && result.finders?.length === 3;

  const groups = new Map();
  const group = (rgb) => {
    const hex = toHex(rgb);
    let g = groups.get(hex);
    if (!g) groups.set(hex, (g = []));
    return g;
  };
  const darkGroup = group(base.dark);

  const hidden = result.photo?.hidden;
  const isDark = (x, y) => x >= 0 && y >= 0 && x < size && y < size && modules[y * size + x] === 1
    && !(styledFinders && kind[y * size + x] === KIND.finder) && !(hidden && hidden[y * size + x]);

  // Light picture modules: plain squares, merged into runs per row.
  if (perModule) {
    for (let y = 0; y < size; y++) {
      let x = 0;
      while (x < size) {
        const i = y * size + x;
        const c = modules[i] === 0 && !(hidden && hidden[i]) ? perModule[i] : null;
        if (!c) { x++; continue; }
        const hex = toHex(c);
        let end = x + 1;
        while (end < size && modules[y * size + end] === 0 && !(hidden && hidden[y * size + end]) && perModule[y * size + end] && toHex(perModule[y * size + end]) === hex) end++;
        group(c).push({ x: x + margin, y: y + margin, w: end - x, h: 1 });
        x = end;
      }
    }
  }

  // Dark modules.
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      if (!isDark(x, y)) continue;
      const i = y * size + x;
      const target = perModule?.[i] ? group(perModule[i]) : darkGroup;
      const px = x + margin;
      const py = y + margin;
      const move = motion ? motion(x, y, kind[i]) : null;
      if (move) {
        target.push(movePrim(basePrim(shape, px, py, x, y, isDark), move));
      } else if (shape === 'square') {
        // Merge with the previous run in the same group when contiguous.
        const last = target[target.length - 1];
        if (last && !last.r && last.y === py && last.x + last.w === px) last.w++;
        else target.push({ x: px, y: py, w: 1, h: 1 });
      } else {
        target.push(basePrim(shape, px, py, x, y, isDark));
      }
    }
  }

  if (styledFinders) {
    for (const f of result.finders) {
      const x = f.x + margin;
      const y = f.y + margin;
      const round = finderStyle === 'circle';
      darkGroup.push({
        outer: { x, y, w: 7, h: 7, r: fmtR(round ? 3.5 : 2) },
        inner: { x: x + 1, y: y + 1, w: 5, h: 5, r: fmtR(round ? 2.5 : 1.3) },
      });
      darkGroup.push({ x: x + 2, y: y + 2, w: 3, h: 3, r: fmtR(round ? 1.5 : 0.9) });
    }
  }

  const width = size + margin * 2;
  const ph = result.photo;
  return {
    width,
    margin,
    photo: ph ? {
      x: ph.x + margin, y: ph.y + margin, side: ph.side,
      holeX: ph.holeX + margin, holeY: ph.holeY + margin, hole: ph.hole,
      shape: ph.shape, pixels: ph.pixels, href: ph.href,
    } : null,
    background: toHex(base.light),
    colors: { dark: toHex(base.dark), light: toHex(base.light) },
    crisp: shape === 'square' && !styledFinders && !motion && !ph,
    groups: [...groups.entries()].filter(([, prims]) => prims.length).map(([color, prims]) => ({ color, prims })),
  };
}
