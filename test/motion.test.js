import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readBarcodes } from 'zxing-wasm/reader';
import { createArtQR, encodeQR, samplePicture, MOTIONS, motionFrames, toGIF, encodeGIF, buildDrawing, reseed } from '../src/index.js';
import { verifyMotion } from '../src/node.js';
import { decodeGIF, photoLike } from './helpers.js';

const TEXT = 'https://example.com/motion';
const art = createArtQR({ text: TEXT, image: samplePicture() });

test('every motion keeps every frame readable', async () => {
  for (const motion of MOTIONS) {
    const check = await verifyMotion(art, { motion, frames: 12 });
    assert.equal(check.ok, true, `${motion}: frames ${check.failed}`);
    assert.equal(check.frames, 12);
  }
});

test('the first frame is still and held longer', () => {
  const frames = motionFrames(art, { motion: 'wave', frames: 10, duration: 1000, hold: 500 });
  assert.equal(frames.length, 10);
  assert.equal(frames[0].delay, 600);
  assert.equal(frames[1].delay, 100);
  assert.deepEqual(frames[0].drawing.groups, buildDrawing(art, { motion: () => null }).groups);
});

test('moving squares stay inside their own cell', () => {
  for (const motion of MOTIONS) {
    for (const f of motionFrames(art, { motion, frames: 8 })) {
      for (const g of f.drawing.groups) {
        for (const p of g.prims) {
          if (p.outer) continue;
          const cx = Math.floor(p.x + p.w / 2);
          const cy = Math.floor(p.y + p.h / 2);
          assert.ok(p.x >= cx - 1e-9 && p.x + p.w <= cx + 1 + 1e-9 || p.w > 1, `${motion}`);
          assert.ok(p.y >= cy - 1e-9 && p.y + p.h <= cy + 1 + 1e-9 || p.h > 1, `${motion}`);
        }
      }
    }
  }
});

test('toGIF writes a valid GIF whose frames all decode', async () => {
  const gif = toGIF(art, { motion: 'pulse', frames: 8, scale: 5 });
  assert.equal(String.fromCharCode(...gif.subarray(0, 6)), 'GIF89a');
  assert.equal(gif[gif.length - 1], 0x3b);
  const frames = decodeGIF(gif);
  assert.equal(frames.length, 8);
  for (const f of frames) {
    const found = await readBarcodes({ ...f, colorSpace: 'srgb' }, { formats: ['QRCode'] });
    assert.equal(found[0]?.text, TEXT);
  }
});

test('GIF of a plain code and of a photo code', async () => {
  const plain = encodeQR(TEXT);
  const photo = createArtQR({ text: TEXT, photo: { image: photoLike(), size: 0.25 } });
  for (const r of [plain, photo]) {
    const frames = decodeGIF(toGIF(r, { motion: 'twinkle', frames: 6, scale: 5 }));
    const found = await readBarcodes({ ...frames[3], colorSpace: 'srgb' }, { formats: ['QRCode'] });
    assert.equal(found[0]?.text, TEXT);
  }
});

test('encodeGIF round-trips exact colours and many-colour frames', () => {
  const W = 40;
  const a = { width: W, height: W, data: new Uint8ClampedArray(W * W * 4) };
  for (let i = 0; i < W * W; i++) a.data.set([i % 256, (i * 7) % 256, (i * 13) % 256, 255], i * 4);
  const b = { width: W, height: W, data: a.data.slice() };
  b.data.set([1, 2, 3, 255], 0);
  const [fa, fb] = decodeGIF(encodeGIF([a, b], { delays: [50, 70] }));
  assert.equal(fa.delay, 50);
  assert.equal(fb.delay, 70);
  // > 255 colours: quantised, but close.
  let err = 0;
  for (let o = 0; o < a.data.length; o++) if ((o & 3) !== 3) err += Math.abs(fa.data[o] - a.data[o]);
  assert.ok(err / (W * W * 3) < 12, `mean error ${err / (W * W * 3)}`);
  const small = { width: 4, height: 4, data: new Uint8ClampedArray(64).fill(200) };
  assert.deepEqual([...decodeGIF(encodeGIF([small]))[0].data.subarray(0, 4)], [200, 200, 200, 255]);
});

test('unknown motion is rejected', () => {
  assert.throws(() => motionFrames(art, { motion: 'spin' }), /motion must be one of/);
});

test('bits: every frame is a different code with the same text and picture', async () => {
  const frames = motionFrames(art, { motion: 'bits', frames: 6 });
  assert.equal(frames.length, 6);
  assert.equal(frames[0].code, art);
  for (let f = 1; f < frames.length; f++) {
    const { code } = frames[f];
    assert.equal(code.text, TEXT);
    assert.equal(code.mask, art.mask);
    assert.equal(code.rotation, art.rotation);
    assert.equal(code.stats.fidelity, art.stats.fidelity);
    const changed = code.modules.reduce((n, v, i) => n + (v !== frames[f - 1].code.modules[i]), 0);
    assert.ok(changed > 20, `frame ${f} changed ${changed}`);
  }
  assert.ok(frames[1].delay > 200);
  const check = await verifyMotion(art, { motion: 'bits', frames: 6 });
  assert.equal(check.ok, true, `frames ${check.failed}`);
});

test('reseed works on plain codes and keeps a photo where it is', async () => {
  const plain = reseed(encodeQR(TEXT), 5);
  const found = await readBarcodes({ ...decodeGIF(toGIF(plain, { motion: 'bits', frames: 3, scale: 5 }))[2], colorSpace: 'srgb' }, { formats: ['QRCode'] });
  assert.equal(found[0]?.text, TEXT);
  const withPhoto = createArtQR({ text: TEXT, photo: { image: photoLike(), size: 0.25 } });
  const again = reseed(withPhoto, 9);
  assert.equal(again.photo, withPhoto.photo);
  assert.equal(again.ecl, withPhoto.ecl);
});
