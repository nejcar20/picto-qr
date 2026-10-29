// Regenerates the README images in docs/images. Run: npm run images
// Every code links to the playground, so the README's codes can be scanned for real.
import { mkdir, writeFile, rm } from 'node:fs/promises';
import { generate, generateVariants, toSVG, encodePNG } from '../src/node.js';
import { planet, rocket, mountains } from './pictures.js';

const dir = new URL('../docs/images/', import.meta.url);
await rm(dir, { recursive: true, force: true });
await mkdir(dir, { recursive: true });
const text = 'https://nejcar20.github.io/picto-qr/';

const save = async (name, data) => {
  await writeFile(new URL(name, dir), data);
  console.log(`docs/images/${name}`);
};

const check = (r, label) => {
  if (!r.verified.ok) throw new Error(`${label} does not read`);
  console.log(`  ${label}: v${r.version}-${r.ecl} ${r.noise}, match ${(r.stats.fidelity * 100).toFixed(1)}%, robust ${r.verified.robust}`);
};

// Gallery: picture -> code.
const gallery = [
  ['mountains', mountains, { version: 8 }, { shape: 'fluid' }],
  ['planet', planet, {}, { shape: 'fluid' }],
  ['rocket', rocket, { version: 8, threshold: 'silhouette' }, { shape: 'square' }],
];
for (const [name, draw, opts, style] of gallery) {
  await save(`${name}.png`, encodePNG(draw(240)));
  const r = await generate({ text, image: draw(400), ...opts }, style);
  check(r, name);
  await save(`${name}-code.svg`, toSVG(r, { ...style, pixelSize: 6 }));
}

// One code in several looks.
const looks = [
  ['mono-square', { colors: 'mono', shape: 'square' }],
  ['palette-rounded', { colors: 'palette', shape: 'rounded' }],
  ['picture-fluid', { colors: 'picture', shape: 'fluid' }],
  ['picture-dot', { colors: 'picture', shape: 'dot' }],
];
const base = await generate({ text, image: rocket(400), version: 8, threshold: 'silhouette' });
check(base, 'looks');
for (const [name, style] of looks) await save(`look-${name}.svg`, toSVG(base, { ...style, pixelSize: 5 }));

// The four noise styles.
const mono = { colors: 'mono', shape: 'square' };
for (const v of await generateVariants({ text, image: mountains(400), version: 8 }, mono)) {
  check(v, `noise ${v.noise}`);
  await save(`noise-${v.noise}.svg`, toSVG(v, { ...mono, pixelSize: 5 }));
}
