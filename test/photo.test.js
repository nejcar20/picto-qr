import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createArtQR, createVariants, placePhoto, PHOTO_SHAPES, samplePicture, toSVG as coreToSVG } from '../src/index.js';
import { generate, toSVG } from '../src/node.js';
import { decodeBoth, photoLike } from './helpers.js';

const TEXT = 'https://example.com/photo';
const photo = photoLike();

test('a photo in the middle still reads, in every shape', async () => {
  for (const shape of PHOTO_SHAPES) {
    const r = createArtQR({ text: TEXT, photo: { image: photo, size: 0.3, shape } });
    assert.ok(r.stats.photo.hidden > 100, shape);
    assert.ok(r.stats.photo.worst < 1, `${shape}: ${r.stats.photo.worst}`);
    const { zxing } = await decodeBoth(r, {}, 8);
    assert.equal(zxing, TEXT, shape);
  }
});

test('ecl auto raises error correction only when the photo needs it', () => {
  const small = createArtQR({ text: TEXT, photo: { image: photo, size: 0.15 } });
  const big = createArtQR({ text: TEXT, photo: { image: photo, size: 0.45, shape: 'square' } });
  assert.equal(small.ecl, 'L');
  assert.notEqual(big.ecl, 'L');
  assert.ok(big.stats.photo.worst <= 1);
  // An explicit level is kept, and the budget is still reported.
  const fixed = createArtQR({ text: TEXT, ecl: 'Q', photo: { image: photo, size: 0.2 } });
  assert.equal(fixed.ecl, 'Q');
  assert.ok(fixed.stats.photo);
});

test('photo works together with a picture, and with the decoder check', async () => {
  const r = await generate({ text: TEXT, image: samplePicture(), photo: { image: photo, size: 0.22 } });
  assert.equal(r.verified.ok, true);
  const variants = createVariants({ text: TEXT, image: samplePicture(), photo: { image: photo, size: 0.22 } });
  assert.equal(new Set(variants.map((v) => v.ecl)).size, 1);
});

test('placePhoto centres an odd-sized photo and hides a symmetric hole', () => {
  const p = placePhoto({ image: photo, size: 0.3, border: 1 }, 49);
  assert.equal(p.side % 2, 1);
  assert.equal(p.hole, p.side + 2);
  assert.equal(p.x * 2 + p.side, 49);
  for (let y = 0; y < 49; y++) for (let x = 0; x < 49; x++) {
    assert.equal(p.hidden[y * 49 + x], p.hidden[(48 - y) * 49 + (48 - x)]);
  }
});

test('photo framing options change the pixels', () => {
  const a = placePhoto({ image: photo }, 49).pixels.data;
  const b = placePhoto({ image: photo, zoom: 2, x: 0.3 }, 49).pixels.data;
  const g = placePhoto({ image: photo, grayscale: true }, 49).pixels.data;
  assert.notDeepEqual(a, b);
  for (let o = 0; o < g.length; o += 4 * 97) assert.ok(Math.abs(g[o] - g[o + 1]) <= 1 && Math.abs(g[o + 1] - g[o + 2]) <= 1);
});

test('retouching under the photo is ignored', () => {
  const base = { text: TEXT, photo: { image: photo, size: 0.3 } };
  const r = createArtQR({ ...base, overrides: [{ x: 23, y: 22, dark: true }] });
  assert.deepEqual(r.modules, createArtQR(base).modules);
});

test('SVG embeds the photo, clipped to its shape', () => {
  const r = createArtQR({ text: TEXT, photo: { image: photo, shape: 'circle' } });
  const svg = toSVG(r);
  assert.match(svg, /<clipPath id="pq-photo-\d+">/);
  assert.match(svg, /<image href="data:image\/jpeg;base64,/);
  const plain = coreToSVG(r);
  assert.match(plain, /<image href="data:image\/png;base64,/);
  assert.match(coreToSVG(r, { photoHref: 'me.jpg' }), /<image href="me.jpg"/);
});

test('a photo needs an image', () => {
  assert.throws(() => createArtQR({ text: TEXT, photo: { size: 0.3 } }), /photo needs an image/);
  assert.throws(() => createArtQR({ text: TEXT, photo: { image: photo, shape: 'star' } }), /photo.shape/);
});
