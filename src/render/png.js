// Minimal PNG writer with no dependencies (stored, uncompressed deflate), for embedding the
// photo in an SVG anywhere. Node callers get a compact JPEG instead (see node.js), and the
// browser can pass its own data URL as photoHref.

const CRC_TABLE = new Uint32Array(256).map((_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c;
});

function crc32(bytes, start, end) {
  let c = 0xffffffff;
  for (let i = start; i < end; i++) c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function adler32(bytes) {
  let a = 1;
  let b = 0;
  for (let i = 0; i < bytes.length; i++) {
    a = (a + bytes[i]) % 65521;
    b = (b + a) % 65521;
  }
  return ((b << 16) | a) >>> 0;
}

class Writer {
  constructor(size) {
    this.buf = new Uint8Array(size);
    this.pos = 0;
  }
  u8(v) { this.buf[this.pos++] = v; }
  u32(v) { this.u8(v >>> 24); this.u8((v >>> 16) & 255); this.u8((v >>> 8) & 255); this.u8(v & 255); }
  bytes(b) { this.buf.set(b, this.pos); this.pos += b.length; }
  chunk(type, body) {
    this.u32(body.length);
    const start = this.pos;
    for (let i = 0; i < 4; i++) this.u8(type.charCodeAt(i));
    this.bytes(body);
    this.u32(crc32(this.buf, start, this.pos));
  }
}

// Box-filters RGBA pixels down so the longest side is at most maxSide.
function shrink(img, maxSide) {
  const k = Math.ceil(Math.max(img.width, img.height) / maxSide);
  if (k <= 1) return img;
  const w = Math.ceil(img.width / k);
  const h = Math.ceil(img.height / k);
  const data = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const s = [0, 0, 0, 0];
      let n = 0;
      for (let dy = 0; dy < k && y * k + dy < img.height; dy++) {
        for (let dx = 0; dx < k && x * k + dx < img.width; dx++) {
          const o = ((y * k + dy) * img.width + x * k + dx) * 4;
          for (let c = 0; c < 4; c++) s[c] += img.data[o + c];
          n++;
        }
      }
      for (let c = 0; c < 4; c++) data[(y * w + x) * 4 + c] = s[c] / n;
    }
  }
  return { width: w, height: h, data };
}

/** Encodes RGB(A) pixels as an uncompressed RGB PNG (Uint8Array). */
export function encodeRawPNG(img) {
  const { width: w, height: h, data } = img;
  const raw = new Uint8Array((w * 3 + 1) * h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const o = (y * w + x) * 4;
      const t = y * (w * 3 + 1) + 1 + x * 3;
      raw[t] = data[o]; raw[t + 1] = data[o + 1]; raw[t + 2] = data[o + 2];
    }
  }
  // zlib stream of stored blocks (max 65535 bytes each).
  const blocks = Math.max(1, Math.ceil(raw.length / 65535));
  const z = new Uint8Array(2 + raw.length + blocks * 5 + 4);
  let p = 0;
  z[p++] = 0x78; z[p++] = 0x01;
  for (let b = 0; b < blocks; b++) {
    const start = b * 65535;
    const len = Math.min(65535, raw.length - start);
    z[p++] = b === blocks - 1 ? 1 : 0;
    z[p++] = len & 255; z[p++] = len >>> 8;
    z[p++] = ~len & 255; z[p++] = (~len >>> 8) & 255;
    z.set(raw.subarray(start, start + len), p);
    p += len;
  }
  const ad = adler32(raw);
  z[p++] = ad >>> 24; z[p++] = (ad >>> 16) & 255; z[p++] = (ad >>> 8) & 255; z[p++] = ad & 255;

  const ihdr = new Uint8Array(13);
  ihdr.set([w >>> 24, (w >>> 16) & 255, (w >>> 8) & 255, w & 255, h >>> 24, (h >>> 16) & 255, (h >>> 8) & 255, h & 255, 8, 2, 0, 0, 0]);
  const out = new Writer(8 + 25 + 12 + z.length + 12);
  out.bytes([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  out.chunk('IHDR', ihdr);
  out.chunk('IDAT', z);
  out.chunk('IEND', new Uint8Array(0));
  return out.buf;
}

export function base64(bytes) {
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  return btoa(s);
}

/** data: URL of pixels as a PNG, shrunk so the longest side is at most maxSide. */
export function pngDataURL(img, maxSide = 192) {
  return `data:image/png;base64,${base64(encodeRawPNG(shrink(img, maxSide)))}`;
}
