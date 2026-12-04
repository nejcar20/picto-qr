import { symbolSize, alignmentPositions, checkEcLevel, blockLayout, EC_LEVELS } from '../qr/tables.js';
import { buildTemplate } from '../qr/matrix.js';
import { makeSegment } from '../qr/segments.js';
import { fitVersion, messageBits } from '../qr/encode.js';
import { analyzeImage } from './analyze.js';
import { buildSystem, eliminate, realize } from './solver.js';
import { buildConstraints, rotateGrid, rotateIndex, mulberry32, NOISE_STYLES } from './plan.js';
import { placePhoto, photoBudget } from './photo.js';

export const DEFAULT_VERSION = 8;

// With a photo and ecl 'auto', the lowest level whose busiest block uses at most this share
// of its error correction on the photo. The rest stays free for camera blur, glare and wear.
const PHOTO_HEADROOM = 0.5;

// Module kinds, used by renderers to style patterns differently from data.
export const KIND = { data: 0, finder: 1, alignment: 2, timing: 3, info: 4 };

function kindMap(version) {
  const { size, isFunction } = buildTemplate(version);
  const kind = new Uint8Array(size * size);
  for (let i = 0; i < size * size; i++) if (isFunction[i]) kind[i] = KIND.info;
  for (let i = 0; i < size; i++) {
    kind[6 * size + i] = KIND.timing;
    kind[i * size + 6] = KIND.timing;
  }
  const box = (x0, y0, w, k) => {
    for (let y = y0; y < y0 + w; y++) for (let x = x0; x < x0 + w; x++) kind[y * size + x] = k;
  };
  const align = alignmentPositions(version);
  for (const ay of align) {
    for (const ax of align) {
      if ((ax === 6 && ay === 6) || (ax === 6 && ay === size - 7) || (ax === size - 7 && ay === 6)) continue;
      box(ax - 2, ay - 2, 5, KIND.alignment);
    }
  }
  box(0, 0, 7, KIND.finder);
  box(size - 7, 0, 7, KIND.finder);
  box(0, size - 7, 7, KIND.finder);
  return kind;
}

// Top-left corners of 7x7 finders / 5x5 alignment patterns in shown coordinates.
function patternBoxes(kind, size, k, w) {
  const boxes = [];
  for (let y = 0; y <= size - w; y++) {
    for (let x = 0; x <= size - w; x++) {
      const i = y * size + x;
      if (kind[i] !== k) continue;
      if ((x > 0 && kind[i - 1] === k) || (y > 0 && kind[i - size] === k)) continue;
      boxes.push({ x, y, size: w });
    }
  }
  return boxes;
}

/** Module kinds and pattern positions for a symbol shown turned `rotation` times clockwise. */
export function patternInfo(version, rotation = 0) {
  const size = symbolSize(version);
  const kind = rotateGrid(kindMap(version), size, rotation);
  return {
    kind,
    finders: patternBoxes(kind, size, KIND.finder, 7),
    alignments: patternBoxes(kind, size, KIND.alignment, 5),
  };
}

function resolveVersion(version, segment, ecl) {
  const min = fitVersion(segment, ecl, 1);
  if (version === undefined || version === null || version === 'auto') {
    return Math.max(DEFAULT_VERSION, Math.min(40, min + 2));
  }
  if (version < min) {
    throw new RangeError(`This text needs at least version ${min} at level ${ecl} (asked for ${version})`);
  }
  return version;
}

/**
 * Makes one picture QR code.
 *
 * @param {object} o
 * @param {string} o.text            What the code says (usually a URL).
 * @param {{width:number,height:number,data:Uint8Array|Uint8ClampedArray}} [o.image]  RGBA pixels
 *   for the picture drawn by the squares. Optional when a photo is given.
 * @param {object} [o.photo]         A photo in the middle: { image, size, shape, border, zoom, x, y,
 *   brightness, contrast, saturation, grayscale } (see placePhoto).
 * @param {object} [o.analysis]      Result of analyzeImage(), to reuse between calls.
 * @param {number|'auto'} [o.version=8]
 * @param {'L'|'M'|'Q'|'H'|'auto'} [o.ecl]  Default 'L' (most room for the picture), or 'auto'
 *   with a photo: the lowest level that covers the photo with room to spare.
 * @param {'outline'|'even'|'light'|'dense'} [o.noise='light']
 * @param {number|'auto'} [o.rotation='auto']  Quarter turns clockwise.
 * @param {number|'auto'} [o.mask='auto']
 * @param {'random'|'pad'} [o.fill='random']  Free bits nobody asked for: seeded noise, or standard padding (can show stripes).
 * @param {{x:number,y:number,dark:boolean}[]} [o.overrides]  Retouched modules (shown coordinates).
 * @param {number} [o.seed=1]
 * Image placement options (scale, offsetX, offsetY, background, tolerance, crop, threshold, invert)
 * are passed to analyzeImage().
 */
export function createArtQR(o) {
  const ecl = o.ecl ?? (o.photo ? 'auto' : 'L');
  if (ecl !== 'auto') return solveArt({ ...o, ecl });
  if (!o.photo) return solveArt({ ...o, ecl: 'L' });
  let last = null;
  let lastError = null;
  for (const level of EC_LEVELS) {
    let r;
    try {
      r = solveArt({ ...o, ecl: level });
    } catch (err) {
      // Long text may not fit a fixed version at the higher levels.
      if (!(err instanceof RangeError) || !last) throw err;
      lastError = err;
      break;
    }
    last = r;
    if (r.stats.photo.worst <= PHOTO_HEADROOM) return { ...r, eclChosen: 'auto' };
  }
  if (last.stats.photo.worst > 1) {
    throw new RangeError(`The photo hides too much of the code to read reliably${lastError ? ' at this version' : ', even at error correction H'}. Make it smaller.`);
  }
  return { ...last, eclChosen: 'auto' };
}

function blankAnalysis(size) {
  const n = size * size;
  return {
    size,
    segmented: false,
    background: 'none',
    threshold: 0.5,
    target: new Uint8Array(n),
    bgTarget: 0,
    figure: new Float32Array(n),
    conf: new Float32Array(n),
    L: new Float32Array(n).fill(1),
    rgb: new Uint8Array(n * 3).fill(255),
    palette: { dark: [26, 26, 26], light: [255, 255, 255] },
    placement: { left: 0, top: 0, width: 0, height: 0 },
    blank: true,
  };
}

function solveArt(o) {
  const {
    text, image, analysis: given, version: askedVersion, ecl, noise = 'light',
    rotation = 'auto', mask = 'auto', fill = 'random', overrides = [], seed = 1, mode = 'auto',
    photo: photoOptions, ...imageOptions
  } = o;
  if (typeof text !== 'string' || text.length === 0) throw new TypeError('text is required');
  checkEcLevel(ecl);
  if (!NOISE_STYLES.includes(noise)) throw new RangeError(`noise must be one of ${NOISE_STYLES.join(', ')}`);
  const segment = makeSegment(text, mode);
  const version = resolveVersion(askedVersion, segment, ecl);
  const size = symbolSize(version);
  let analysis;
  if (given && given.size === size) analysis = given;
  else if (!image && photoOptions) analysis = blankAnalysis(size);
  else analysis = analyzeImage(requireImage(image), { size, ...imageOptions });
  // A photo already laid out (result.photo) is reused as is.
  const photo = photoOptions ? (photoOptions.hidden && photoOptions.side ? photoOptions : placePhoto(photoOptions, size)) : null;
  const msg = messageBits(segment, version, ecl);
  const sys = buildSystem(version, ecl, msg);

  const rotations = rotation === 'auto' ? [0, 1, 2, 3] : [rotation & 3];
  const masks = mask === 'auto' ? [0, 1, 2, 3, 4, 5, 6, 7] : [mask];
  const candidates = [];
  const elims = new Map();
  for (const r of rotations) {
    const cons = buildConstraints(analysis, { rotation: r, noise, overrides, seed, photo });
    const elim = eliminate(sys, cons);
    elims.set(r, elim);
    for (const m of masks) candidates.push({ rotation: r, mask: m, score: elim.total ? elim.scores[m] / elim.total : 1 });
  }
  candidates.sort((a, b) => b.score - a.score);
  const finish = (cand) => {
    const sym = realize(sys, elims.get(cand.rotation), cand.mask, { fill, random: mulberry32(seed) });
    const mods = rotateGrid(sym.modules, size, cand.rotation);
    const budget = photo ? photoBudget(photo, mods, sys, (i) => rotateIndex(i, size, 4 - cand.rotation)) : null;
    return { cand, modules: mods, budget };
  };
  let pick = finish(candidates[0]);
  if (photo && pick.budget.worst > PHOTO_HEADROOM) {
    // The photo's misreads land in different error-correction blocks per rotation and mask.
    // Try the best mask of every rotation plus the next best overall; keep the best-scoring
    // one within the headroom, else the one whose busiest block is least loaded.
    const seen = new Set([candidates[0]]);
    const tries = [];
    for (const r of rotations) tries.push(candidates.find((c) => c.rotation === r));
    tries.push(...candidates.slice(1, 6));
    for (const cand of tries) {
      if (!cand || seen.has(cand)) continue;
      seen.add(cand);
      const alt = finish(cand);
      const altOk = alt.budget.worst <= PHOTO_HEADROOM;
      const pickOk = pick.budget.worst <= PHOTO_HEADROOM;
      if (altOk && pickOk ? alt.cand.score > pick.cand.score : alt.budget.worst < pick.budget.worst - 1e-9) pick = alt;
    }
  }
  const best = pick.cand;
  const elim = elims.get(best.rotation);
  const modules = pick.modules;
  const { kind, finders, alignments } = patternInfo(version, best.rotation);

  let figTotal = 0;
  let figHit = 0;
  for (let i = 0; i < size * size; i++) {
    if (analysis.figure[i] < 0.5 || (photo && photo.hidden[i])) continue;
    figTotal++;
    if (modules[i] === analysis.target[i]) figHit++;
  }
  const conflicts = overrides.filter((ov) => modules[ov.y * size + ov.x] !== (ov.dark ? 1 : 0));
  const freeBits = blockLayout(version, ecl).dataCodewords * 8 - msg.length;
  const stats = {
    fidelity: figTotal ? figHit / figTotal : 1,
    score: best.score,
    freeBits,
    controlledBits: elim.rank,
    messageBits: msg.length,
  };
  if (photo) stats.photo = pick.budget;

  return {
    text,
    version,
    ecl,
    mask: best.mask,
    rotation: best.rotation,
    noise,
    seed,
    size,
    modules,
    kind,
    finders,
    alignments,
    analysis,
    photo,
    stats,
    overrides,
    conflicts,
    candidates,
  };
}

/**
 * The same code solved again with another seed: same text, picture, photo, version, level,
 * rotation and mask, but the spare bits (the noise around the picture) come out different.
 * Works on encodeQR() results too.
 */
export function reseed(result, seed) {
  return createArtQR({
    text: result.text,
    analysis: result.analysis ?? blankAnalysis(result.size),
    version: result.version,
    ecl: result.ecl,
    rotation: result.rotation ?? 0,
    mask: result.mask,
    noise: result.noise ?? 'even',
    overrides: result.overrides ?? [],
    photo: result.photo ?? undefined,
    seed,
  });
}

/** One code per noise style from the same picture, for picking the one that looks best. */
export function createVariants(o) {
  const styles = o.styles || NOISE_STYLES;
  const { styles: _s, ...base } = o;
  // Settle the level and version once (ecl 'auto' with a photo), then share the analysis.
  const first = createArtQR({ ...base, noise: styles[0] });
  const shared = { ...base, ecl: first.ecl, version: first.version, analysis: first.analysis };
  return [first, ...styles.slice(1).map((noise) => createArtQR({ ...shared, noise }))];
}

function requireImage(image) {
  if (!image) throw new TypeError('image is required (an RGBA { width, height, data } object)');
  return image;
}
