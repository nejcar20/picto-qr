import { toSVG, rasterize, samplePicture, buildDrawing, KIND, NOISE_STYLES, motionFrames, drawingToSVG, drawingToPixels, toGIF } from '../src/index.js';

const $ = (id) => document.getElementById(id);
const worker = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' });

const NOISE_LABEL = {
  even: ['Even', 'Noise left to the code'],
  light: ['Light', 'Sparse background'],
  dense: ['Dense', 'Busy background'],
  outline: ['Outline', 'Crisp edges first'],
};

const state = {
  hasImage: false,
  hasPhoto: false,
  variants: [],
  selected: 'light',
  result: null,
  overrides: [],
  history: [],
  seed: 1,
  retouch: false,
  busy: { variants: 0, single: 0 },
};

let lastId = 0;
const latest = { variants: 0, single: 0 };
// undefined = unchanged; null = cleared.
let pendingImage;
let pendingPhoto;

// ---------- parameters ----------

function solveParams() {
  const tone = $('tone').value;
  const v = $('version').value;
  return {
    text: $('text').value || ' ',
    version: v === 'auto' ? undefined : Number(v),
    ecl: $('ecl').value,
    photo: state.hasPhoto ? photoSettings() : undefined,
    scale: Number($('scale').value),
    offsetX: Number($('offsetX').value),
    offsetY: Number($('offsetY').value),
    threshold: tone === 'manual' ? Number($('threshold').value) : tone,
    invert: $('invert').checked,
    background: 'auto',
    seed: state.seed,
  };
}

function photoSettings() {
  return {
    shape: segValue('photoShape'),
    size: Number($('photoSize').value),
    border: Number($('photoBorder').value),
    zoom: Number($('photoZoom').value),
    x: Number($('photoX').value),
    y: Number($('photoY').value),
    brightness: Number($('brightness').value),
    contrast: Number($('contrast').value),
    saturation: Number($('saturation').value),
    grayscale: $('grayscale').checked,
  };
}

function motionOptions() {
  const speed = Number($('speed').value);
  const motion = segValue('motion');
  return {
    motion,
    duration: (motion === 'bits' ? 3000 : 1800) / speed,
    hold: 900 / speed,
    strength: Number($('strength').value),
  };
}

function segValue(name) {
  return document.querySelector(`.seg[data-name="${name}"] [aria-checked="true"]`).dataset.value;
}

function styleOptions() {
  const custom = $('custom').checked;
  return {
    colors: segValue('colors'),
    shape: segValue('shape'),
    margin: Number($('margin').value),
    dark: custom ? $('dark').value : undefined,
    light: custom ? $('light').value : undefined,
  };
}

// ---------- worker calls ----------

function post(type, extra) {
  const id = ++lastId;
  latest[type] = id;
  state.busy[type]++;
  const msg = { id, type, params: { ...solveParams(), ...extra } };
  if (pendingImage !== undefined) {
    msg.image = pendingImage;
    pendingImage = undefined;
  }
  if (pendingPhoto !== undefined) {
    msg.photoImage = pendingPhoto;
    pendingPhoto = undefined;
  }
  worker.postMessage(msg);
  updateBusy();
}

worker.onmessage = (e) => {
  const { id, type, error } = e.data;
  state.busy[type]--;
  updateBusy();
  if (id !== latest[type]) return;
  if (error) {
    showError(error);
    return;
  }
  for (const r of e.data.variants ?? [e.data.result]) attachPhotoHref(r);
  if (type === 'variants') {
    state.variants = e.data.variants;
    if (!state.variants.some((v) => v.noise === state.selected)) state.selected = state.variants[0].noise;
    state.overrides = [];
    state.history = [];
    state.result = current();
  } else {
    state.result = e.data.result;
  }
  render();
};

const current = () => state.variants.find((v) => v.noise === state.selected);

let timer = null;
function requestVariants(delay = 160) {
  if (!state.hasImage && !state.hasPhoto) return;
  clearTimeout(timer);
  timer = setTimeout(() => post('variants', { styles: NOISE_STYLES }), delay);
}

function requestRetouch() {
  const base = current();
  if (!state.overrides.length) {
    state.result = base;
    render();
    return;
  }
  post('single', { noise: base.noise, ecl: base.ecl, version: base.version, rotation: base.rotation, mask: base.mask, overrides: state.overrides });
}

// ---------- rendering ----------

function render() {
  const r = state.result;
  const style = styleOptions();
  renderVariants(style);
  const preview = $('preview');
  if (!r) return;
  stopMotion();
  preview.innerHTML = toSVG(r, style);
  renderOverlay(r, style);
  renderStatus(r, style);
  const { motion } = motionOptions();
  if (motion !== 'none') playMotion(r, style);
  $('dl-gif').hidden = motion === 'none';
  for (const id of ['dl-svg', 'dl-png', 'copy-svg', 'dl-gif', 'shuffle', 'retouch']) $(id).disabled = false;
  $('undo').disabled = !state.history.length;
  $('clear').disabled = !state.overrides.length;
}

function renderVariants(style) {
  const box = $('variants');
  box.innerHTML = '';
  for (const v of state.variants) {
    const [name, meta] = NOISE_LABEL[v.noise];
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'variant';
    b.setAttribute('role', 'radio');
    b.setAttribute('aria-checked', String(v.noise === state.selected));
    b.innerHTML = `${toSVG(v, style)}<span class="name">${name}</span><span class="meta">${meta}${v.analysis?.blank ? '' : ` · ${Math.round(v.stats.fidelity * 100)}% match`}</span>`;
    b.onclick = () => {
      if (state.selected === v.noise) return;
      state.selected = v.noise;
      state.overrides = [];
      state.history = [];
      state.result = v;
      render();
    };
    box.append(b);
  }
}

function renderOverlay(r, style) {
  const d = buildDrawing(r, style);
  const svg = $('overlay');
  svg.setAttribute('viewBox', `0 0 ${d.width} ${d.width}`);
  const m = d.margin;
  const marks = state.overrides.map((o) => {
    const failed = r.conflicts?.some((c) => c.x === o.x && c.y === o.y);
    const color = failed ? 'var(--bad)' : 'var(--accent)';
    return `<rect x="${o.x + m + 0.1}" y="${o.y + m + 0.1}" width="0.8" height="0.8" rx="0.15" fill="none" stroke="${color}" stroke-width="0.14"/>`;
  });
  svg.innerHTML = marks.join('');
}

function renderStatus(r, style) {
  const status = $('status');
  status.innerHTML = (r.analysis?.blank ? '' : `<span>Picture match <b>${(r.stats.fidelity * 100).toFixed(1)}%</b></span>`)
    + (r.stats.photo ? `<span title="Share of the busiest error-correction block spent on squares under the photo">Photo uses <b>${Math.round(r.stats.photo.worst * 100)}%</b> of error correction</span>` : '')
    + `<span>Version <b>${r.version}-${r.ecl}</b> · ${r.size}×${r.size}</span>`
    + `<span>Rotation <b>${r.rotation * 90}°</b> · mask <b>${r.mask}</b></span>`
    + '<span id="read">Checking…</span>';
  setTimeout(() => {
    if (state.result !== r) return;
    const el = $('read');
    if (!window.jsQR) {
      el.textContent = 'Decoder not loaded';
      return;
    }
    const img = rasterize(r, { ...style, scale: 4 });
    const found = window.jsQR(img.data, img.width, img.height);
    const ok = found && found.data === r.text;
    el.className = ok ? 'good' : 'bad';
    el.textContent = ok ? '✓ Reads correctly' : found ? '✗ Reads as something else' : '✗ Did not read in this check';
    if (ok && motionOptions().motion !== 'none') checkFrames(r, style, el);
  }, 30);
}

// Reads every animation frame with jsQR, a few at a time so the page stays responsive.
function checkFrames(r, style, el) {
  const frames = motionFrames(r, { ...style, ...motionOptions() });
  let n = 0;
  let bad = 0;
  const step = () => {
    if (state.result !== r) return;
    for (let k = 0; k < 4 && n < frames.length; k++, n++) {
      const img = drawingToPixels(frames[n].drawing, { scale: 4 });
      const found = window.jsQR(img.data, img.width, img.height);
      if (!found || found.data !== r.text) bad++;
    }
    if (n < frames.length) {
      el.textContent = `Checking frames… ${n}/${frames.length}`;
      setTimeout(step, 0);
      return;
    }
    el.className = bad ? 'bad' : 'good';
    el.textContent = bad ? `✗ ${bad} of ${frames.length} frames did not read` : `✓ All ${frames.length} frames read`;
  };
  setTimeout(step, 0);
}

// ---------- motion preview ----------

let motionTimer = null;

function stopMotion() {
  clearTimeout(motionTimer);
  motionTimer = null;
}

function playMotion(r, style) {
  const frames = motionFrames(r, { ...style, ...motionOptions() }).map((f) => ({ svg: drawingToSVG(f.drawing), delay: f.delay }));
  let n = 0;
  const tick = () => {
    if (state.result !== r) return;
    $('preview').innerHTML = frames[n].svg;
    motionTimer = setTimeout(tick, frames[n].delay);
    n = (n + 1) % frames.length;
  };
  tick();
}

// ---------- photo ----------

const hrefCache = new Map();

// The photo as a JPEG data URL, so SVG downloads stay small.
function attachPhotoHref(r) {
  const p = r?.photo;
  if (!p) return;
  const key = JSON.stringify([p.settings, p.pixels.width, state.photoVersion]);
  let href = hrefCache.get(key);
  if (!href) {
    const c = document.createElement('canvas');
    c.width = p.pixels.width;
    c.height = p.pixels.height;
    c.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(p.pixels.data), c.width, c.height), 0, 0);
    href = c.toDataURL('image/jpeg', 0.88);
    if (hrefCache.size > 40) hrefCache.clear();
    hrefCache.set(key, href);
  }
  p.href = href;
}

function updateBusy() {
  $('preview').classList.toggle('busy', state.busy.variants + state.busy.single > 0);
  $('variants').querySelectorAll('.variant').forEach((v) => v.classList.toggle('busy', state.busy.variants > 0));
}

function showError(msg) {
  $('status').innerHTML = `<span class="error">${msg.replace(/</g, '&lt;')}</span>`;
}

// ---------- picture input ----------

async function setPicture(img, thumbUrl) {
  pendingImage = img;
  state.hasImage = true;
  state.seed = 1;
  const thumb = $('thumb');
  thumb.src = thumbUrl;
  thumb.hidden = false;
  $('drop-text').textContent = 'Drop another picture, or click to choose.';
  $('no-picture').hidden = !state.hasPhoto;
  requestVariants(0);
}

async function readFile(file, maxSide = 1024) {
  const bitmap = await createImageBitmap(file);
  const k = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
  const w = Math.max(1, Math.round(bitmap.width * k));
  const h = Math.max(1, Math.round(bitmap.height * k));
  const canvas = new OffscreenCanvas(w, h);
  const ctx = canvas.getContext('2d');
  ctx.drawImage(bitmap, 0, 0, w, h);
  const { data } = ctx.getImageData(0, 0, w, h);
  return { width: w, height: h, data };
}

async function loadFile(file) {
  if (!file || !file.type.startsWith('image/')) return;
  setPicture(await readFile(file), URL.createObjectURL(file));
}

async function loadPhoto(file) {
  if (!file || !file.type.startsWith('image/')) return;
  pendingPhoto = await readFile(file, 1600);
  state.hasPhoto = true;
  state.photoVersion = (state.photoVersion || 0) + 1;
  const thumb = $('photo-thumb');
  thumb.src = URL.createObjectURL(file);
  thumb.hidden = false;
  thumb.className = 'round';
  $('photo-drop-text').textContent = 'Drop another photo, or click to choose.';
  $('photo-controls').hidden = false;
  $('no-picture').hidden = !state.hasImage;
  requestVariants(0);
}

function removePhoto() {
  pendingPhoto = null;
  state.hasPhoto = false;
  $('photo-thumb').hidden = true;
  $('photo-drop-text').textContent = 'Add a photo or logo to sit in the centre. The squares under it are matched to it, so the code still reads.';
  $('photo-controls').hidden = true;
  $('no-picture').hidden = true;
  if (!state.hasImage) useSample();
  else requestVariants(0);
}

function removePicture() {
  pendingImage = null;
  state.hasImage = false;
  $('thumb').hidden = true;
  $('drop-text').textContent = 'Drop a picture here or choose a file. Without one, the photo sits on a plain code.';
  $('no-picture').hidden = true;
  requestVariants(0);
}

function useSample() {
  const img = samplePicture(400);
  const c = document.createElement('canvas');
  c.width = img.width;
  c.height = img.height;
  c.getContext('2d').putImageData(new ImageData(img.data, img.width, img.height), 0, 0);
  setPicture(img, c.toDataURL());
}

// ---------- retouch ----------

$('preview').addEventListener('click', (e) => {
  const r = state.result;
  const svg = $('preview').querySelector('svg');
  if (!state.retouch || !r || !svg) return;
  const rect = svg.getBoundingClientRect();
  const width = r.size + Number($('margin').value) * 2;
  const x = Math.floor(((e.clientX - rect.left) / rect.width) * width) - Number($('margin').value);
  const y = Math.floor(((e.clientY - rect.top) / rect.height) * width) - Number($('margin').value);
  if (x < 0 || y < 0 || x >= r.size || y >= r.size) return;
  if (r.kind[y * r.size + x] !== KIND.data) {
    showError('That square is part of a fixed pattern and cannot change.');
    return;
  }
  state.history.push(state.overrides);
  const rest = state.overrides.filter((o) => o.x !== x || o.y !== y);
  state.overrides = [...rest, { x, y, dark: r.modules[y * r.size + x] === 0 }];
  requestRetouch();
});

$('retouch').onclick = () => {
  state.retouch = !state.retouch;
  $('retouch').setAttribute('aria-pressed', String(state.retouch));
  $('preview').classList.toggle('retouching', state.retouch);
  $('retouch-hint').hidden = !state.retouch;
};

$('undo').onclick = () => {
  if (!state.history.length) return;
  state.overrides = state.history.pop();
  requestRetouch();
};

$('clear').onclick = () => {
  state.history.push(state.overrides);
  state.overrides = [];
  requestRetouch();
};

$('shuffle').onclick = () => {
  state.seed++;
  requestVariants(0);
};

// ---------- downloads ----------

function download(blob, name) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

$('dl-svg').onclick = () => {
  download(new Blob([toSVG(state.result, styleOptions())], { type: 'image/svg+xml' }), 'pictoqr.svg');
};

$('dl-png').onclick = () => {
  const img = rasterize(state.result, { ...styleOptions(), scale: 16 });
  const c = document.createElement('canvas');
  c.width = img.width;
  c.height = img.height;
  c.getContext('2d').putImageData(new ImageData(img.data, img.width, img.height), 0, 0);
  c.toBlob((blob) => download(blob, 'pictoqr.png'), 'image/png');
};

$('dl-gif').onclick = () => {
  const btn = $('dl-gif');
  btn.textContent = 'Making GIF…';
  btn.disabled = true;
  setTimeout(() => {
    try {
      const gif = toGIF(state.result, { ...styleOptions(), ...motionOptions(), scale: 8 });
      download(new Blob([gif], { type: 'image/gif' }), `pictoqr-${motionOptions().motion}.gif`);
    } finally {
      btn.textContent = 'Download GIF';
      btn.disabled = false;
    }
  }, 30);
};

$('copy-svg').onclick = async () => {
  await navigator.clipboard.writeText(toSVG(state.result, styleOptions()));
  $('copy-svg').textContent = 'Copied';
  setTimeout(() => { $('copy-svg').textContent = 'Copy SVG'; }, 1200);
};

// ---------- controls ----------

for (let v = 1; v <= 40; v++) {
  const o = document.createElement('option');
  o.value = String(v);
  o.textContent = `${v} · ${v * 4 + 17}×${v * 4 + 17}`;
  $('version').append(o);
}
$('version').value = '8';

const outputs = () => document.querySelectorAll('output').forEach((o) => { o.textContent = $(o.htmlFor.value).value; });
outputs();

for (const id of ['text', 'scale', 'offsetX', 'offsetY', 'threshold', 'invert', 'version', 'ecl',
  'photoSize', 'photoBorder', 'photoZoom', 'photoX', 'photoY', 'brightness', 'contrast', 'saturation', 'grayscale']) {
  $(id).addEventListener('input', () => { outputs(); requestVariants(); });
}

$('tone').addEventListener('input', () => {
  $('threshold-row').hidden = $('tone').value !== 'manual';
  requestVariants();
});

for (const id of ['margin', 'custom', 'dark', 'light', 'speed', 'strength']) {
  $(id).addEventListener('input', () => {
    outputs();
    $('custom').closest('.colors').classList.toggle('off', !$('custom').checked);
    render();
  });
}
$('custom').closest('.colors').classList.add('off');

document.querySelectorAll('.seg').forEach((seg) => {
  seg.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    seg.querySelectorAll('button').forEach((x) => x.setAttribute('aria-checked', String(x === b)));
    if (seg.dataset.name === 'photoShape') requestVariants(0);
    else render();
  });
});

$('file').addEventListener('change', (e) => loadFile(e.target.files[0]));
$('use-sample').onclick = useSample;
$('no-picture').onclick = removePicture;
$('photo-file').addEventListener('change', (e) => loadPhoto(e.target.files[0]));
$('photo-remove').onclick = removePhoto;

const photoDrop = $('photo-drop');
photoDrop.addEventListener('dragover', (e) => { e.preventDefault(); photoDrop.classList.add('over'); });
photoDrop.addEventListener('dragleave', () => photoDrop.classList.remove('over'));
photoDrop.addEventListener('drop', (e) => {
  e.preventDefault();
  photoDrop.classList.remove('over');
  loadPhoto(e.dataTransfer.files[0]);
});

const drop = $('drop');
drop.addEventListener('dragover', (e) => { e.preventDefault(); drop.classList.add('over'); });
drop.addEventListener('dragleave', () => drop.classList.remove('over'));
drop.addEventListener('drop', (e) => {
  e.preventDefault();
  drop.classList.remove('over');
  loadFile(e.dataTransfer.files[0]);
});

$('controls').addEventListener('submit', (e) => e.preventDefault());

useSample();
