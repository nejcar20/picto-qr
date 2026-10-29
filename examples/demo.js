// Writes a few codes from the built-in sample picture into examples/out/.
// Run: npm run demo   (or: node examples/demo.js path/to/your-picture.png)
import { mkdir, writeFile } from 'node:fs/promises';
import { loadImage, generate, generateVariants, toSVG, toPNG, samplePicture } from '../src/node.js';

const out = new URL('./out/', import.meta.url);
await mkdir(out, { recursive: true });

const image = process.argv[2] ? await loadImage(process.argv[2]) : samplePicture();
const text = 'https://example.com/hello';

// One code, verified with a real decoder, in two looks.
const code = await generate({ text, image });
console.log(`picture match ${(code.stats.fidelity * 100).toFixed(1)}%, reads: ${code.verified.ok}, robust: ${code.verified.robust}`);
await writeFile(new URL('code.svg', out), toSVG(code, { colors: 'palette' }));
await writeFile(new URL('code-picture-fluid.png', out), toPNG(code, { colors: 'picture', shape: 'fluid', scale: 12 }));

// Four variants of the same picture, one per noise style.
for (const v of await generateVariants({ text, image })) {
  await writeFile(new URL(`variant-${v.noise}.svg`, out), toSVG(v));
  console.log(`${v.noise.padEnd(8)} match ${(v.stats.fidelity * 100).toFixed(1)}%  reads ${v.verified.ok}`);
}

console.log(`written to ${out.pathname}`);
