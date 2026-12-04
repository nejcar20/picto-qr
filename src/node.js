// Node helpers: read images, write PNG, check codes with a real decoder.

import { readFile } from 'node:fs/promises';
import { deflateSync } from 'node:zlib';
import jpeg from 'jpeg-js';
import { createArtQR, createVariants, rasterize, toSVG as coreToSVG, motionFrames, drawingToPixels } from './index.js';

export * from './index.js';

/** The code's photo as a JPEG data: URL (what toSVG embeds in Node). */
export function photoDataURL(result, quality = 88) {
  const px = result.photo?.pixels;
  if (!px) return null;
  const { data } = jpeg.encode({ width: px.width, height: px.height, data: Buffer.from(px.data.buffer, px.data.byteOffset, px.data.length) }, quality);
  return `data:image/jpeg;base64,${data.toString('base64')}`;
}

/** toSVG with the photo embedded as a compact JPEG. */
export function toSVG(result, options = {}) {
  const photoHref = options.photoHref ?? result.photo?.href ?? photoDataURL(result) ?? undefined;
  return coreToSVG(result, { ...options, photoHref });
}

/** Reads a PNG or JPEG (path, Buffer or Uint8Array) into { width, height, data }. */
export async function loadImage(input) {
  const buf = typeof input === 'string' ? await readFile(input) : Buffer.from(input);
  if (buf[0] === 0x89 && buf[1] === 0x50) {
    const { PNG } = await import('pngjs');
    const png = PNG.sync.read(buf);
    return { width: png.width, height: png.height, data: new Uint8ClampedArray(png.data.buffer, png.data.byteOffset, png.data.length) };
  }
  if (buf[0] === 0xff && buf[1] === 0xd8) {
    const jpeg = (await import('jpeg-js')).default;
    const img = jpeg.decode(buf, { useTArray: true, formatAsRGBA: true, maxMemoryUsageInMB: 1024 });
    return { width: img.width, height: img.height, data: new Uint8ClampedArray(img.data.buffer) };
  }
  // Anything else (WebP, GIF, AVIF, ...) if sharp happens to be installed.
  try {
    const sharp = (await import('sharp')).default;
    const { data, info } = await sharp(buf).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    return { width: info.width, height: info.height, data: new Uint8ClampedArray(data.buffer, data.byteOffset, data.length) };
  } catch {
    throw new Error('Unsupported image format: use PNG or JPEG, or install "sharp" for other formats');
  }
}

const CRC_TABLE = new Uint32Array(256).map((_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c;
});

function crc32(buf) {
  let c = 0xffffffff;
  for (const b of buf) c = CRC_TABLE[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type, body) {
  const out = Buffer.alloc(12 + body.length);
  out.writeUInt32BE(body.length, 0);
  out.write(type, 4, 'ascii');
  body.copy(out, 8);
  out.writeUInt32BE(crc32(out.subarray(4, 8 + body.length)), 8 + body.length);
  return out;
}

/** Encodes RGBA pixels as a PNG Buffer. */
export function encodePNG({ width, height, data }) {
  const raw = Buffer.alloc((width * 4 + 1) * height);
  for (let y = 0; y < height; y++) {
    raw[y * (width * 4 + 1)] = 0;
    Buffer.from(data.buffer, data.byteOffset + y * width * 4, width * 4).copy(raw, y * (width * 4 + 1) + 1);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

/** PNG Buffer of a code. Options as toSVG(), plus scale (pixels per module, default 16). */
export function toPNG(result, options = {}) {
  return encodePNG(rasterize(result, { scale: 16, ...options }));
}

let zxing = null;
async function decodePixels(img) {
  zxing ??= import('zxing-wasm/reader').catch(() => false);
  const z = await zxing;
  if (z) {
    const found = await z.readBarcodes({ ...img, colorSpace: 'srgb' }, { formats: ['QRCode'], tryHarder: true });
    return found[0]?.text ?? null;
  }
  const jsQR = (await import('jsqr')).default;
  return jsQR(img.data, img.width, img.height)?.data ?? null;
}

// Cheap camera stand-in: few pixels per module, then a 3x3 box blur.
function degrade(img) {
  const { width: W, data } = img;
  const out = new Uint8ClampedArray(data.length);
  for (let y = 0; y < W; y++) {
    for (let x = 0; x < W; x++) {
      for (let c = 0; c < 4; c++) {
        let s = 0;
        let n = 0;
        for (let dy = -1; dy <= 1; dy++) {
          for (let dx = -1; dx <= 1; dx++) {
            const xx = x + dx;
            const yy = y + dy;
            if (xx < 0 || yy < 0 || xx >= W || yy >= W) continue;
            s += data[(yy * W + xx) * 4 + c];
            n++;
          }
        }
        out[(y * W + x) * 4 + c] = s / n;
      }
    }
  }
  return { width: W, height: W, data: out };
}

/**
 * Decodes the rendered code and checks it says result.text.
 * Uses ZXing (zxing-wasm) when available, else jsQR.
 * Returns { ok, text, robust }: robust = still reads at 3 px/module with blur.
 */
export async function verify(result, renderOptions = {}) {
  const crisp = rasterize(result, { ...renderOptions, scale: 8 });
  const text = await decodePixels(crisp);
  const ok = text === result.text;
  let robust = false;
  if (ok) robust = (await decodePixels(degrade(rasterize(result, { ...renderOptions, scale: 3 })))) === result.text;
  return { ok, text, robust };
}

/**
 * createArtQR, then verify with a decoder. If the best candidate does not read, tries the
 * next best rotation/mask (up to `attempts`). Resolves with the result plus `verified`.
 */
export async function generate(options, renderOptions = {}, { attempts = 6 } = {}) {
  let result = createArtQR(options);
  const tried = [];
  for (const cand of result.candidates.slice(0, attempts)) {
    const r = tried.length === 0 ? result : createArtQR({ ...options, analysis: result.analysis, rotation: cand.rotation, mask: cand.mask });
    const check = await verify(r, renderOptions);
    tried.push({ rotation: r.rotation, mask: r.mask, ...check });
    if (check.ok) return { ...r, verified: check };
  }
  return { ...result, verified: { ok: false, text: null, robust: false }, tried };
}

/** createVariants with a decoder check on each. */
export async function generateVariants(options, renderOptions = {}) {
  const variants = createVariants(options);
  return Promise.all(variants.map(async (v) => ({ ...v, verified: await verify(v, renderOptions) })));
}

/**
 * Decodes every frame of a moving code (see motionFrames), crisp and at camera-like low
 * resolution. Returns { ok, robust, frames, failed: [frame numbers] }.
 */
export async function verifyMotion(result, options = {}) {
  const frames = motionFrames(result, options);
  const failed = [];
  let robust = true;
  for (let n = 0; n < frames.length; n++) {
    // For 'bits', frames are different codes: each must still say result.text.
    const text = await decodePixels(drawingToPixels(frames[n].drawing, { scale: 6 }));
    if (text !== result.text) {
      failed.push(n);
      robust = false;
      continue;
    }
    if (robust && (await decodePixels(degrade(drawingToPixels(frames[n].drawing, { scale: 3 })))) !== result.text) robust = false;
  }
  return { ok: failed.length === 0, robust, frames: frames.length, failed };
}

