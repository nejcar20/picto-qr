import { readBarcodes } from 'zxing-wasm/reader';
import jsQR from 'jsqr';
import { rasterize } from '../src/index.js';

export async function decodeBoth(result, style = {}, scale = 6) {
  const img = rasterize(result, { ...style, scale });
  const z = await readBarcodes({ ...img, colorSpace: 'srgb' }, { formats: ['QRCode'] });
  const j = jsQR(img.data, img.width, img.height);
  return { zxing: z[0]?.text ?? null, jsqr: j?.data ?? null };
}

// A dark blob with a light hole, on a light background.
export function blobPicture(size = 240) {
  const data = new Uint8ClampedArray(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const o = (y * size + x) * 4;
      const d = Math.hypot(x - size / 2, y - size * 0.55);
      const hole = Math.hypot(x - size * 0.42, y - size * 0.45) < size * 0.07;
      const c = d < size * 0.33 && !hole ? [30, 40, 60] : [245, 242, 235];
      data.set([...c, 255], o);
    }
  }
  return { width: size, height: size, data };
}

// A photo-like test image: soft gradients, a face-ish shape and fine noise.
export function photoLike(w = 320, h = 240) {
  const data = new Uint8ClampedArray(w * h * 4);
  let seed = 7;
  const rand = () => ((seed = (seed * 1103515245 + 12345) >>> 0) / 4294967296);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const o = (y * w + x) * 4;
      const sky = [90 + (y / h) * 120, 120 + (x / w) * 60, 170 - (y / h) * 60];
      const face = Math.hypot((x - w * 0.5) / 0.8, y - h * 0.45) < h * 0.28;
      const body = y > h * 0.7 && Math.abs(x - w * 0.5) < w * 0.3;
      const c = face ? [225, 180, 150] : body ? [40, 50, 80] : sky;
      const n = (rand() - 0.5) * 30;
      data.set([c[0] + n, c[1] + n, c[2] + n, 255], o);
    }
  }
  return { width: w, height: h, data };
}

// Minimal GIF decoder for tests: returns every frame composited to full RGBA.
export function decodeGIF(bytes) {
  let p = 0;
  const u8 = () => bytes[p++];
  const u16 = () => bytes[p++] | (bytes[p++] << 8);
  const sig = String.fromCharCode(...bytes.subarray(0, 6));
  if (sig !== 'GIF89a' && sig !== 'GIF87a') throw new Error('not a GIF');
  p = 6;
  const W = u16();
  const H = u16();
  const flags = u8();
  p += 2;
  let gct = null;
  if (flags & 0x80) {
    const n = 2 << (flags & 7);
    gct = bytes.subarray(p, p + n * 3);
    p += n * 3;
  }
  const canvas = new Uint8ClampedArray(W * H * 4);
  const frames = [];
  let transparent = -1;
  let delay = 0;
  for (;;) {
    const b = u8();
    if (b === 0x3b) break;
    if (b === 0x21) {
      const label = u8();
      if (label === 0xf9) {
        u8();
        const f = u8();
        delay = u16() * 10;
        const t = u8();
        transparent = f & 1 ? t : -1;
        u8();
      } else {
        for (let len = u8(); len; len = u8()) p += len;
      }
      continue;
    }
    if (b !== 0x2c) throw new Error(`bad block 0x${b.toString(16)} at ${p - 1}`);
    const x0 = u16(); const y0 = u16(); const w = u16(); const h = u16();
    const lflags = u8();
    let ct = gct;
    if (lflags & 0x80) {
      const n = 2 << (lflags & 7);
      ct = bytes.subarray(p, p + n * 3);
      p += n * 3;
    }
    const min = u8();
    const chunks = [];
    for (let len = u8(); len; len = u8()) { chunks.push(bytes.subarray(p, p + len)); p += len; }
    const data = new Uint8Array(chunks.reduce((a, c) => a + c.length, 0));
    let off = 0;
    for (const c of chunks) { data.set(c, off); off += c.length; }
    // LZW decode
    const clear = 1 << min;
    const eoi = clear + 1;
    const out = new Uint8Array(w * h);
    let o = 0;
    let size = min + 1;
    let dict = [];
    const reset = () => {
      dict = [];
      for (let i = 0; i < clear; i++) dict[i] = [i];
      dict[clear] = []; dict[eoi] = [];
      size = min + 1;
    };
    reset();
    let prev = null;
    let bit = 0;
    for (;;) {
      let code = 0;
      for (let i = 0; i < size; i++, bit++) code |= ((data[bit >> 3] >> (bit & 7)) & 1) << i;
      if (code === clear) { reset(); prev = null; continue; }
      if (code === eoi || bit > data.length * 8) break;
      let entry;
      if (code < dict.length) entry = dict[code];
      else if (code === dict.length && prev) entry = [...prev, prev[0]];
      else throw new Error('bad LZW code');
      for (const v of entry) if (o < out.length) out[o++] = v;
      if (prev) {
        dict.push([...prev, entry[0]]);
        if (dict.length === 1 << size && size < 12) size++;
      }
      prev = entry;
    }
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const v = out[y * w + x];
        if (v === transparent) continue;
        const q = ((y + y0) * W + x + x0) * 4;
        canvas[q] = ct[v * 3]; canvas[q + 1] = ct[v * 3 + 1]; canvas[q + 2] = ct[v * 3 + 2]; canvas[q + 3] = 255;
      }
    }
    frames.push({ width: W, height: H, data: canvas.slice(), delay });
  }
  return frames;
}
