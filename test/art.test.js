import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createArtQR, createVariants, readSymbol, samplePicture, NOISE_STYLES, KIND } from '../src/index.js';
import { rotateGrid, rotateIndex } from '../src/art/plan.js';
import { buildSystem } from '../src/art/solver.js';
import { messageBits } from '../src/qr/encode.js';
import { makeSegment } from '../src/qr/segments.js';
import { generate } from '../src/node.js';
import { decodeBoth, blobPicture } from './helpers.js';

const TEXT = 'https://example.com/picture-qr';

test('every noise style yields a valid code that matches the picture', async () => {
  const variants = createVariants({ text: TEXT, image: samplePicture() });
  assert.deepEqual(variants.map((v) => v.noise), NOISE_STYLES);
  for (const v of variants) {
    const { zxing, jsqr } = await decodeBoth(v);
    assert.equal(zxing, TEXT, `${v.noise} zxing`);
    assert.equal(jsqr, TEXT, `${v.noise} jsQR`);
    assert.ok(v.stats.fidelity > 0.85, `${v.noise} fidelity ${v.stats.fidelity}`);
    // Unrotate and check the raw symbol: format, ECC and the message are all standard.
    const read = readSymbol(rotateGrid(v.modules, v.size, 4 - v.rotation), v.size);
    assert.ok(read.eccOk);
    assert.equal(read.mask, v.mask);
  }
});

test('works across versions, levels and rotations', async () => {
  const image = blobPicture();
  for (const [version, ecl] of [[4, 'L'], [7, 'M'], [10, 'Q'], [15, 'H'], [20, 'L']]) {
    for (const rotation of [0, 1, 2, 3]) {
      const r = createArtQR({ text: TEXT, image, version, ecl, rotation });
      assert.equal(r.rotation, rotation);
      assert.equal((await decodeBoth(r, {}, 4)).zxing, TEXT, `v${version}-${ecl} r${rotation}`);
    }
  }
});

test('same seed, same code; different seed, different noise', () => {
  const image = blobPicture();
  const a = createArtQR({ text: TEXT, image, seed: 3 });
  const b = createArtQR({ text: TEXT, image, seed: 3 });
  const c = createArtQR({ text: TEXT, image, seed: 4, rotation: a.rotation, mask: a.mask });
  assert.deepEqual(a.modules, b.modules);
  assert.notDeepEqual(a.modules, c.modules);
});

// Whether a shown module carries a free bit (not the message itself, not a pattern).
function controllable(r) {
  const sys = buildSystem(r.version, r.ecl, messageBits(makeSegment(r.text), r.version, r.ecl));
  return (x, y) => {
    const i = rotateIndex(y * r.size + x, r.size, 4 - r.rotation);
    const b = sys.blocks[sys.modBlock[i]];
    return !!b && (sys.modPos[i] >= b.dataLen * 8 || sys.modPos[i] >= b.firstFree);
  };
}

test('retouched modules are honoured', async () => {
  const image = blobPicture();
  const base = createArtQR({ text: TEXT, image });
  const free = controllable(base);
  const flips = [];
  let fixed = null;
  for (let i = 0; i < base.size * base.size; i += 37) {
    const x = i % base.size;
    const y = Math.floor(i / base.size);
    if (base.kind[i] !== KIND.data) continue;
    const flip = { x, y, dark: base.modules[i] === 0 };
    if (free(x, y)) { if (flips.length < 6) flips.push(flip); }
    else fixed ??= flip;
  }
  const r = createArtQR({ text: TEXT, image, rotation: base.rotation, mask: base.mask, overrides: [...flips, fixed] });
  for (const f of flips) assert.equal(r.modules[f.y * r.size + f.x], f.dark ? 1 : 0);
  // A module that holds the message itself can't be flipped, and is reported.
  assert.deepEqual(r.conflicts, [fixed]);
  assert.equal((await decodeBoth(r)).zxing, TEXT);
});

test('photo without a plain background still works', async () => {
  const size = 200;
  const data = new Uint8ClampedArray(size * size * 4);
  for (let i = 0; i < size * size; i++) {
    const x = i % size;
    const y = Math.floor(i / size);
    const v = 128 + 100 * Math.sin(x / 13) * Math.cos(y / 17);
    data.set([v, v * 0.8, 255 - v, 255], i * 4);
  }
  const r = await generate({ text: TEXT, image: { width: size, height: size, data } });
  assert.equal(r.analysis.segmented, false);
  assert.ok(r.verified.ok);
});

test('transparent PNG-style input uses alpha as the background', () => {
  const size = 120;
  const data = new Uint8ClampedArray(size * size * 4);
  for (let i = 0; i < size * size; i++) {
    const x = i % size;
    const y = Math.floor(i / size);
    if (Math.hypot(x - 60, y - 60) < 40) data.set([20, 20, 20, 255], i * 4);
  }
  const r = createArtQR({ text: TEXT, image: { width: size, height: size, data } });
  assert.equal(r.analysis.background, 'alpha');
  assert.ok(r.stats.fidelity > 0.85, `fidelity ${r.stats.fidelity}`);
});

test('helpful errors', () => {
  assert.throws(() => createArtQR({ text: '', image: blobPicture() }), /text is required/);
  assert.throws(() => createArtQR({ text: TEXT }), /image is required/);
  assert.throws(() => createArtQR({ text: 'x'.repeat(300), image: blobPicture(), version: 5 }), /at least version/);
  assert.throws(() => createArtQR({ text: TEXT, image: blobPicture(), noise: 'loud' }), /noise must be/);
});
