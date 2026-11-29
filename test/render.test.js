import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PNG } from 'pngjs';
import { createArtQR, encodeQR, toSVG, samplePicture, COLOR_MODES, SHAPES } from '../src/index.js';
import { toPNG, loadImage, encodePNG } from '../src/node.js';
import { decodeBoth } from './helpers.js';

const TEXT = 'https://example.com/render';
const art = createArtQR({ text: TEXT, image: samplePicture() });

test('every colour mode and shape renders and still reads', async () => {
  for (const colors of COLOR_MODES) {
    for (const shape of SHAPES) {
      const style = { colors, shape };
      const svg = toSVG(art, style);
      assert.match(svg, /^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg" viewBox="0 0 69 69"/);
      assert.ok(svg.endsWith('</svg>'));
      const { zxing } = await decodeBoth(art, style, 8);
      assert.equal(zxing, TEXT, `${colors}/${shape}`);
    }
  }
});

test('SVG has one path per colour', () => {
  const svg = toSVG(art, { colors: 'picture' });
  const fills = [...svg.matchAll(/<path fill="(#[0-9a-f]{6})"/g)].map((m) => m[1]);
  assert.equal(new Set(fills).size, fills.length);
  assert.ok(fills.length > 2);
  assert.equal([...toSVG(art, { colors: 'mono' }).matchAll(/<path /g)].length, 1);
});

test('custom colours and margin are applied', () => {
  const svg = toSVG(art, { colors: 'mono', dark: '#112233', light: '#ffeedd', margin: 1 });
  assert.match(svg, /viewBox="0 0 67 67"/);
  assert.match(svg, /fill="#ffeedd"/);
  assert.match(svg, /<path fill="#112233"/);
});

test('PNG output is a valid PNG of the expected size', async () => {
  const buf = toPNG(art, { scale: 4 });
  const png = PNG.sync.read(buf);
  assert.equal(png.width, 69 * 4);
  const back = await loadImage(buf);
  assert.equal(back.width, png.width);
  // Our encoder and pngjs agree pixel for pixel.
  const again = encodePNG(back);
  assert.deepEqual(PNG.sync.read(again).data, png.data);
});

test('plain codes take styles too', async () => {
  const plain = encodeQR(TEXT, { ecl: 'Q' });
  for (const shape of SHAPES) assert.equal((await decodeBoth(plain, { shape }, 8)).zxing, TEXT);
});
