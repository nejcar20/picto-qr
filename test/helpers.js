import { readBarcodes } from 'zxing-wasm/reader';
import jsQR from 'jsqr';
import { rasterize } from '../src/index.js';

export async function decodeBoth(result, style = {}, scale = 6) {
  const img = rasterize(result, { ...style, scale });
  const z = await readBarcodes({ ...img, colorSpace: 'srgb' }, { formats: ['QRCode'] });
  const j = jsQR(img.data, img.width, img.height);
  return { zxing: z[0]?.text ?? null, jsqr: j?.data ?? null };
}

// A dark blob with a light hole, on a light background.
export function blobPicture(size = 240) {
  const data = new Uint8ClampedArray(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const o = (y * size + x) * 4;
      const d = Math.hypot(x - size / 2, y - size * 0.55);
      const hole = Math.hypot(x - size * 0.42, y - size * 0.45) < size * 0.07;
      const c = d < size * 0.33 && !hole ? [30, 40, 60] : [245, 242, 235];
      data.set([...c, 255], o);
    }
  }
  return { width: size, height: size, data };
}
