// Runs the solver off the main thread.
import { createVariants, createArtQR } from '../src/index.js';

let image = null;
let cached = null; // { key, analysis }

const analysisKey = (p) => JSON.stringify([p.text, p.version, p.ecl, p.scale, p.offsetX, p.offsetY, p.threshold, p.invert, p.background]);

self.onmessage = (e) => {
  const { id, type, params } = e.data;
  try {
    if (e.data.image) {
      image = e.data.image;
      cached = null;
    }
    if (!image) throw new Error('No picture yet');
    const key = analysisKey(params);
    const analysis = cached && cached.key === key ? cached.analysis : undefined;
    if (type === 'variants') {
      const variants = createVariants({ ...params, image, analysis });
      cached = { key, analysis: variants[0].analysis };
      self.postMessage({ id, type, variants });
    } else {
      const result = createArtQR({ ...params, image, analysis });
      cached = { key, analysis: result.analysis };
      self.postMessage({ id, type, result });
    }
  } catch (err) {
    self.postMessage({ id, type, error: err.message });
  }
};
