// pictoqr: picture QR codes. Runs in Node and in the browser (no Node APIs in this entry).

import { encodeText } from './qr/encode.js';
import { patternInfo } from './art/create.js';

export { createArtQR, createVariants, reseed, patternInfo, KIND, DEFAULT_VERSION } from './art/create.js';
export { analyzeImage } from './art/analyze.js';
export { NOISE_STYLES } from './art/plan.js';
export { buildDrawing, COLOR_MODES, SHAPES } from './render/drawing.js';
export { toSVG, drawingToSVG } from './render/svg.js';
export { rasterize, drawingToPixels } from './render/raster.js';
export { readSymbol } from './qr/encode.js';
export { samplePicture } from './sample.js';
export { placePhoto, PHOTO_SHAPES } from './art/photo.js';
export { MOTIONS, motionFrames, motionPixels, toGIF } from './render/motion.js';
export { encodeGIF } from './render/gif.js';

/** A plain QR code (no picture) in the same result shape, so the renderers style it too. */
export function encodeQR(text, options = {}) {
  const sym = encodeText(text, options);
  return { text, ...sym, ...patternInfo(sym.version, 0), rotation: 0 };
}
