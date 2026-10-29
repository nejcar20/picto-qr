// A small built-in picture (mountains and a sun), drawn in plain JS so demos and tests
// need no image files. Returns RGBA pixels like ImageData.

function inPolygon(x, y, pts) {
  let inside = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const [xi, yi] = pts[i];
    const [xj, yj] = pts[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

export function samplePicture(size = 400) {
  const s = size / 400;
  const P = (pts) => pts.map(([x, y]) => [x * s, y * s]);
  const layers = [
    // [colour, test(x, y)]
    [[232, 116, 59], (x, y) => (x - 285 * s) ** 2 + (y - 112 * s) ** 2 < (52 * s) ** 2],
    [[63, 84, 104], (x, y) => inPolygon(x, y, P([[175, 340], [285, 170], [385, 340]]))],
    [[45, 58, 74], (x, y) => inPolygon(x, y, P([[15, 340], [160, 105], [305, 340]]))],
    // Snow caps sit a couple of modules inside the peaks, so a dark rim keeps them apart from the sky.
    [[248, 246, 240], (x, y) => inPolygon(x, y, P([[160, 132], [126, 185], [140, 176], [160, 192], [178, 175], [194, 185]]))],
    [[248, 246, 240], (x, y) => inPolygon(x, y, P([[285, 192], [262, 228], [276, 220], [290, 234], [305, 226]]))],
    [[45, 58, 74], (x, y) => x > 15 * s && x < 385 * s && y > 336 * s && y < 358 * s],
  ];
  const bg = [243, 239, 230];
  const data = new Uint8ClampedArray(size * size * 4);
  const SS = 3;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const acc = [0, 0, 0];
      for (let sy = 0; sy < SS; sy++) {
        for (let sx = 0; sx < SS; sx++) {
          const px = x + (sx + 0.5) / SS;
          const py = y + (sy + 0.5) / SS;
          let c = bg;
          for (const [col, hit] of layers) if (hit(px, py)) c = col;
          acc[0] += c[0]; acc[1] += c[1]; acc[2] += c[2];
        }
      }
      const o = (y * size + x) * 4;
      data[o] = acc[0] / (SS * SS);
      data[o + 1] = acc[1] / (SS * SS);
      data[o + 2] = acc[2] / (SS * SS);
      data[o + 3] = 255;
    }
  }
  return { width: size, height: size, data };
}
