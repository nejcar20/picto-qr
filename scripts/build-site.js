// Builds the playground as a static site in _site/ (for GitHub Pages or any static host).
// The playground runs entirely in the browser, so this only copies files.
import { cp, mkdir, rm, writeFile, copyFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const root = new URL('../', import.meta.url);
const out = new URL('../_site/', import.meta.url);
const require = createRequire(import.meta.url);

await rm(out, { recursive: true, force: true });
await mkdir(new URL('vendor/', out), { recursive: true });
await cp(new URL('web/', root), new URL('web/', out), { recursive: true });
await cp(new URL('src/', root), new URL('src/', out), {
  recursive: true,
  // Node-only files are not needed in the browser.
  filter: (src) => !/[\\/](node|server)\.js$/.test(src),
});
await copyFile(new URL('web/index.html', root), new URL('index.html', out));
await copyFile(require.resolve('jsqr/dist/jsQR.js'), new URL('vendor/jsQR.js', out));
await writeFile(new URL('.nojekyll', out), '');
console.log(`playground built in ${fileURLToPath(out)}`);
