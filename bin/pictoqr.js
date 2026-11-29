#!/usr/bin/env node
import { parseArgs } from 'node:util';
import { writeFile, mkdir } from 'node:fs/promises';
import path from 'node:path';
import { loadImage, generate, generateVariants, createArtQR, createVariants, toSVG, toPNG, encodeQR, samplePicture } from '../src/node.js';

const HELP = `pictoqr: picture QR codes

Usage
  pictoqr <text> -i picture.png [-o code.svg] [options]
  pictoqr variants <text> -i picture.png [-d out-dir] [options]
  pictoqr plain <text> [-o code.svg] [style options]
  pictoqr serve [--port 5173]

Picture
  -i, --image <file>       PNG or JPEG (other formats if "sharp" is installed)
      --sample             use the built-in sample picture instead
      --scale <0..1>       how much of the code the picture covers (default 1)
      --offset-x <n>       shift picture, fraction of code width (default 0)
      --offset-y <n>
      --threshold <v>      auto | silhouette | 0..1 (OKLab lightness cut)
      --invert             swap dark and light
      --background <v>     auto | none | #hex  (picture background to ignore)

Code
      --version <n>        QR version 1..40 (default 8 = 49x49; bigger = finer picture, harder to scan)
      --ecl <L|M|Q|H>      error correction (default L = most room for the picture)
      --noise <style>      outline | even | light | dense (default light)
      --rotation <n>       0..3 quarter turns (default: best)
      --mask <n>           0..7 (default: best)
      --seed <n>           noise seed (default 1)

Style
      --colors <mode>      mono | palette | picture (default picture)
      --shape <shape>      square | rounded | dot | fluid (default fluid)
      --dark <#hex>        --light <#hex>   override colours
      --margin <n>         quiet zone in modules (default 2)
      --px <n>             pixels per module for PNG / SVG size (default 16)

Output
  -o, --out <file>         .svg or .png (default code.svg)
  -d, --out-dir <dir>      for "variants" (default .)
      --no-verify          skip the decoder check
      --json               print details as JSON
`;

const { values: o, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    image: { type: 'string', short: 'i' },
    sample: { type: 'boolean' },
    out: { type: 'string', short: 'o' },
    'out-dir': { type: 'string', short: 'd' },
    scale: { type: 'string' },
    'offset-x': { type: 'string' },
    'offset-y': { type: 'string' },
    threshold: { type: 'string' },
    invert: { type: 'boolean' },
    background: { type: 'string' },
    version: { type: 'string' },
    ecl: { type: 'string' },
    noise: { type: 'string' },
    rotation: { type: 'string' },
    mask: { type: 'string' },
    seed: { type: 'string' },
    colors: { type: 'string' },
    shape: { type: 'string' },
    dark: { type: 'string' },
    light: { type: 'string' },
    margin: { type: 'string' },
    px: { type: 'string' },
    'no-verify': { type: 'boolean' },
    json: { type: 'boolean' },
    port: { type: 'string' },
    help: { type: 'boolean', short: 'h' },
  },
});

const num = (v) => (v === undefined ? undefined : Number(v));
const fail = (msg) => {
  console.error(`pictoqr: ${msg}`);
  process.exit(1);
};

async function main() {
  if (o.help || positionals.length === 0) {
    console.log(HELP);
    return;
  }
  let [command, ...rest] = positionals;
  if (!['variants', 'plain', 'serve'].includes(command)) {
    rest = [command, ...rest];
    command = 'make';
  }

  if (command === 'serve') {
    const { startServer } = await import('../src/server.js');
    const { url } = await startServer({ port: num(o.port) ?? 5173 });
    console.log(`pictoqr web UI: ${url}`);
    return;
  }

  const text = rest.join(' ');
  if (!text) fail('give the text or link to encode');

  const style = {
    colors: o.colors ?? 'picture',
    shape: o.shape ?? 'fluid',
    dark: o.dark,
    light: o.light,
    margin: num(o.margin) ?? 2,
  };
  const px = num(o.px) ?? 16;

  const write = async (file, result) => {
    const out = file.toLowerCase().endsWith('.png') ? toPNG(result, { ...style, scale: px }) : toSVG(result, { ...style, pixelSize: px });
    await writeFile(file, out);
  };

  if (command === 'plain') {
    const result = encodeQR(text, { ecl: o.ecl ?? 'M', version: o.version ? num(o.version) : 'auto' });
    const file = o.out ?? 'code.svg';
    await write(file, result);
    console.log(`${file}: version ${result.version}-${result.ecl}, mask ${result.mask}`);
    return;
  }

  if (!o.image && !o.sample) fail('give a picture with -i <file> (or --sample)');
  const image = o.sample ? samplePicture() : await loadImage(o.image);
  const threshold = o.threshold === undefined || o.threshold === 'auto' ? 'auto' : o.threshold === 'silhouette' ? 'silhouette' : num(o.threshold);
  const options = {
    text,
    image,
    version: o.version ? num(o.version) : undefined,
    ecl: o.ecl ?? 'L',
    noise: o.noise ?? 'light',
    rotation: o.rotation === undefined ? 'auto' : num(o.rotation),
    mask: o.mask === undefined ? 'auto' : num(o.mask),
    seed: num(o.seed) ?? 1,
    scale: num(o.scale) ?? 1,
    offsetX: num(o['offset-x']) ?? 0,
    offsetY: num(o['offset-y']) ?? 0,
    threshold,
    invert: !!o.invert,
    background: o.background ?? 'auto',
  };

  const summary = (r, file) => ({
    file,
    version: r.version,
    ecl: r.ecl,
    noise: r.noise,
    rotation: r.rotation,
    mask: r.mask,
    fidelity: Math.round(r.stats.fidelity * 1000) / 10,
    verified: r.verified ?? null,
  });
  const line = (s) => `${s.file}: ${s.noise} noise, v${s.version}-${s.ecl}, rotation ${s.rotation}, mask ${s.mask}, picture match ${s.fidelity}%`
    + (s.verified ? (s.verified.ok ? `, reads OK${s.verified.robust ? '' : ' (but not at low resolution, test before printing)'}` : ', DOES NOT READ') : '');

  if (command === 'variants') {
    const dir = o['out-dir'] ?? '.';
    await mkdir(dir, { recursive: true });
    const variants = o["no-verify"] ? createVariants(options) : await generateVariants(options, style);
    const rows = [];
    for (const v of variants) {
      const file = path.join(dir, `${v.noise}.svg`);
      await write(file, v);
      rows.push(summary(v, file));
    }
    console.log(o.json ? JSON.stringify(rows, null, 2) : rows.map(line).join('\n'));
    return;
  }

  const file = o.out ?? 'code.svg';
  const result = o['no-verify'] ? createArtQR(options) : await generate(options, style);
  await write(file, result);
  const s = summary(result, file);
  console.log(o.json ? JSON.stringify(s, null, 2) : line(s));
  if (result.verified && !result.verified.ok) process.exitCode = 2;
}

main().catch((err) => fail(err.message));
