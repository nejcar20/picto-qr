<div align="center">

# pictoqr

**QR codes where the picture *is* the code.**

<img src="docs/images/hero.svg" width="820" alt="Three QR codes that draw mountains, a ringed planet and a rocket">

The code's own squares draw the picture. Put a photo in the middle, or make it move.<br>
Every result, and every frame of a GIF, is a standard QR code checked by a real decoder before you get it.<br>
Scan any code on this page: it opens the playground.

<table>
<tr>
<td align="center"><img src="docs/images/photo-picture.svg" width="190" alt="Mountains drawn by a QR code, with a sunset photo in the middle"></td>
<td align="center"><img src="docs/images/motion-pulse.gif" width="190" alt="Animated QR code: a ring pulses out from a sunset photo"></td>
<td align="center"><img src="docs/images/motion-bits.gif" width="190" alt="Animated QR code: the noise around a rocket flickers, every frame a different valid code"></td>
</tr>
<tr>
<td align="center"><b><a href="#a-photo-in-the-middle">Photo in the middle</a></b><br><sub>squares under it are matched to it</sub></td>
<td align="center"><b><a href="#moving-codes">Moving codes</a></b><br><sub>the squares move, the code doesn't</sub></td>
<td align="center"><b><a href="#moving-codes">Bits</a></b><br><sub>a new valid code every frame</sub></td>
</tr>
</table>

**[Try it with your picture →](https://nejcar20.github.io/picto-qr/)**

[![npm](https://img.shields.io/npm/v/pictoqr)](https://www.npmjs.com/package/pictoqr)
[![Tests](https://github.com/nejcar20/picto-qr/actions/workflows/ci.yml/badge.svg)](https://github.com/nejcar20/picto-qr/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue)](LICENSE)
![Node 20+](https://img.shields.io/badge/node-%3E%3D20-417e38)
![Zero-dependency core](https://img.shields.io/badge/core-zero_dependencies-2f5bd3)

</div>

## Quick start

```bash
npm install pictoqr
```

```js
import { loadImage, generate, toSVG } from 'pictoqr/node';
import { writeFile } from 'node:fs/promises';

const image = await loadImage('logo.png');
const code = await generate({ text: 'https://example.com', image });

code.verified.ok;   // true: read back with ZXing before you get it
await writeFile('code.svg', toSVG(code));
```

Or from the command line:

```bash
npx github:nejcar20/picto-qr "https://example.com" -i logo.png -o code.svg
```

- **Runs anywhere.** The core is plain ES modules with no dependencies: Node, browsers, Web Workers.
- **Fast.** About 30–70 ms per code (≈200 ms with the decode check), so a server can make one per request.
- **Design-ready output.** SVG with one `<path>` per colour (Illustrator, Figma), or PNG.
- **Always readable.** In Node, `generate()` decodes every result and falls back if one doesn't read.

## Looks

Same data, different styles: `colors` × `shape`.

| `mono` · `square` | `palette` · `rounded` | `picture` · `fluid` | `picture` · `dot` |
|:---:|:---:|:---:|:---:|
| <img src="docs/images/look-mono-square.svg" width="170" alt=""> | <img src="docs/images/look-palette-rounded.svg" width="170" alt=""> | <img src="docs/images/look-picture-fluid.svg" width="170" alt=""> | <img src="docs/images/look-picture-dot.svg" width="170" alt=""> |

What happens around the picture (`noise`):

| `light` (default) | `outline` | `even` | `dense` |
|:---:|:---:|:---:|:---:|
| <img src="docs/images/noise-light.svg" width="170" alt=""> | <img src="docs/images/noise-outline.svg" width="170" alt=""> | <img src="docs/images/noise-even.svg" width="170" alt=""> | <img src="docs/images/noise-dense.svg" width="170" alt=""> |
| Sparse, the subject stands out | Clean margin around the subject | Left to the code | Busy |

## A photo in the middle

Put a face or a logo in the centre. Unlike pasting a logo over a code, the squares under the photo are chosen
too: pictoqr predicts how a scanner will read each hidden square from the photo itself, and
matches it. Error correction only covers the few it can't match, and `ecl: 'auto'` picks the
lowest level that leaves at least half of it spare.

| photo only | with a picture | square, dots |
|:---:|:---:|:---:|
| <img src="docs/images/photo-plain.svg" width="220" alt="A QR code with a round sunset photo in the middle"> | <img src="docs/images/photo-picture.svg" width="220" alt="Mountains drawn by a QR code, with a rounded sunset photo in the middle"> | <img src="docs/images/photo-square.svg" width="220" alt="A dotted QR code with a square sunset photo in the middle"> |

```js
const photo = await loadImage('me.jpg');
const code = await generate({ text: 'https://example.com', photo: { image: photo, size: 0.3 } });
code.stats.photo; // { hidden: 225, misread: 18, worst: 0.33 } -> a third of the correction used
```

Frame and adjust it with `zoom`, `x`, `y`, `brightness`, `contrast`, `saturation` and
`grayscale`; shape it with `shape` (`'circle'`, `'rounded'`, `'square'`) and `border`.

## Moving codes

The squares move, the code never changes: every frame has exactly the same dark and light squares,
and every frame is decoded before you get the GIF.

| `wave` | `pulse` | `morph` | `twinkle` |
|:---:|:---:|:---:|:---:|
| <img src="docs/images/motion-wave.gif" width="170" alt="Animated QR code: a ripple crosses the rocket"> | <img src="docs/images/motion-pulse.gif" width="170" alt="Animated QR code: a ring pulses out from a sunset photo"> | <img src="docs/images/motion-morph.gif" width="170" alt="Animated QR code: squares turn into dots and back"> | <img src="docs/images/motion-twinkle.gif" width="170" alt="Animated QR code: squares sparkle around a planet"> |

```js
import { toGIF } from 'pictoqr';
await writeFile('code.gif', toGIF(code, { motion: 'wave' }));
```

Each loop starts on a still frame that is held a little longer, because some phone cameras struggle
with a code that never stops moving. Finders stay still, and squares never shrink below 60%.

**`bits`** goes one step further: the code itself changes. A short link leaves hundreds of spare
bits, so each frame solves them again with a new seed. Every frame is a different, valid code
for the same link, with the same picture, and the noise around it flickers.

<p align="center"><img src="docs/images/motion-bits.gif" width="220" alt="Animated QR code: the squares around the rocket flicker as the spare bits change, every frame a valid code"></p>

The spare bits feed the error correction, so two frames differ in a few hundred squares, and a
camera that catches a swap halfway sees neither. Frames are slower by default (250 ms) so most of what a
camera sees is a clean frame. `reseed(result, seed)` gives you one such alternative code.

## How it works

A QR reader stops at the end of the message, so every data bit after it is free to choose.
And error correction is linear: each error-correction square is an XOR of data bits. So
**every square of the code** can be written as an equation in those free bits.

pictoqr finds the subject in the picture, turns each square that should be dark or light into
one equation, and solves them in priority order (outlines, then the subject, then the margin
around it) with Gaussian elimination over GF(2). Squares it can satisfy match the picture
exactly. The rest is what the code needs to stay valid, and shows up as the noise around the
picture. All 4 rotations and 8 masks are tried, and the best one wins.

The technique is Russ Cox's [QArt](https://research.swtch.com/qart). A 49×49 code with a
short link has about 1,250 free bits, enough for a picture to fill most of it.

## Tips for codes that scan

- **A clear subject on a plain background works best**: logos, icons, drawings, pixel art.
- **Keep the link short.** Every character costs picture.
- **Detail vs. scanning.** The default (version 8, 49×49) balances both. `version: 10`–`12`
  gives a finer picture but smaller squares, which phones read more slowly, especially from a
  screen. Use `version: 6` for tiny prints.
- **`ecl: 'L'` for looks**, `'M'` or `'Q'` for codes that will get scuffed.
- **Photos: keep them around 0.3 or smaller.** Above that they need error correction H, which
  leaves less room for a picture around them. Photos with strong darks and lights cost less
  correction than soft mid-tones.
- **Test with a real phone** at the size you print. `verify()` checks a clean render, not a camera.

## In the browser

The main entry has no Node dependencies. Pass it `ImageData` from a canvas:

```js
import { createArtQR, toSVG } from 'pictoqr';

const image = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height);
const code = createArtQR({ text: 'https://example.com', image });
document.querySelector('#out').innerHTML = toSVG(code);
```

Run it in a Web Worker to keep the page responsive, like the [playground](web/worker.js) does.

<details>
<summary><b>Full API</b></summary>

### `createArtQR(options)` → result

| option | default | |
|---|---|---|
| `text` | required | What the code says, usually a URL. Shorter text leaves more room for the picture. |
| `image` | required | `{ width, height, data }` with RGBA bytes (like `ImageData`). Optional when there is a `photo`. |
| `photo` | | A photo in the middle: `{ image, size, shape, border, zoom, x, y, brightness, contrast, saturation, grayscale }`. See below. |
| `version` | `8` | 1–40 (8 = 49×49 squares). Bigger means finer pictures but slower scans. Raised automatically if the text needs it. |
| `ecl` | `'L'` | `'L' 'M' 'Q' 'H'`. L leaves the most room for the picture; H tolerates the most damage. With a `photo` the default is `'auto'`: the lowest level that covers the photo with half its correction to spare. |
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

**`photo`**

| option | default | |
|---|---|---|
| `image` | required | RGBA pixels, any size; cropped to a square. |
| `size` | `0.3` | Width as a fraction of the code, 0.1–0.45. |
| `shape` | `'circle'` | `'circle'`, `'rounded'`, `'square'`. |
| `border` | `1` | Clear ring around the photo, in squares (0–3). |
| `zoom` | `1` | 1 = the largest centred square of the photo; 2 = crop in twice as far. |
| `x`, `y` | `0.5` | The point of the photo to centre on (0–1). |
| `brightness`, `contrast`, `saturation` | `0` | −1 to 1. |
| `grayscale` | `false` | Black and white. |

With a photo, `stats.photo` is `{ hidden, misread, worst }`: squares under the photo, how many a
scanner may misread, and the share of the busiest error-correction block they use (keep it under 1).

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
| `photoHref` | | URL for the photo in the SVG. By default Node embeds a JPEG and the browser build an uncompressed PNG. |

### `toGIF(result, options)` → Uint8Array · `motionFrames(result, options)`

Style options as above, plus:

| option | default | |
|---|---|---|
| `motion` | `'wave'` | `'wave'`, `'pulse'`, `'morph'`, `'twinkle'`, `'bits'`. |
| `frames` | `24` | Frames per loop (12 for `'bits'`). |
| `duration` | `1800` | Milliseconds of movement per loop (3000 for `'bits'`). |
| `hold` | `900` | Extra milliseconds on the still first frame. |
| `strength` | `1` | 0–1, how far the squares shrink. |
| `scale` | `8` | Pixels per square (`toGIF`). |

`motionFrames` returns `[{ drawing, delay, t }]` for your own renderer (`drawingToSVG`,
`drawingToPixels`). `encodeGIF(frames, { delays })` is the GIF writer on its own.

### `pictoqr/node`

Everything above, plus:

- `loadImage(pathOrBuffer)`: PNG or JPEG to pixels. Other formats work if `sharp` is installed.
- `toPNG(result, style)` → Buffer · `encodePNG(pixels)` → Buffer
- `verify(result, style)` → `{ ok, text, robust }`. `robust` means it also reads at 3 px per square with blur.
- `generate(options, style)` · `generateVariants(options, style)`: create and verify. `generate` falls back to the next best rotation and mask if the first does not read.
- `verifyMotion(result, options)` → `{ ok, robust, frames, failed }`: decodes every frame of a moving code.
- `toSVG` here embeds the photo as a JPEG; `photoDataURL(result)` gives you that data URL.

### Other exports

- `encodeQR(text, { ecl, version, mask })`: a plain QR code in the same shape, so the renderers style it too.
- `analyzeImage(image, options)`: the picture analysis on its own.
- `readSymbol(modules, size)`: reads format info, unmasks and de-interleaves a clean symbol.
- `samplePicture()`: the built-in mountains picture.

</details>

<details>
<summary><b>CLI options</b></summary>

```bash
npx pictoqr "https://example.com" -i logo.png -o code.png --shape dot --px 12
npx pictoqr variants "https://example.com" -i logo.png -d out/   # all four noise styles
npx pictoqr "https://example.com" --photo me.jpg --photo-shape rounded -o code.png
npx pictoqr "https://example.com" -i logo.png -o code.gif --motion pulse
npx pictoqr --help
```

The command exits with code 2 if the result does not decode.

</details>

## Development

```bash
npm install
npm test             # decodes every result with ZXing and jsQR
npm run serve        # playground on http://127.0.0.1:5173
npm run images       # regenerates docs/images
```

`src/qr` is the QR encoder, `src/art` the picture analysis and GF(2) solver, `src/render` the
SVG and PNG renderers, `web/` the playground and `bin/` the CLI.

## License

[MIT](LICENSE)
