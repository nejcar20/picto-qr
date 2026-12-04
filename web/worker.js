// Runs the solver off the main thread.
import { createVariants, createArtQR } from '../src/index.js';

let image = null;
let photoImage = null;
let cached = null; // { key, analysis }

const analysisKey = (p) => JSON.stringify([!!image, p.text, p.version, p.ecl, !!p.photo, p.scale, p.offsetX, p.offsetY, p.threshold, p.invert, p.background]);

self.onmessage = (e) => {
  const { id, type, params } = e.data;
  try {
    if ('image' in e.data) {
      image = e.data.image;
      cached = null;
    }
    if ('photoImage' in e.data) photoImage = e.data.photoImage;
    const photo = photoImage && params.photo ? { ...params.photo, image: photoImage } : undefined;
    if (!image && !photo) throw new Error('No picture yet');
    const key = analysisKey(params);
    const analysis = cached && cached.key === key ? cached.analysis : undefined;
    const options = { ...params, image: image ?? undefined, photo, analysis };
    if (type === 'variants') {
      const variants = createVariants(options);
      cached = { key, analysis: variants[0].analysis };
      self.postMessage({ id, type, variants });
    } else {
      const result = createArtQR(options);
      cached = { key, analysis: result.analysis };
      self.postMessage({ id, type, result });
    }
  } catch (err) {
    self.postMessage({ id, type, error: err.message });
  }
};
