import { test } from 'node:test';
import assert from 'node:assert/strict';
import { encodeQR, readSymbol } from '../src/index.js';
import { blockLayout } from '../src/qr/tables.js';
import { decodeBoth } from './helpers.js';

test('data capacities match the standard', () => {
  // Data codewords for a few well-known version/level pairs.
  const known = { '1L': 19, '1H': 9, '5Q': 62, '10M': 216, '10L': 274, '20H': 385, '40L': 2956, '40H': 1276 };
  for (const [key, cw] of Object.entries(known)) {
    const v = Number(key.slice(0, -1));
    assert.equal(blockLayout(v, key.slice(-1)).dataCodewords, cw, key);
  }
});

test('plain codes decode for every version and level', async () => {
  for (let v = 1; v <= 40; v++) {
    for (const ecl of ['L', 'M', 'Q', 'H']) {
      const text = `v${v}${ecl}:` + 'abc'.repeat(v);
      const r = encodeQR(text, { ecl, version: v });
      const read = readSymbol(r.modules, r.size);
      assert.equal(read.ecl, ecl);
      assert.ok(read.eccOk, `ECC v${v}-${ecl}`);
      const { zxing } = await decodeBoth(r, { shape: 'square', margin: 4 }, 3);
      assert.equal(zxing, text, `decode v${v}-${ecl}`);
    }
  }
});

test('all segment modes round-trip', async () => {
  for (const text of ['0123456789012', 'HELLO WORLD $%*+-./:', 'https://example.com/ünïcode?q=1']) {
    const r = encodeQR(text);
    const { zxing, jsqr } = await decodeBoth(r);
    assert.equal(zxing, text);
    assert.equal(jsqr, text);
  }
});
