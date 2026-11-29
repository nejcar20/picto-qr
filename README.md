<div align="center">

# pictoqr

**QR codes drawn by your picture, generated in your own app.**

The picture isn't pasted over the code: the code's own squares draw it, and every result is a
standard QR code that a real decoder checks before you get it.

[![Tests](https://github.com/nejcar20/picto-qr/actions/workflows/ci.yml/badge.svg)](https://github.com/nejcar20/picto-qr/actions/workflows/ci.yml)
[![Playground](https://img.shields.io/badge/try_it-playground-2f5bd3)](https://nejcar20.github.io/picto-qr/)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue)](LICENSE)
![Node 20+](https://img.shields.io/badge/node-%3E%3D20-417e38)

[Use it in your project](#use-it-in-your-project) · [Playground](https://nejcar20.github.io/picto-qr/) · [API](#api) · [How it works](#how-it-works)

| Picture | Code | Picture | Code | Picture | Code |
|:---:|:---:|:---:|:---:|:---:|:---:|
| <img src="docs/images/mountains.png" width="120" alt="Mountains and a sun"> | <img src="docs/images/mountains-code.svg" width="150" alt="QR code drawing the mountains"> | <img src="docs/images/planet.png" width="120" alt="A ringed planet"> | <img src="docs/images/planet-code.svg" width="150" alt="QR code drawing the planet"> | <img src="docs/images/rocket.png" width="120" alt="A rocket"> | <img src="docs/images/rocket-code.svg" width="150" alt="QR code drawing the rocket"> |

<sub>Every code on this page is real. Scan one and it opens the playground.</sub>

</div>

## What it is

pictoqr is a **library** for making picture QR codes from Node or the browser. Use it in a
backend that makes codes on request, a design tool, a build step, or a CLI script.

The [playground](https://nejcar20.github.io/picto-qr/) is a demo of the same library, for
trying pictures and settings by hand. It runs entirely in the browser.

- Zero-dependency core (plain ES modules) that runs in Node, browsers and Web Workers.
- SVG output with one `<path>` per colour, ready for Illustrator or Figma, plus PNG.
- 4 noise styles, 3 colour modes, 4 module shapes, and retouching of single modules.
- Built-in read check with ZXing (zxing-cpp, used by many scanner apps) in Node.

## Use it in your project

```bash
npm install github:nejcar20/picto-qr
```

Requires Node 20+. The package name is `pictoqr`.

### Node

```js
import { loadImage, generate, toSVG, toPNG } from 'pictoqr/node';
import { writeFile } from 'node:fs/promises';

const image = await loadImage('logo.png');          // PNG or JPEG
const code = await generate({ text: 'https://example.com', image });

code.verified;        // { ok: true, text: 'https://example.com', robust: true }
code.stats.fidelity;  // 0.93: share of the picture's squares that came out right

await writeFile('code.svg', toSVG(code));                          // picture colours, fluid
await writeFile('code.png', toPNG(code, { shape: 'dot', scale: 16 }));
```

### In a web server

Load and analyse the picture once, then make a code per request. Each one takes ~50–150 ms.

```js
import express from 'express';
import { loadImage, createArtQR, toSVG } from 'pictoqr/node';

const logo = await loadImage('logo.png');
const app = express();

app.get('/qr/:id.svg', (req, res) => {
  const code = createArtQR({ text: `https://example.com/t/${req.params.id}`, image: logo });
  res.type('image/svg+xml').send(toSVG(code));
});

app.listen(3000);
```

`createArtQR` is synchronous and does not decode-check. Use `await generate(...)` if you
want every code verified, at the cost of a few extra milliseconds.

### In the browser

The main entry has no Node dependencies. Pass it `ImageData` from a canvas:

```js
import { createArtQR, toSVG } from 'pictoqr';

const ctx = canvas.getContext('2d');
const image = ctx.getImageData(0, 0, canvas.width, canvas.height);
const code = createArtQR({ text: 'https://example.com', image });
document.querySelector('#out').innerHTML = toSVG(code);
```

Run it in a Web Worker to keep the page responsive. See [`web/worker.js`](web/worker.js).

### From the command line

```bash
npx pictoqr "https://example.com" -i logo.png -o code.svg
npx pictoqr "https://example.com" -i logo.png -o code.png --shape dot --px 12
npx pictoqr variants "https://example.com" -i logo.png -d out/   # all four noise styles
npx pictoqr --help
```

The command exits with code 2 if the result does not decode.

## Looks

The same code (version 12) with different `colors` and `shape`. The data underneath is identical.

| `mono` · `square` | `palette` · `rounded` | `picture` · `fluid` | `picture` · `dot` |
|:---:|:---:|:---:|:---:|
| <img src="docs/images/look-mono-square.svg" width="170" alt=""> | <img src="docs/images/look-palette-rounded.svg" width="170" alt=""> | <img src="docs/images/look-picture-fluid.svg" width="170" alt=""> | <img src="docs/images/look-picture-dot.svg" width="170" alt=""> |

Noise styles decide what happens around the picture (`noise` option):

| `light` (default) | `outline` | `even` | `dense` |
|:---:|:---:|:---:|:---:|
| <img src="docs/images/noise-light.svg" width="170" alt=""> | <img src="docs/images/noise-outline.svg" width="170" alt=""> | <img src="docs/images/noise-even.svg" width="170" alt=""> | <img src="docs/images/noise-dense.svg" width="170" alt=""> |
| Sparse background, the subject stands out | Crisp edges first, clean margin around the subject | Background left to the code | Busy background |

## Playground

**[nejcar20.github.io/picto-qr](https://nejcar20.github.io/picto-qr/)**: load a picture, pick
a variant, adjust fit and tones, retouch single squares, and download SVG or PNG. Everything
happens in your browser.

To run it locally: `npm run serve`, then open http://127.0.0.1:5173. It is a static site
(`npm run build:site` → `_site/`), deployed to GitHub Pages by
[`.github/workflows/pages.yml`](.github/workflows/pages.yml).

## API

### `createArtQR(options)` → result

| option | default | |
|---|---|---|
| `text` | required | What the code says, usually a URL. Shorter text leaves more room for the picture. |
| `image` | required | `{ width, height, data }` with RGBA bytes (like `ImageData`). |
| `version` | `12` | 1–40 (12 = 65×65 squares). Bigger means finer pictures. Raised automatically if the text needs it. |
| `ecl` | `'L'` | `'L' 'M' 'Q' 'H'`. L leaves the most room for the picture; H tolerates the most damage. |
| `noise` | `'light'` | `'outline'`, `'even'`, `'light'`, `'dense'`: see [Looks](#looks). |
| `rotation` | `'auto'` | 0–3 quarter turns, or pick the best. |
| `mask` | `'auto'` | 0–7, or pick the best. |
| `seed` | `1` | Seeds the noise. Same inputs and seed give the same code. |
| `scale` | `1` | How much of the code the picture covers (the subject is cropped first). |
| `offsetX`, `offsetY` | `0` | Move the picture, as a fraction of the code's width. |
| `threshold` | `'auto'` | Dark/light cut: `'auto'`, `'silhouette'` (mid-tones go dark, for engravings and hatching), or 0–1. |
| `invert` | `false` | Swap dark and light in the picture. |
| `background` | `'auto'` | `'auto'` (transparency, or the main colour along the border), `'none'`, or `'#hex'`. |
| `overrides` | `[]` | `[{ x, y, dark }]`: retouched squares. Pass `rotation` and `mask` too so the rest stays put. |
| `fill` | `'random'` | Unused free bits: `'random'`, or `'pad'` (standard padding, can show as stripes). |
| `analysis` | | Reuse an `analyzeImage()` result between calls. |

The result contains `modules` (Uint8Array, row-major, 1 = dark), `size`, `version`, `ecl`,
`mask`, `rotation` and `noise`. It also has `kind` (per square: data, finder, alignment, timing,
info), `stats` (`fidelity`, `freeBits`, `controlledBits`), `conflicts` (overrides that can't
be honoured, e.g. squares that hold the link itself), `candidates` and `analysis`.

### `createVariants(options)` → result[]

One code per noise style, so you can show a choice like the playground does.

### `toSVG(result, style)` · `rasterize(result, style)`

| style | default | |
|---|---|---|
| `colors` | `'picture'` | `'picture'` (each square keeps the picture's colour, made dark or pale enough to scan), `'palette'` (two colours from the picture), `'mono'`. |
| `shape` | `'fluid'` | `'fluid'` (connected, rounded outer corners), `'rounded'`, `'square'`, `'dot'`. |
| `dark`, `light` | | Hex colours. They override the mode's colours. |
| `margin` | `2` | Quiet zone, in squares. Use 4 on dark or busy backgrounds. |
| `finder` | `'auto'` | `'square'`, `'rounded'`, `'circle'`. |
| `maxColors` | `24` | Colour budget for `'picture'` mode (one SVG path each). |
| `pixelSize` / `width` | `16` / | SVG size (`toSVG`). |
| `scale` | `10` | Pixels per square (`rasterize`). Returns `{ width, height, data }` RGBA. |

### `pictoqr/node`

Everything above, plus:

- `loadImage(pathOrBuffer)`: PNG or JPEG to pixels. Other formats work if `sharp` is installed.
- `toPNG(result, style)` → Buffer · `encodePNG(pixels)` → Buffer
- `verify(result, style)` → `{ ok, text, robust }`. `robust` means it also reads at 3 px per square with blur.
- `generate(options, style)` · `generateVariants(options, style)`: create and verify. `generate` falls back to the next best rotation and mask if the first does not read.

### Other exports

- `encodeQR(text, { ecl, version, mask })`: a plain QR code in the same shape, so the renderers style it too.
- `analyzeImage(image, options)`: the picture analysis on its own.
- `readSymbol(modules, size)`: reads format info, unmasks and de-interleaves a clean symbol.
- `samplePicture()`: the built-in mountains picture.

## How it works

A QR decoder stops reading at the `0000` terminator after the message, so every data bit
after it is free. Reed-Solomon error correction is linear over GF(2): each error-correction
bit is an XOR of data bits. So **every square of the code**, data and error correction alike,
is `constant XOR (some free bits)`.

pictoqr samples the picture onto the grid and finds the subject (border colour or
transparency, flood-filled). It then turns each square that should be dark or light into a
linear equation and adds them in priority order with Gaussian elimination over GF(2): outlines
first, then the subject, then a clean margin, then the background. Equations independent of
the earlier ones are met exactly. Whatever is left is what the code needs to stay valid,
and it shows up as the noise around the picture. All 4 rotations are tried and all 8 masks are
scored in the same pass.

This is Russ Cox's [QArt](https://research.swtch.com/qart) technique. A version-12 code with
a short link has about 2,600 free bits, so a picture can fill most of the code.

## Tips for codes that scan

- **Pictures with a clear subject on a plain background work best**: logos, icons,
  drawings, pixel art. Photos work, but look busier.
- **Keep the text short.** Every character costs picture. Short links are ideal.
- **Pick the size for the print.** The default version 12 (65×65) suits screens and prints
  from about 3 cm. For tiny prints use `version: 6`; above ~15 more alignment marks land in the picture.
- **Use `ecl: 'L'` for looks** and `'M'` or `'Q'` for codes that will get scuffed.
- **Leave a light border.** The default margin is 2 squares; use 4 on dark or busy backgrounds.
- **Test with a real phone** at the size you print. `verify()` checks a clean render, not a camera.

## Editable links and scan counts

Dynamic QR services print a short link (`https://qr.example/r/abc123`) that redirects to
the real destination, so you can change the destination after printing and count scans.
That's a small web service rather than part of the generator.
[`examples/short-links.js`](examples/short-links.js) is a dependency-free sketch of one.

## Development

```bash
npm install
npm test             # decodes every result with ZXing and jsQR
npm run serve        # playground on http://127.0.0.1:5173
npm run demo         # writes sample codes to examples/out/
npm run images       # regenerates docs/images
npm run build:site   # static playground in _site/
```

| Folder | Contents |
|---|---|
| `src/qr` | QR encoder: tables, Reed-Solomon, matrix, segments |
| `src/art` | Picture analysis, constraint planning, GF(2) solver |
| `src/render` | SVG and raster renderers |
| `src/node.js` | Node helpers (images, PNG, verification) |
| `web/` | Playground |
| `bin/` | CLI |

## License

[MIT](LICENSE)
