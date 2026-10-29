# pictoqr

Turn a picture into a QR code that **draws the picture with its own modules**. Nothing is
pasted over the code and no error correction is spent hiding a logo. Every output is a
standard, fully valid QR code that a decoder checks before you get it.

- Node and browser: the core is plain ES modules with no Node APIs.
- SVG (one `<path>` per colour, ready for Illustrator or Figma) and PNG output.
- 4 noise styles, 3 colour modes, 4 module shapes, and retouching of single modules.
- CLI, and a small web UI (`npx pictoqr serve`).

## How it works

A QR decoder stops reading at the `0000` terminator after the message, so every data bit
after it is free. Reed-Solomon error correction is linear over GF(2): each error-correction
bit is an XOR of data bits. So **every module of the symbol** (data and error correction)
is `constant XOR (some free bits)`.

pictoqr samples the picture onto the module grid and decides which modules should be dark
or light. It turns each one into a linear equation and adds them in priority order (subject
first, then a clean margin around it, then the background) with Gaussian elimination over
GF(2). Equations that are independent of the earlier ones are satisfied exactly. The rest is
what the code needs to be valid, and that becomes the "noise" around the picture. It runs this
for all 4 rotations and scores all 8 masks in the same pass, then keeps the best match.

This is Russ Cox's [QArt](https://research.swtch.com/qart) technique. The default
version-6, level-L code (41×41 modules) with a short URL has about 900 free bits, so roughly
two thirds of the modules can follow the picture. For a finer picture, use version 10
(57×57).

## Install

```bash
npm install pictoqr          # once published
npm install ../path/to/pictoqr   # or straight from this folder
```

Node 18.3 or newer.

## Quick start (Node)

```js
import { loadImage, generate, toSVG, toPNG } from 'pictoqr/node';
import { writeFile } from 'node:fs/promises';

const image = await loadImage('logo.png'); // PNG or JPEG
const code = await generate({ text: 'https://example.com', image });

console.log(code.verified);        // { ok: true, text: 'https://example.com', robust: true }
console.log(code.stats.fidelity);  // e.g. 0.95, the share of the picture's modules that match

await writeFile('code.svg', toSVG(code));                     // picture colours, rounded, margin 2
await writeFile('code.png', toPNG(code, { shape: 'fluid', margin: 4, scale: 16 }));
```

`generate()` is `createArtQR()` plus a decoder check (ZXing via `zxing-wasm`). If the best
candidate doesn't read, it tries the next best rotation and mask.

## Browser

The main entry has no Node dependencies. Pass it `ImageData` from a canvas:

```js
import { createArtQR, toSVG } from 'pictoqr';

const ctx = canvas.getContext('2d');
const image = ctx.getImageData(0, 0, canvas.width, canvas.height);
const code = createArtQR({ text: 'https://example.com', image });
document.body.insertAdjacentHTML('beforeend', toSVG(code));
```

Solving takes about 50–150 ms. Run it in a Web Worker for UI work, as `web/worker.js` does.

## API

### `createArtQR(options)` → result

| option | default | |
|---|---|---|
| `text` | required | What the code says, usually a URL. Shorter text leaves more room for the picture. |
| `image` | required | `{ width, height, data }` with RGBA bytes (like `ImageData`). |
| `version` | `6` | 1–40 (6 = 41×41 modules). Bigger means more modules and finer pictures. Raised automatically if the text needs it. |
| `ecl` | `'L'` | `'L' 'M' 'Q' 'H'`. L leaves the most room for the picture; H tolerates the most damage. |
| `noise` | `'even'` | `'even'` (background left to the code), `'light'` (sparse background), `'dense'` (busy background), `'outline'` (edges of the subject first, wider clean margin). |
| `rotation` | `'auto'` | 0–3 quarter turns, or pick the best. |
| `mask` | `'auto'` | 0–7, or pick the best. |
| `seed` | `1` | Seeds the noise. Same inputs and seed give the same code. |
| `fill` | `'random'` | Free bits nobody asked for: `'random'`, or `'pad'` (standard 0xEC/0x11 padding, which can show as stripes). |
| `overrides` | `[]` | `[{ x, y, dark }]`: retouched modules in shown coordinates. Set `rotation` and `mask` too so the rest stays put. |
| `scale` | `1` | How much of the code the picture covers (the subject is cropped first). |
| `offsetX`, `offsetY` | `0` | Move the picture, as a fraction of the code's width. |
| `threshold` | `'auto'` | Dark/light cut: `'auto'`, `'silhouette'` (mid-tones go dark, for engravings and hatching), or a number 0–1 (OKLab lightness). |
| `invert` | `false` | Swap dark and light in the picture. |
| `background` | `'auto'` | `'auto'` (transparency, or the main colour along the border), `'none'`, or `'#hex'`. Background areas are left to the code. |
| `analysis` | | Reuse an `analyzeImage()` result between calls. |

Result fields: `modules` (Uint8Array, row-major, 1 = dark), `size`, `version`, `ecl`, `mask`,
`rotation`, `kind` (per-module: data, finder, alignment, timing, info), `stats`
(`fidelity`, `freeBits`, `controlledBits`, ...), `conflicts` (overrides that could not be
honoured, e.g. modules holding the message itself), `candidates` (all rotation/mask scores),
and `analysis`.

### `createVariants(options)` → result[]

One code per noise style from the same picture, so you can pick the one that looks best.

### `toSVG(result, style)`, `rasterize(result, style)`

| style | default | |
|---|---|---|
| `colors` | `'picture'` | `'picture'` (each module keeps the picture's colour, pushed dark or pale enough to scan), `'palette'` (dark and light taken from the picture), `'mono'`. |
| `shape` | `'rounded'` | `'rounded'`, `'square'`, `'dot'`, `'fluid'` (connected, rounded outer corners). |
| `dark`, `light` | | Hex colours. They override the mode's colours. |
| `margin` | `2` | Quiet zone in modules. Use 4 if the code sits on a dark or busy background; with 0, leave light space around it where you place it. |
| `finder` | `'auto'` | `'square'`, `'rounded'`, `'circle'`. |
| `maxColors` | `24` | Colour budget for `'picture'` mode (one SVG path each). |
| `pixelSize` / `width` | `16` / | SVG size in pixels (`toSVG`). |
| `scale` | `10` | Pixels per module (`rasterize`). |

`rasterize()` returns `{ width, height, data }` RGBA pixels. In a browser, put them in a canvas.

### `pictoqr/node`

Everything above, plus:

- `loadImage(pathOrBuffer)`: PNG/JPEG → pixels. Other formats work if `sharp` is installed.
- `toPNG(result, style)` → Buffer, `encodePNG(pixels)` → Buffer
- `verify(result, style)` → `{ ok, text, robust }`. `robust` means it also reads at 3 px/module with blur.
- `generate(options, style)`, `generateVariants(options, style)`: create and verify.

### Other

- `encodeQR(text, { ecl, version, mask })`: a plain QR code in the same result shape, so the renderers style it too.
- `analyzeImage(image, { size, ...placement options })`: the module grid analysis on its own.
- `readSymbol(modules, size)`: reads format info, unmasks and de-interleaves a clean symbol. Useful for inspecting codes.
- `samplePicture()`: a built-in picture (mountains and a sun) for demos.

## CLI

```bash
npx pictoqr "https://example.com" -i logo.png -o code.svg
npx pictoqr "https://example.com" -i logo.png -o code.png --colors picture --shape fluid --px 12
npx pictoqr variants "https://example.com" -i logo.png -d out/
npx pictoqr plain "hello" -o plain.svg --shape dot
npx pictoqr serve                      # web UI on http://127.0.0.1:5173
npx pictoqr --help
```

Exits with code 2 if the result does not decode.

## Web UI

`npm run serve`, then open http://127.0.0.1:5173. Load a picture, choose a variant, adjust
the fit and tones, pick colours and shapes, retouch single modules, and download SVG or PNG.
It runs entirely in the browser: `web/` plus `src/`, with the solver in a Web Worker and
jsQR for the read check.

## Tips for codes that scan

- **Pictures with a clear subject on a plain background work best**: logos, icons,
  drawings, pixel art. Photos work, but look busier.
- **Keep the text short.** Every message bit is one fewer bit for the picture. A short link
  (`https://x.co/abc`) is ideal.
- **Use `ecl: 'L'` for looks** and `'M'` or `'Q'` for codes that will get scuffed. Higher
  levels mean more noise and less picture.
- **Mind the quiet zone.** Codes come with a 2-module light margin by default. Scanners need
  a light border, so use `margin: 4` on dark or busy backgrounds.
- **Test with a real phone before printing**, at the size you will print. `verify()` checks
  a clean render with ZXing, not a camera.
- Dark modules must be darker than light ones. Inverted (light on dark) codes do not read
  in every app, so pictoqr never inverts the code itself.

## Editable links and scan counts

Products like this usually encode a short link (e.g. `https://qr.example/r/abc123`) that
redirects to the real destination. You can change where it leads after printing and count
scans on the redirect. That is a small web service rather than part of the code generator.
`examples/short-links.js` is a dependency-free sketch: create, redirect, change destination,
scans and daily unique visitors.

## Development

```bash
npm test        # node:test, decodes everything with ZXing and jsQR
npm run demo    # writes sample codes to examples/out/
npm run serve
```

Layout: `src/qr` (QR encoder: tables, Reed-Solomon, matrix, segments), `src/art` (picture
analysis, constraint planning, GF(2) solver), `src/render` (SVG and raster), `src/node.js`
(Node helpers), `web/` (UI), `bin/` (CLI).
