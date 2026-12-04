// Animated GIF writer with no dependencies.
//
// One global palette (exact when the frames use 255 colours or fewer, else median cut),
// and every frame after the first stores only the rectangle that changed, with unchanged
// pixels transparent, so a code whose squares move a little stays small.

const TRANSPARENT = 255;

// Median cut over a weighted colour histogram, down to `max` colours.
function medianCut(colors, counts, max) {
  let boxes = [{ idx: colors.map((_, i) => i) }];
  const range = (box) => {
    const lo = [255, 255, 255];
    const hi = [0, 0, 0];
    for (const i of box.idx) {
      const c = colors[i];
      for (let k = 0; k < 3; k++) {
        const v = (c >>> (16 - 8 * k)) & 255;
        if (v < lo[k]) lo[k] = v;
        if (v > hi[k]) hi[k] = v;
      }
    }
    const spans = hi.map((h, k) => h - lo[k]);
    const axis = spans.indexOf(Math.max(...spans));
    return { axis, span: spans[axis] };
  };
  while (boxes.length < max) {
    let pick = -1;
    let best = 0;
    boxes.forEach((b, i) => {
      if (b.idx.length < 2) return;
      b.r ??= range(b);
      const w = b.idx.reduce((a, j) => a + counts[j], 0);
      const score = b.r.span * Math.sqrt(w);
      if (score > best) { best = score; pick = i; }
    });
    if (pick < 0) break;
    const b = boxes[pick];
    const shift = 16 - 8 * b.r.axis;
    b.idx.sort((p, q) => ((colors[p] >>> shift) & 255) - ((colors[q] >>> shift) & 255));
    const total = b.idx.reduce((a, j) => a + counts[j], 0);
    let acc = 0;
    let cut = 1;
    for (; cut < b.idx.length - 1; cut++) {
      acc += counts[b.idx[cut - 1]];
      if (acc >= total / 2) break;
    }
    boxes.splice(pick, 1, { idx: b.idx.slice(0, cut) }, { idx: b.idx.slice(cut) });
  }
  return boxes.map((b) => {
    let r = 0; let g = 0; let bl = 0; let w = 0;
    for (const i of b.idx) {
      const c = colors[i];
      const n = counts[i];
      r += ((c >>> 16) & 255) * n; g += ((c >>> 8) & 255) * n; bl += (c & 255) * n; w += n;
    }
    return (Math.round(r / w) << 16) | (Math.round(g / w) << 8) | Math.round(bl / w);
  });
}

function buildPalette(frames) {
  const hist = new Map();
  for (const f of frames) {
    const d = f.data;
    for (let o = 0; o < d.length; o += 4) {
      const c = (d[o] << 16) | (d[o + 1] << 8) | d[o + 2];
      hist.set(c, (hist.get(c) || 0) + 1);
    }
  }
  const colors = [...hist.keys()];
  const palette = colors.length <= 255 ? colors : medianCut(colors, colors.map((c) => hist.get(c)), 255);
  const lookup = new Map();
  for (const c of colors) {
    let best = 0;
    let bestD = Infinity;
    const r = (c >>> 16) & 255; const g = (c >>> 8) & 255; const b = c & 255;
    for (let i = 0; i < palette.length; i++) {
      const p = palette[i];
      const dr = r - ((p >>> 16) & 255); const dg = g - ((p >>> 8) & 255); const db = b - (p & 255);
      const dd = 2 * dr * dr + 4 * dg * dg + 3 * db * db;
      if (dd < bestD) { bestD = dd; best = i; if (dd === 0) break; }
    }
    lookup.set(c, best);
  }
  return { palette, lookup };
}

class ByteWriter {
  constructor() {
    this.buf = new Uint8Array(1 << 16);
    this.pos = 0;
  }
  grow(n) {
    if (this.pos + n <= this.buf.length) return;
    let size = this.buf.length * 2;
    while (size < this.pos + n) size *= 2;
    const next = new Uint8Array(size);
    next.set(this.buf.subarray(0, this.pos));
    this.buf = next;
  }
  u8(v) { this.grow(1); this.buf[this.pos++] = v; }
  u16(v) { this.u8(v & 255); this.u8((v >>> 8) & 255); }
  bytes(arr) { this.grow(arr.length); this.buf.set(arr, this.pos); this.pos += arr.length; }
  ascii(s) { for (let i = 0; i < s.length; i++) this.u8(s.charCodeAt(i)); }
  result() { return this.buf.slice(0, this.pos); }
}

// LZW-compresses palette indices into GIF image data sub-blocks.
function writeLZW(out, indices, minCodeSize) {
  const clear = 1 << minCodeSize;
  const eoi = clear + 1;
  let codeSize = minCodeSize + 1;
  let next = eoi + 1;
  let dict = new Map();
  const block = new Uint8Array(255);
  let blockLen = 0;
  let cur = 0;
  let shift = 0;
  const flushBlock = () => {
    if (!blockLen) return;
    out.u8(blockLen);
    out.bytes(block.subarray(0, blockLen));
    blockLen = 0;
  };
  const emit = (code) => {
    cur |= code << shift;
    shift += codeSize;
    while (shift >= 8) {
      block[blockLen++] = cur & 255;
      if (blockLen === 255) flushBlock();
      cur >>>= 8;
      shift -= 8;
    }
  };
  out.u8(minCodeSize);
  emit(clear);
  let prefix = indices[0];
  for (let i = 1; i < indices.length; i++) {
    const k = indices[i];
    const key = (prefix << 8) | k;
    const found = dict.get(key);
    if (found !== undefined) {
      prefix = found;
      continue;
    }
    emit(prefix);
    if (next === 4096) {
      emit(clear);
      next = eoi + 1;
      codeSize = minCodeSize + 1;
      dict = new Map();
    } else {
      if (next >= 1 << codeSize) codeSize++;
      dict.set(key, next++);
    }
    prefix = k;
  }
  emit(prefix);
  emit(eoi);
  if (shift > 0) {
    block[blockLen++] = cur & 255;
    if (blockLen === 255) flushBlock();
  }
  flushBlock();
  out.u8(0);
}

/**
 * Encodes RGBA frames (all the same size) as an animated GIF.
 * @param {{width:number,height:number,data:Uint8Array|Uint8ClampedArray}[]} frames
 * @param {object} [o]
 * @param {number[]|number} [o.delays=100]  Milliseconds per frame (GIF keeps 10 ms steps).
 * @param {number} [o.loop=0]  0 = forever.
 * @returns {Uint8Array}
 */
export function encodeGIF(frames, { delays = 100, loop = 0 } = {}) {
  if (!frames.length) throw new RangeError('encodeGIF needs at least one frame');
  const { width: W, height: H } = frames[0];
  const { palette, lookup } = buildPalette(frames);
  const out = new ByteWriter();
  out.ascii('GIF89a');
  out.u16(W);
  out.u16(H);
  out.u8(0xf7); // global colour table, 8 bits, 256 entries
  out.u8(0);
  out.u8(0);
  for (let i = 0; i < 256; i++) {
    const c = palette[i] ?? 0;
    out.u8((c >>> 16) & 255); out.u8((c >>> 8) & 255); out.u8(c & 255);
  }
  if (frames.length > 1) {
    out.u8(0x21); out.u8(0xff); out.u8(11);
    out.ascii('NETSCAPE2.0');
    out.u8(3); out.u8(1); out.u16(loop); out.u8(0);
  }

  let prev = null;
  frames.forEach((f, n) => {
    if (f.width !== W || f.height !== H) throw new RangeError('All GIF frames must be the same size');
    const idx = new Uint8Array(W * H);
    for (let p = 0, o = 0; p < W * H; p++, o += 4) idx[p] = lookup.get((f.data[o] << 16) | (f.data[o + 1] << 8) | f.data[o + 2]);

    // Changed rectangle versus the previous frame.
    let x0 = 0; let y0 = 0; let x1 = W; let y1 = H;
    if (prev) {
      x0 = W; y0 = H; x1 = 0; y1 = 0;
      for (let y = 0; y < H; y++) {
        for (let x = 0; x < W; x++) {
          if (idx[y * W + x] === prev[y * W + x]) continue;
          if (x < x0) x0 = x;
          if (y < y0) y0 = y;
          if (x + 1 > x1) x1 = x + 1;
          if (y + 1 > y1) y1 = y + 1;
        }
      }
      if (x1 <= x0) { x0 = 0; y0 = 0; x1 = 1; y1 = 1; }
    }
    const w = x1 - x0;
    const h = y1 - y0;
    const sub = new Uint8Array(w * h);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const p = (y + y0) * W + x + x0;
        sub[y * w + x] = prev && idx[p] === prev[p] ? TRANSPARENT : idx[p];
      }
    }

    const delay = Math.max(2, Math.round((Array.isArray(delays) ? delays[n] ?? delays[delays.length - 1] : delays) / 10));
    out.u8(0x21); out.u8(0xf9); out.u8(4);
    out.u8(prev ? 0x05 : 0x04); // disposal: leave in place; transparency after the first frame
    out.u16(delay);
    out.u8(TRANSPARENT);
    out.u8(0);

    out.u8(0x2c);
    out.u16(x0); out.u16(y0); out.u16(w); out.u16(h);
    out.u8(0);
    writeLZW(out, sub, 8);
    prev = idx;
  });
  out.u8(0x3b);
  return out.result();
}
