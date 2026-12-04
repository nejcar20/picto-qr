// Moving codes: the squares change size and shape over time, the code never changes.
//
// Every frame draws exactly the same dark and light modules; only how each dark module is
// drawn (its scale and roundness) moves. Finder and alignment patterns stay still, data
// modules never shrink below MIN_SCALE of their cell, and the loop starts on a still frame
// that is held a little longer, because some cameras struggle with a code that never stops.

import { buildDrawing } from './drawing.js';
import { drawingToPixels } from './raster.js';
import { encodeGIF } from './gif.js';
import { KIND } from '../art/create.js';

export const MOTIONS = ['wave', 'pulse', 'morph', 'twinkle'];

const MIN_SCALE = 0.6;

// Raised-cosine bump: 1 at d = 0, falling to 0 at |d| >= w.
const bump = (d, w) => (Math.abs(d) >= w ? 0 : 0.5 + 0.5 * Math.cos((Math.PI * d) / w));

// Deterministic per-module phase for twinkle.
function hash01(x, y, seed) {
  let h = (Math.imul(x + 1, 73856093) ^ Math.imul(y + 1, 19349663) ^ Math.imul(seed + 1, 83492791)) >>> 0;
  h = Math.imul(h ^ (h >>> 15), 2246822507) >>> 0;
  h = Math.imul(h ^ (h >>> 13), 3266489909) >>> 0;
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

// motion(t) returns the per-module function for buildDrawing at loop time t (0..1).
// Phases are kept inside [w, 1 - w] so that t = 0 is a still frame.
function motionAt(name, size, t, { strength = 1, seed = 1 } = {}) {
  const depth = (1 - MIN_SCALE) * Math.min(1, Math.max(0, strength));
  const centre = (size - 1) / 2;
  const maxR = Math.hypot(centre, centre);
  switch (name) {
    case 'wave': {
      // A diagonal ripple from the top-left corner: squares dip and round off as it passes.
      const w = 0.14;
      return (x, y) => {
        const phase = w + (1 - 2 * w) * ((x + y) / (2 * (size - 1)));
        const b = bump(t - phase, w);
        return b ? { s: 1 - depth * b, m: b } : null;
      };
    }
    case 'pulse': {
      // A ring travelling out from the centre.
      const w = 0.12;
      return (x, y) => {
        const phase = w + (1 - 2 * w) * (Math.hypot(x - centre, y - centre) / maxR);
        const b = bump(t - phase, w);
        return b ? { s: 1 - depth * b, m: b } : null;
      };
    }
    case 'morph': {
      // Every square turns into a dot and back, sweeping across the code.
      return (x, y) => {
        const lag = 0.25 * ((x + y) / (2 * (size - 1)));
        const u = Math.min(1, Math.max(0, (t - lag) / 0.75));
        const m = 0.5 - 0.5 * Math.cos(2 * Math.PI * u);
        return m ? { s: 1 - 0.4 * depth * m, m } : null;
      };
    }
    case 'twinkle': {
      // Random squares briefly shrink to sparkling dots.
      const w = 0.07;
      return (x, y) => {
        const phase = w + (1 - 2 * w) * hash01(x, y, seed);
        const b = bump(t - phase, w);
        return b ? { s: 1 - depth * b, m: b } : null;
      };
    }
    default:
      throw new RangeError(`motion must be one of ${MOTIONS.join(', ')}`);
  }
}

/**
 * The frames of a moving code, as drawings (see buildDrawing).
 *
 * @param {object} result  From createArtQR() or encodeQR().
 * @param {object} [o]  Style options (see buildDrawing), plus:
 * @param {'wave'|'pulse'|'morph'|'twinkle'} [o.motion='wave']
 * @param {number} [o.frames=24]     Frames per loop.
 * @param {number} [o.duration=1800] Milliseconds of movement per loop.
 * @param {number} [o.hold=900]      Extra milliseconds on the still first frame.
 * @param {number} [o.strength=1]    0..1, how far squares shrink.
 * @returns {{ drawing: object, delay: number, t: number }[]}
 */
export function motionFrames(result, { motion = 'wave', frames = 24, duration = 1800, hold = 900, strength = 1, seed = 1, ...style } = {}) {
  if (!MOTIONS.includes(motion)) throw new RangeError(`motion must be one of ${MOTIONS.join(', ')}`);
  const count = Math.max(2, Math.min(120, Math.round(frames)));
  const step = duration / count;
  const out = [];
  for (let f = 0; f < count; f++) {
    const t = f / count;
    const move = motionAt(motion, result.size, t, { strength, seed });
    const fn = (x, y, kind) => (kind === KIND.data ? move(x, y) : null);
    out.push({ t, delay: f === 0 ? step + hold : step, drawing: buildDrawing(result, { ...style, motion: fn }) });
  }
  return out;
}

/** RGBA pixels of every frame, at `scale` pixels per module (default 8). */
export function motionPixels(result, { scale = 8, ...options } = {}) {
  return motionFrames(result, options).map((f) => ({ ...drawingToPixels(f.drawing, { scale }), delay: f.delay }));
}

/**
 * An animated GIF of the code (Uint8Array). Options as motionFrames(), plus scale
 * (pixels per module, default 8).
 */
export function toGIF(result, options = {}) {
  const frames = motionPixels(result, options);
  return encodeGIF(frames, { delays: frames.map((f) => f.delay) });
}
