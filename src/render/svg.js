import { buildDrawing } from './drawing.js';
import { shapeRadius } from '../art/photo.js';
import { pngDataURL } from './png.js';

const f = (n) => {
  const v = Math.round(n * 1000) / 1000;
  return Object.is(v, -0) ? '0' : String(v);
};

// Rounded rectangle, clockwise. ccw = true draws it the other way round (a hole under nonzero fill).
function rrectPath({ x, y, w, h, r }, ccw = false) {
  const [tl, tr, br, bl] = r;
  if (!ccw) {
    let d = `M${f(x + tl)} ${f(y)}H${f(x + w - tr)}`;
    if (tr) d += `A${f(tr)} ${f(tr)} 0 0 1 ${f(x + w)} ${f(y + tr)}`;
    d += `V${f(y + h - br)}`;
    if (br) d += `A${f(br)} ${f(br)} 0 0 1 ${f(x + w - br)} ${f(y + h)}`;
    d += `H${f(x + bl)}`;
    if (bl) d += `A${f(bl)} ${f(bl)} 0 0 1 ${f(x)} ${f(y + h - bl)}`;
    d += `V${f(y + tl)}`;
    if (tl) d += `A${f(tl)} ${f(tl)} 0 0 1 ${f(x + tl)} ${f(y)}`;
    return d + 'Z';
  }
  let d = `M${f(x + tl)} ${f(y)}`;
  if (tl) d += `A${f(tl)} ${f(tl)} 0 0 0 ${f(x)} ${f(y + tl)}`;
  d += `V${f(y + h - bl)}`;
  if (bl) d += `A${f(bl)} ${f(bl)} 0 0 0 ${f(x + bl)} ${f(y + h)}`;
  d += `H${f(x + w - br)}`;
  if (br) d += `A${f(br)} ${f(br)} 0 0 0 ${f(x + w)} ${f(y + h - br)}`;
  d += `V${f(y + tr)}`;
  if (tr) d += `A${f(tr)} ${f(tr)} 0 0 0 ${f(x + w - tr)} ${f(y)}`;
  return d + 'Z';
}

function primPath(p) {
  if (p.outer) return rrectPath(p.outer) + rrectPath(p.inner, true);
  if (p.r && p.r.some((v) => v > 0)) return rrectPath(p);
  return `M${f(p.x)} ${f(p.y)}h${f(p.w)}v${f(p.h)}h${f(-p.w)}z`;
}

/** Renders the drawing as SVG: one <path> per colour, sized in modules via viewBox. */
export function drawingToSVG(d, { pixelSize = 16, width, photoHref } = {}) {
  const px = width ?? d.width * pixelSize;
  let out = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${d.width} ${d.width}" width="${px}" height="${px}"`;
  if (d.crisp) out += ' shape-rendering="crispEdges"';
  out += `><rect width="${d.width}" height="${d.width}" fill="${d.background}"/>`;
  for (const g of d.groups) out += `<path fill="${g.color}" d="${g.prims.map(primPath).join('')}"/>`;
  if (d.photo) out += photoSVG(d, photoHref);
  return out + '</svg>';
}

let clipCount = 0;

function photoSVG(d, photoHref) {
  const p = d.photo;
  const shapePath = (x, y, side) => rrectPath({ x, y, w: side, h: side, r: Array(4).fill(shapeRadius(p.shape, side)) });
  const href = photoHref ?? p.href ?? pngDataURL(p.pixels, 192);
  const id = `pq-photo-${++clipCount}`;
  return `<path fill="${d.background}" d="${shapePath(p.holeX, p.holeY, p.hole)}"/>`
    + `<clipPath id="${id}"><path d="${shapePath(p.x, p.y, p.side)}"/></clipPath>`
    + `<image href="${href}" x="${f(p.x)}" y="${f(p.y)}" width="${f(p.side)}" height="${f(p.side)}" preserveAspectRatio="none" clip-path="url(#${id})"/>`;
}

/**
 * @param {object} result  From createArtQR() or encodeQR().
 * @param {object} [options]  Style options (see buildDrawing) plus pixelSize / width for the SVG size,
 *   and photoHref: the photo as a URL (data: or http) instead of the built-in uncompressed PNG.
 */
export function toSVG(result, options = {}) {
  return drawingToSVG(buildDrawing(result, options), options);
}
