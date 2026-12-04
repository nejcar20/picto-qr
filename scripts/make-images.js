// Regenerates the README images in docs/images. Run: npm run images
// Every code links to the playground, so the README's codes can be scanned for real.
import { mkdir, writeFile, rm } from 'node:fs/promises';
import { generate, generateVariants, toSVG, toPNG, encodePNG, toGIF, verifyMotion } from '../src/node.js';
import { planet, rocket, mountains, sunset } from './pictures.js';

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
  ['mountains', mountains, {}, {}],
  ['planet', planet, {}, {}],
  ['rocket', rocket, {}, {}],
];
const heroCodes = [];
for (const [name, draw, opts, style] of gallery) {
  await save(`${name}.png`, encodePNG(draw(240)));
  const r = await generate({ text, image: draw(400), ...opts }, style);
  check(r, name);
  await save(`${name}-code.svg`, toSVG(r, { ...style, pixelSize: 6 }));
  heroCodes.push(toSVG(r, { ...style, width: 300 }));
}

// Banner for the top of the README: the three codes side by side.
const hero = heroCodes.map((svg, i) => svg.replace('<svg ', `<svg x="${i * 330}" y="0" `)).join('');
await save('hero.svg', `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 960 300" width="960" height="300">${hero}</svg>`);

// One code in several looks.
const looks = [
  ['mono-square', { colors: 'mono', shape: 'square' }],
  ['palette-rounded', { colors: 'palette', shape: 'rounded' }],
  ['picture-fluid', { colors: 'picture', shape: 'fluid' }],
  ['picture-dot', { colors: 'picture', shape: 'dot' }],
];
const base = await generate({ text, image: rocket(400) });
check(base, 'looks');
for (const [name, style] of looks) await save(`look-${name}.svg`, toSVG(base, { ...style, pixelSize: 5 }));

// The four noise styles.
const mono = { colors: 'mono', shape: 'square' };
for (const v of await generateVariants({ text, image: mountains(400) }, mono)) {
  check(v, `noise ${v.noise}`);
  await save(`noise-${v.noise}.svg`, toSVG(v, { ...mono, pixelSize: 5 }));
}

// A photo in the middle.
const photos = [
  ['photo-plain', { photo: { image: sunset(600), size: 0.3, shape: 'circle' } }, { colors: 'mono' }],
  ['photo-picture', { image: mountains(400), photo: { image: sunset(600), size: 0.24, shape: 'rounded' } }, {}],
  ['photo-square', { photo: { image: sunset(600), size: 0.34, shape: 'square', border: 1 } }, { shape: 'dot', colors: 'mono', dark: '#2a1f4f' }],
];
const photoCodes = {};
for (const [name, opts, style] of photos) {
  const r = await generate({ text, ...opts }, style);
  check(r, name);
  console.log(`    photo uses ${Math.round(r.stats.photo.worst * 100)}% of error correction`);
  photoCodes[name] = [r, style];
  await save(`${name}.svg`, toSVG(r, { ...style, pixelSize: 6 }));
}

// Moving codes. Every frame is decoded before the GIF is written.
const moving = [
  ['motion-wave', base, 'wave', {}],
  ['motion-pulse', photoCodes['photo-plain'][0], 'pulse', photoCodes['photo-plain'][1]],
  ['motion-morph', await generate({ text, image: mountains(400) }), 'morph', {}],
  ['motion-twinkle', await generate({ text, image: planet(400) }), 'twinkle', {}],
  ['motion-bits', base, 'bits', {}],
];
for (const [name, r, motion, style] of moving) {
  const m = await verifyMotion(r, { ...style, motion });
  if (!m.ok) throw new Error(`${name}: frames ${m.failed} do not read`);
  console.log(`  ${name}: all ${m.frames} frames read, robust ${m.robust}`);
  await save(`${name}.gif`, toGIF(r, { ...style, motion, scale: 5 }));
}
