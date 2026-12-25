/* The whole page is one sea chart. Everything on it is drawn with the header's rules: ink coastline, thin depth
   lines, pale blue shallows, light from the upper left. Food and drink are islands, seen from above.
   ISLES lists what is drawn; to change a drawing or its label, change it there. */
(() => {
const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
const C = { paper: '#fbfbf7', land: '#ecdfb0', shallow: '#cfe4ec', ink: '#121c22', magenta: '#b0207a', toast: '#dfba7a', brown: '#c08d52', crumb: '#f6ecc9', leaf: '#c4d2a4', yolk: '#efbf52', tomato: '#dd957f', coffee: '#b98250' };
const MONO = 'italic 12px "IBM Plex Mono", monospace', TAU = Math.PI * 2;
const hex = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16)), clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v)), ease = t => t * t * (3 - 2 * t);

// the header's noise
let seed = 7; const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const PN = Array.from({ length: 256 }, rand), perm = Array.from({ length: 512 }, (_, i) => (i * 151 + 17) % 256);
const hash = (x, y) => PN[perm[(perm[x & 255] + (y & 255)) & 511]];
function noise(x, y) { const a = Math.floor(x), b = Math.floor(y), u = ease(x - a), v = ease(y - b), p = hash(a, b), q = hash(a + 1, b), r = hash(a, b + 1), s = hash(a + 1, b + 1); return p + (q - p) * u + (r - p) * v + (p - q - r + s) * u * v; }
const fbm = (x, y) => noise(x, y) * .55 + noise(x * 2.1, y * 2.1) * .3 + noise(x * 4.3, y * 4.3) * .15;

// distance (in cells) from every cell to the nearest cell where on[k] is true
function distance(on, w, h) {
  const F = 1e9, g = new Float32Array(w * h), n = Math.max(w, h), f = new Float64Array(n), v = new Int32Array(n), z = new Float64Array(n + 1), d = new Float64Array(n);
  for (let k = 0; k < g.length; k++) g[k] = on[k] ? 0 : F;
  const line = m => { let k = 0; v[0] = 0; z[0] = -F * 9; z[1] = F * 9; for (let q = 1; q < m; q++) { let s; do { const r = v[k]; s = (f[q] + q * q - f[r] - r * r) / (2 * q - 2 * r); } while (s <= z[k] && --k > -1); k++; v[k] = q; z[k] = s; z[k + 1] = F * 9; } k = 0; for (let q = 0; q < m; q++) { while (z[k + 1] < q) k++; d[q] = (q - v[k]) ** 2 + f[v[k]]; } };
  for (let i = 0; i < w; i++) { for (let j = 0; j < h; j++) f[j] = g[j * w + i]; line(h); for (let j = 0; j < h; j++) g[j * w + i] = d[j]; }
  for (let j = 0; j < h; j++) { for (let i = 0; i < w; i++) f[i] = g[j * w + i]; line(w); for (let i = 0; i < w; i++) g[j * w + i] = Math.sqrt(d[i]); }
  return g;
}

function contour(ctx, f, w, h, cell, level, j0 = 0, j1 = h - 1) {
  const at = (a, b) => (level - a) / (b - a || 1e-6);
  for (let j = j0; j < j1; j++) for (let i = 0; i < w - 1; i++) {
    const a = f[j * w + i], b = f[j * w + i + 1], c = f[(j + 1) * w + i + 1], d = f[(j + 1) * w + i], n = (a > level) * 8 + (b > level) * 4 + (c > level) * 2 + (d > level);
    if (!n || n === 15) continue;
    const x = i * cell, y = j * cell, T = [x + cell * at(a, b), y], R = [x + cell, y + cell * at(b, c)], B = [x + cell * at(d, c), y + cell], L = [x, y + cell * at(a, d)];
    const s = [0, [L, B], [B, R], [L, R], [T, R], [L, T, B, R], [T, B], [L, T], [L, T], [T, B], [T, R, L, B], [T, R], [L, R], [B, R], [L, B]][n];
    for (let k = 0; k < s.length; k += 2) { ctx.moveTo(...s[k]); ctx.lineTo(...s[k + 1]); }
  }
}
const LAND = .6, SHALLOW = .5, SEA = [.26, .32, .38, .44, .5, .55], HILLS = [.68, .76, .84, .92, 1, 1.08, 1.16];
const small = (w, h, px) => { const c = document.createElement('canvas'); c.width = w; c.height = h; const x = c.getContext('2d'), im = x.createImageData(w, h); px(im.data); x.putImageData(im, 0, 0); return c; };

// paint rows j0..j1 of a height field, just as the header does
const pad = document.createElement('canvas'), padc = pad.getContext('2d');
function paint(ctx, f, w, h, cell, j0 = 0, j1 = h - 1, relief = 1) {
  const P = hex(C.paper), S = hex(C.shallow), G = hex(C.land), step = (v, l) => ease(clamp((v - l) / .024 + .5)), n = j1 - j0 + 1;
  pad.width = w; pad.height = n; const im = padc.createImageData(w, n), d = im.data;
  for (let j = 0; j < n; j++) for (let i = 0; i < w; i++) {
    const k = (j + j0) * w + i, v = f[k], s = step(v, SHALLOW), l = step(v, LAND); let cast = 0;
    if (j + j0 > 4 && i > 4 && v < .7) for (let m = 1; m < 5; m++) cast = Math.max(cast, step(f[k - m * w - m], LAND) * (1 - m / 5)); cast *= .2;
    const slope = (i && i < w - 1 ? f[k + 1] - f[k - 1] : 0) + (f[k + w] ?? v) - (f[k - w] ?? v), shade = 1 + clamp(slope * 2.1 * relief, -.26, .07);
    for (let m = 0; m < 3; m++) { const water = (P[m] + (S[m] - P[m]) * s) * (1 - cast); d[(j * w + i) * 4 + m] = water + (G[m] * shade - water) * l; } d[(j * w + i) * 4 + 3] = 255; }
  padc.putImageData(im, 0, 0);
  ctx.imageSmoothingEnabled = true; ctx.drawImage(pad, -cell / 2, (j0 - .5) * cell, w * cell, n * cell);
  const draw = (l, width, alpha) => { ctx.beginPath(); contour(ctx, f, w, h, cell, l, j0, j1); ctx.lineWidth = width; ctx.globalAlpha = alpha; ctx.strokeStyle = C.ink; ctx.stroke(); ctx.globalAlpha = 1; };
  let top = 0; for (let k = j0 * w; k < (j1 + 1) * w; k++) if (f[k] > top) top = f[k];
  for (const l of SEA) draw(l, .7, .26); if (top > LAND) { for (const l of HILLS) if (l < top) draw(l, .7, .2); draw(LAND, 1.4, .85); }
}
function label(ctx, text, x, y, color = C.ink, align = 'left') { ctx.font = MONO; ctx.textAlign = align; ctx.lineJoin = 'round'; ctx.lineWidth = 4; ctx.strokeStyle = C.paper; ctx.strokeText(text, x, y); ctx.fillStyle = color; ctx.fillText(text, x, y); }

/* ---------- shapes, in units of the island's width ---------- */
const ring = (x, y, r, wob = .03, s = 1, n = 100, fr = 1.6) => Array.from({ length: n }, (_, i) => { const a = i / n * TAU, q = r * (1 + (fbm(s * 7 + Math.cos(a) * fr + 9, s * 3 + Math.sin(a) * fr + 9) - .5) * wob * 4); return [x + Math.cos(a) * q, y + Math.sin(a) * q]; });
const smooth = (p, n = 3) => { for (; n--;) p = p.flatMap((a, i) => { const b = p[(i + 1) % p.length]; return [[a[0] * .75 + b[0] * .25, a[1] * .75 + b[1] * .25], [a[0] * .25 + b[0] * .75, a[1] * .25 + b[1] * .75]]; }); return p; };
const place = (p, x, y, s = 1, deg = 0) => { const c = Math.cos(deg * TAU / 360) * s, n = Math.sin(deg * TAU / 360) * s; return p.map(([a, b]) => [x + a * c - b * n, y + a * n + b * c]); };
const rough = (p, amp = .006, s = 1) => p.map(([x, y]) => [x + (fbm(x * 9 + s, y * 9) - .5) * amp * 4, y + (fbm(x * 9, y * 9 + s + 5) - .5) * amp * 4]);
const trace = (ctx, p, close = true) => { ctx.beginPath(); p.forEach((q, i) => i ? ctx.lineTo(...q) : ctx.moveTo(...q)); if (close) ctx.closePath(); };

const SLICE = smooth([[-.36, -.42], [-.12, -.5], [.12, -.5], [.36, -.42], [.5, -.3], [.46, -.12], [.42, 0], [.43, .3], [.38, .46], [0, .48], [-.38, .46], [-.43, .3], [-.42, 0], [-.46, -.12], [-.5, -.3]]);
const HEART = smooth([[0, .5], [-.3, .22], [-.5, -.06], [-.46, -.34], [-.24, -.44], [-.06, -.34], [0, -.2], [.06, -.34], [.24, -.44], [.46, -.34], [.5, -.06], [.3, .22]]);
const BOX = smooth([[-.5, -.5], [0, -.5], [.5, -.5], [.5, 0], [.5, .5], [0, .5], [-.5, .5], [-.5, 0]], 2);
const slice = (x, y, s, deg, sd) => [{ p: rough(place(SLICE, x, y, s, deg), .005, sd), fill: C.toast, coast: 1, dome: .05 }, { p: rough(place(SLICE, x, y, s * .87, deg), .006, sd + 3), fill: C.crumb, dome: .16, rings: .03, line: .8, thin: 1, flat: 1 }];
const bun = (x, y, r, sd) => [{ p: ring(x, y, r, .035, sd), fill: C.toast, coast: 1, dome: r * .5, rings: 0 }, { swirl: [x, y, r * .86, sd] }, { icing: [x, y, r, sd] }];

const ISLES = {
  coffee: { h: 1, make: () => [
    { p: ring(.47, .5, .44, .012, 2), fill: C.land, coast: 1, dome: .1, rings: .035 },
    { p: ring(.47, .5, .325, .008, 5), fill: C.crumb, dome: .06, thin: 1, flat: 1 },
    { p: rough(place(smooth([[-.6, -.2], [.2, -.17], [.46, -.2], [.56, 0], [.46, .2], [.2, .17], [-.6, .2]], 3), .752, .69, .23, 34), .003), fill: C.paper, dome: .03, cast: 1 },
    { p: ring(.47, .5, .29, .008, 3), fill: C.paper, dome: .04, cast: 1 },
    { p: ring(.47, .5, .25, .01, 4), fill: C.coffee, minus: 'milk', rings: .021, dome: 0, inset: 1 },
    { p: rough(place(HEART, .47, .47, .3, -14), .006, 2), fill: C.paper, name: 'milk', rings: .028, line: 1 },
    { p: place(ring(0, 0, .5, .03, 6, 40).map(([a, b]) => [a, b * .7]), .06, .9, .078, 40), fill: C.brown, coast: 1, crease: [.06, .9, .036, 40], dome: .025 },
    { p: place(ring(0, 0, .5, .03, 8, 40).map(([a, b]) => [a, b * .7]), .135, .955, .078, -20), fill: C.brown, coast: 1, crease: [.135, .955, .036, -20], dome: .025 },
    { p: place(ring(0, 0, .5, .03, 9, 40).map(([a, b]) => [a, b * .7]), .95, .09, .078, 70), fill: C.brown, coast: 1, crease: [.95, .09, .036, 70], dome: .025 }
  ], notes: [['2% Jazz, Victoria', .5, .995]] },
  breakfast: { h: .92, make: () => [
    ...slice(.36, .52, .66, -9, 1),
    { p: ring(.385, .5, .275, .07, 3, 220, 7), fill: C.leaf, dome: .06, rings: .03, cast: 1 },
    { p: ring(.27, .63, .115, .02, 5), fill: C.tomato, dome: .03, cast: 1 }, { p: ring(.27, .63, .088, .05, 6), fill: '#ebb7a0', thin: 1, flat: 1, seeds: [.27, .63, .055] },
    { p: ring(.5, .67, .115, .02, 7), fill: C.tomato, dome: .03, cast: 1 }, { p: ring(.5, .67, .088, .05, 8), fill: '#ebb7a0', thin: 1, flat: 1, seeds: [.5, .67, .055] },
    { p: rough(place(BOX, .4, .47, .37, 24), .004), fill: C.yolk, dome: .04, cast: 1 },
    { p: ring(.4, .48, .165, .13, 11, 120, 1.3), fill: C.paper, dome: .1, rings: .032, cast: 1 },
    { p: ring(.41, .47, .066, .03, 12), fill: C.yolk, dome: .07, rings: .024, cast: 1 },
    ...slice(.76, .36, .5, 21, 9).map((l, i) => i ? { ...l, rings: .034 } : { ...l, cast: 1 })
  ], notes: [['Breakfast sandwich', .3, .955]] },
  baking: { h: 1.02, make: () => [
    ...bun(.33, .28, .235, 3), ...bun(.8, .74, .185, 8),
    { p: rough(place(smooth([[0, -.5], [.26, 0], [.52, .4], [0, .47], [-.52, .4], [-.26, 0]], 3), .77, .25, .36, 14), .012, 4), fill: C.land, coast: 1, dome: .13, rings: .032, crack: 1 },
    { p: ring(.15, .66, .125, .04, 13), fill: C.toast, coast: 1, dome: .07, rings: .034, chips: [.15, .66, .1] },
    { p: ring(.45, .66, .125, .05, 14, 200, 9), fill: C.paper, coast: 1, dome: .02, pleats: [.45, .66, .125] }, { p: ring(.45, .66, .098, .05, 15), fill: C.toast, dome: .09, rings: .03, cast: 1, berries: [.45, .66, .07] },
    { p: rough(place(smooth([[-.5, .16], [-.42, -.14], [-.2, -.34], [0, -.4], [.2, -.34], [.42, -.14], [.5, .16], [0, .2]], 3), .31, .915, .28, -8), .006, 6), fill: C.toast, coast: 1, dome: .07, rings: .03, slits: [.31, .9] }
  ], notes: [['Cinnamon buns', .3, .017], ['Scones', .78, .465], ['Cookies', .1, .83], ['Muffins', 0.482, .83], ['Hand pies', .3, 1.015]] }
};

// draw one island with its top left corner at x, y
function* island(ctx, isle, x, y, w) {
  const layers = isle.make(), px = p => p.map(([a, b]) => [x + a * w, y + b * w]), cell = 3, M = 18, gw = Math.ceil((w + M * 2) / cell), gh = Math.ceil((w * isle.h + M * 2) / cell);
  const mask = document.createElement('canvas'); mask.width = gw; mask.height = gh; const m = mask.getContext('2d', { willReadFrequently: true });
  const raster = p => { m.fillStyle = '#fff'; trace(m, p.map(([a, b]) => [(a * w + M) / cell, (b * w + M) / cell])); m.fill(); }, u = w / 560;
  for (const l of layers) {
    yield; ctx.save(); ctx.lineJoin = ctx.lineCap = 'round';
    if (l.swirl) { // the roll of a bun: a band of cinnamon with an ink edge
      const [a, b, r, s] = l.swirl, q = []; for (let i = 0; i <= 260; i++) { const t = i / 260, g = t * TAU * 3.1 + s, d = r * (.04 + .96 * t) * (1 + (noise(Math.cos(g) * 2 + s, Math.sin(g) * 2) - .5) * .12); q.push([a + Math.cos(g) * d, b + Math.sin(g) * d]); }
      const line = (width, color, alpha = 1, off = 0) => { trace(ctx, px(off ? q.map(([c, d]) => { const h = Math.hypot(c - a, d - b) || 1; return [c + (c - a) / h * off, d + (d - b) / h * off]; }) : q), false); ctx.lineWidth = width; ctx.strokeStyle = color; ctx.globalAlpha = alpha; ctx.stroke(); };
      const k = r * w / 110; line(10 * k + 2, C.ink, .8); line(10 * k, C.brown); line(.7, C.ink, .26, r * .11); line(.7, C.ink, .2, r * .19); ctx.restore(); continue;
    }
    if (l.icing) { const [a, b, r, s] = l.icing, q = []; for (let i = 0; i <= 90; i++) { const t = i / 90, e = (t - .5) * 1.5, h = Math.sqrt(1 - e * e) * .8 * Math.sin(t * Math.PI * 9 + s); q.push(...place([[e, h]], a, b, r, -28)); } const k = r * w / 110; ctx.shadowColor = 'rgb(18 28 34 / .3)'; ctx.shadowBlur = 4 * DPR; ctx.shadowOffsetY = 2 * DPR; trace(ctx, px(smooth(q, 0)), false); ctx.lineWidth = 9 * k + 2; ctx.strokeStyle = C.ink; ctx.stroke(); ctx.shadowColor = 'transparent'; ctx.lineWidth = 9 * k; ctx.strokeStyle = C.paper; ctx.stroke(); ctx.restore(); continue; }
    const p = px(l.p);
    if (l.coast || l.cast) { ctx.save(); ctx.shadowColor = 'rgb(18 28 34 / .34)'; ctx.shadowBlur = 9 * u * DPR; ctx.shadowOffsetX = 3.5 * u * DPR; ctx.shadowOffsetY = 4.5 * u * DPR; ctx.fillStyle = l.fill; trace(ctx, p); ctx.fill(); ctx.restore(); }
    ctx.fillStyle = l.fill; trace(ctx, p); ctx.fill();
    if (l.dome || l.rings || l.inset) {
      m.globalCompositeOperation = 'source-over'; m.clearRect(0, 0, gw, gh); raster(l.p);
      const milk = l.minus && layers.find(a => a.name === l.minus); if (milk) { m.globalCompositeOperation = 'destination-out'; raster(milk.p); }
      const a = m.getImageData(0, 0, gw, gh).data, out = new Uint8Array(gw * gh); for (let k = 0; k < out.length; k++) out[k] = a[k * 4 + 3] < 128; const d = distance(out, gw, gh), R = (l.dome || .01) * w / cell;
      const hgt = new Float32Array(d.length); for (let j = 0, k = 0; j < gh; j++) for (let i = 0; i < gw; i++, k++) { const e = clamp(d[k] / R), n = fbm(i * cell / u / 62 + 40, j * cell / u / 62 + 3); hgt[k] = Math.sqrt(1 - (1 - e) ** 2) * Math.min(1, R / 12) + (d[k] ? n * 1.5 * Math.min(1, R / 14) : 0); d[k] += (n - .5) * 9 * u * clamp(d[k] / 5); }
      for (let n = 0; n < 2; n++) { for (let k = gw + 1; k < hgt.length - gw - 1; k++) hgt[k] = (hgt[k - 1] + hgt[k] * 2 + hgt[k + 1]) / 4; for (let k = gw + 1; k < hgt.length - gw - 1; k++) hgt[k] = (hgt[k - gw] + hgt[k] * 2 + hgt[k + gw]) / 4; }
      ctx.save(); trace(ctx, p); ctx.clip();
      if (l.dome) { const im = small(gw, gh, q => { for (let k = gw + 1; k < d.length - gw - 1; k++) { if (out[k]) continue; const s = hgt[k + 1] - hgt[k - 1] + hgt[k + gw] - hgt[k - gw], v = clamp(s * .75, -.24, .3); q[k * 4] = q[k * 4 + 1] = q[k * 4 + 2] = v > 0 ? 255 : 40; q[k * 4 + 3] = Math.abs(v) * 225; } }); ctx.imageSmoothingEnabled = true; ctx.drawImage(im, x - M - cell / 2, y - M - cell / 2, gw * cell, gh * cell); }
      if (l.rings) { ctx.translate(x - M, y - M); ctx.beginPath(); for (let v = l.rings * w / cell; v < 90; v += l.rings * w / cell) contour(ctx, d, gw, gh, cell, v); ctx.lineWidth = .8; ctx.globalAlpha = l.fill === C.coffee ? .34 : .24; ctx.strokeStyle = C.ink; ctx.stroke(); }
      ctx.restore();
      if (l.inset) { ctx.save(); trace(ctx, p); ctx.clip(); ctx.shadowColor = 'rgb(18 28 34 / .5)'; ctx.shadowBlur = 12 * u * DPR; ctx.shadowOffsetX = ctx.shadowOffsetY = 5 * u * DPR; ctx.lineWidth = 3; ctx.strokeStyle = C.ink; trace(ctx, p); ctx.stroke(); ctx.restore(); }
    }
    trace(ctx, p); ctx.lineWidth = l.thin ? .9 : l.line || 1.5; ctx.globalAlpha = l.thin ? .4 : .88; ctx.strokeStyle = C.ink; ctx.stroke(); ctx.globalAlpha = 1;
    const dot = (a, b, r, fill, s) => { trace(ctx, px(ring(a, b, r, .12, s, 30))); ctx.fillStyle = fill; ctx.fill(); ctx.lineWidth = 1; ctx.strokeStyle = C.ink; ctx.globalAlpha = .8; ctx.stroke(); ctx.globalAlpha = 1; };
    if (l.chips) [[-.5, -.45], [.35, -.6], [.6, .15], [-.1, .05], [-.65, .3], [.15, .65], [.1, -.3]].forEach(([a, b], i) => dot(l.chips[0] + a * l.chips[2], l.chips[1] + b * l.chips[2], .0125, '#6d4c33', i));
    if (l.berries) [[-.5, -.4], [.45, -.5], [.55, .4], [-.15, .55], [0, -.05], [-.75, .25]].forEach(([a, b], i) => dot(l.berries[0] + a * l.berries[2], l.berries[1] + b * l.berries[2], .0135, '#5b7f99', i));
    if (l.seeds) for (let i = 0; i < 7; i++) { const a = i / 7 * TAU + .3; trace(ctx, px([[l.seeds[0] + Math.cos(a) * l.seeds[2] * .75, l.seeds[1] + Math.sin(a) * l.seeds[2] * .75], [l.seeds[0] + Math.cos(a) * l.seeds[2] * 1.2, l.seeds[1] + Math.sin(a) * l.seeds[2] * 1.2]]), false); ctx.lineWidth = 2.4 * u; ctx.strokeStyle = C.crumb; ctx.stroke(); }
    if (l.pleats) for (let i = 0; i < 34; i++) { const a = i / 34 * TAU, [c, d, r] = l.pleats; trace(ctx, px([[c + Math.cos(a) * r * .8, d + Math.sin(a) * r * .8], [c + Math.cos(a) * r * .97, d + Math.sin(a) * r * .97]]), false); ctx.lineWidth = .8; ctx.globalAlpha = .45; ctx.strokeStyle = C.ink; ctx.stroke(); ctx.globalAlpha = 1; }
    if (l.slits) for (const o of [-.055, 0, .055]) { trace(ctx, px([[l.slits[0] + o - .008, l.slits[1] - .03], [l.slits[0] + o + .004, l.slits[1] + .012]]), false); ctx.lineWidth = 2.2 * u; ctx.strokeStyle = C.ink; ctx.globalAlpha = .75; ctx.stroke(); ctx.globalAlpha = 1; }
    if (l.crease) { const [a, b, r, g] = l.crease; trace(ctx, px(place([[-1, 0], [-.3, .22], [.3, -.22], [1, 0]], a, b, r * .9, g)), false); ctx.lineWidth = 1.2; ctx.strokeStyle = C.ink; ctx.stroke(); }
    ctx.restore();
  }
}

/* ---------- drawing in slices: every job is a generator that stops often, nearest to the screen first ---------- */
let jobs = [], going = false, turn = 0;
const far = el => { const r = el.getBoundingClientRect(); return Math.max(0, r.top - innerHeight, -r.bottom); };
const job = (el, work, reach = Infinity) => jobs.push({ el, work, reach });
function pump() {
  const t = performance.now();
  while (performance.now() - t < 7) {
    let best = jobs.find(j => j.run); if (!best) { let d = Infinity; for (const j of jobs) { const f = far(j.el); if (f < d && f <= j.reach * innerHeight) { d = f; best = j; } } }
    if (!best) { going = false; return; }
    best.run ||= best.work(); if (best.run.next().done) jobs = jobs.filter(j => j !== best);
  }
  setTimeout(pump, 4);
}
const go = () => { if (!going && jobs.length) { going = true; setTimeout(pump, 0); } };

/* ---------- the sea: one drifting chart, shared by the page and the crossing ----------
   A sheet is a grid of depths cut into tiles. Three things are worked out once for every point: how calm it is (behind
   words), how far from an island, and the height of real land. The water between drifts slowly, like the header's, so the
   tiles near the screen are redrawn in turn, one at a time. */
let DPR = 1, clock = 0; const CELL = 7, TX = 80, TY = 40, EDGE = 5, SPAN = CELL / .045, DRIFT = .024, main = document.querySelector('main'), sea = document.querySelector('.sea'), phone = () => innerWidth < 861;
const box = el => { const a = el.getBoundingClientRect(), b = main.getBoundingClientRect(); return { x: a.left - b.left, y: a.top - b.top, w: a.width, h: a.height }; };
let sheets = {};
const sheet = (o, cols, rows) => ({ cols, rows, ox: 0, oy: 0, Q: new Float32Array(cols * rows).fill(1), S: new Float32Array(cols * rows).fill(1e3), V: new Float32Array(cols * rows).fill(-1e3), tiles: [], ...o });
function lay(name, sh, el, hidden = () => false) { // put a sheet on the page in place of the last one
  const old = sheets[name]; sh.el = el; sheets[name] = sh;
  for (let j = 0; j < sh.rows - 1; j += TY) for (let i = 0; i < sh.cols - 1; i += TX) { const nx = Math.min(TX, sh.cols - 1 - i), ny = Math.min(TY, sh.rows - 1 - j); if (hidden(j * CELL, (j + ny) * CELL)) continue; const c = document.createElement('canvas'); c.style.cssText = `left:${i * CELL}px;top:${j * CELL}px;width:${nx * CELL}px;height:${ny * CELL}px`; sh.tiles.push({ c, i, j, nx, ny, at: null }); el.append(c); }
  if (old) setTimeout(() => old.tiles.forEach(t => t.c.remove()), 500);
}
function tile(sh, t) {
  const w = t.nx + EDGE * 2 + 1, h = t.ny + EDGE * 2 + 1, f = new Float32Array(w * h), { cols, rows, ox, oy, Q, S, V, mix } = sh, k = sh.scale, d = clock;
  for (let b = 0, q = 0; b < h; b++) { const j = t.j - EDGE + b, y = (oy + j * CELL) / SPAN + 8, m = mix ? mix(j * CELL) : 0; for (let a = 0; a < w; a++, q++) {
    const i = t.i - EDGE + a, x = (ox + i * CELL) / SPAN + 3, c = clamp(j, 0, rows - 1) * cols + clamp(i, 0, cols - 1), V0 = V[c], far = m ? [x + sh.dx / SPAN, y + sh.dy / SPAN] : 0;
    if (V0 > 0) { let n = fbm(x, y); if (m) n += (fbm(...far) - n) * m; f[q] = LAND + V0 / 235 + (n - .5) * .13 * clamp(V0 / 8); continue; }
    let n = m < 1 ? fbm(x + d, y - d * .6) : 0; if (m) n += (fbm(far[0] + d, far[1] - d * .6) - n) * m;
    let v = Math.min(.53, .2 + (n * .66 - .09) * Q[c]); if (S[c] < 60) v += (.592 - v) * Math.exp(-S[c] * (1.5 - n)); if (V0 > -400) v = Math.min(.6, v + (.6 - v) * Math.exp(V0 * k * (1.5 - n))); f[q] = v;
  } }
  const dpr = phone() ? DPR : Math.min(DPR, 1.5), W = Math.round(t.nx * CELL * dpr), H = Math.round(t.ny * CELL * dpr), c = t.c; if (c.width !== W || c.height !== H) { c.width = W; c.height = H; }
  const g = c.getContext('2d'), X = t.i * CELL, Y = t.j * CELL; g.setTransform(dpr, 0, 0, dpr, -EDGE * CELL * dpr, -EDGE * CELL * dpr); paint(g, f, w, h, CELL, 0, h - 1, 1.36);
  g.setTransform(dpr, 0, 0, dpr, (-X - ox) * dpr, (-Y - oy) * dpr); // page coordinates, so depths match where two sheets meet
  soundings(g, 170, 130, ox + X - 20, ox + X + t.nx * CELL + 20, oy + Y - 12, oy + Y + t.ny * CELL + 12, 40, 200, (x, y) => { const a = Math.round((x - ox) / CELL) - t.i + EDGE, b = Math.round((y - oy) / CELL) - t.j + EDGE; return a < 0 || b < 0 || a >= w || b >= h || sh.busy?.(x, y) ? 1 : f[b * w + a]; });
  g.setTransform(dpr, 0, 0, dpr, -X * dpr, -Y * dpr); sh.marks?.(g, Y, Y + t.ny * CELL); t.at = clock; if (!c.classList.contains('ready')) c.classList.add('ready');
}
let rest = 0, then = 0, lap = 0;
function tide(now) { // pick the tiles that most need drawing: blank ones first, then whichever has drifted furthest
  const dt = Math.min(60, now - then); then = now; if (!still) clock += dt / 1000 * DRIFT * clamp(260 / (lap || 1), .15, 1);
  const H = innerHeight, near = []; let blank = 0;
  for (const sh of Object.values(sheets)) { const [sx, sy] = sh.spot(); for (const t of sh.tiles) {
    const y = sy + t.j * CELL, x = sx + t.i * CELL, d = Math.max(0, y - H, -y - t.ny * CELL, (x - innerWidth) * 2, (-x - t.nx * CELL) * 2);
    if (d > H * 4 && t.at !== null) { t.c.width = t.c.height = 1; t.c.classList.remove('ready'); t.at = null; } else if (d < H * 1.3) { if (t.at === null) blank++; near.push([t.at === null ? 1e6 - d : (clock - t.at) * (d ? 1 : 3), sh, t]); }
  } }
  near.sort((a, b) => b[0] - a[0]); const t0 = performance.now(); let n = 0;
  if (blank) while (n < near.length && near[n][0] > 1e3 && performance.now() - t0 < 9) tile(...near[n++].slice(1));
  else if (!still && near.length && now >= rest) { tile(...near[0].slice(1)); const cost = performance.now() - t0; rest = now + Math.min(120, cost * 4); lap += ((Math.max(17, cost * 5)) * near.length * .6 - lap) * .05; }
}
const sink = d => d > 0 ? d * d / (d + 70) * 1.1 : 0; // real land sinks into the sea as it leaves its own map
function* survey() { // the page's depths: shallow round the islands, quiet behind words, and real coast running in and out of the crossing
  const mine = turn, W = main.clientWidth, H = main.offsetHeight, v = view, isles = [...document.querySelectorAll('[data-isle]')].map(el => ({ ...box(el), isle: ISLES[el.dataset.isle] })), calm = [...document.querySelectorAll('[data-calm]')].map(el => ({ ...box(el), much: +el.dataset.calm || 1 }));
  const cols = Math.ceil(W / CELL) + 2, rows = Math.ceil(H / CELL) + 2, sh = sheet({ scale: 8 * v.k / 26, spot: () => [0, main.offsetTop - scrollY] }, cols, rows), PAD = 26, { Q, S, V } = sh;
  for (const s of isles) { // distance to the nearest shore, worked out only near each island
    const j0 = Math.max(0, Math.floor(s.y / CELL) - PAD), n = Math.min(rows, Math.ceil((s.y + s.h) / CELL) + PAD) - j0, c = document.createElement('canvas'); c.width = cols; c.height = n; const g = c.getContext('2d', { willReadFrequently: true }); g.fillStyle = '#fff';
    s.isle.make().forEach(l => { if (l.coast) { trace(g, l.p.map(([a, b]) => [(s.x + a * s.w) / CELL, (s.y + b * s.w) / CELL - j0])); g.fill(); } });
    const a = g.getImageData(0, 0, cols, n).data, on = new Uint8Array(cols * n); for (let k = 0; k < on.length; k++) on[k] = a[k * 4 + 3] > 127; yield; const d = distance(on, cols, n); for (let k = 0; k < d.length; k++) if (d[k] < 60) { const q = j0 * cols + k; S[q] = Math.min(S[q], Math.max(0, d[k] * CELL - 2) / (phone() ? 20 : 34)); } yield;
  }
  const clearings = calm.map(b => [b.x + b.w / 2, b.y + b.h / 2, b.w / 2 + 20, b.h / 2 + 16, b.much]), hb = v.harbour;
  for (let j = 0, k = 0; j < rows; j++) {
    const y = j * CELL, by = clearings.filter(b => Math.abs(y - b[1]) < b[3] + 260), into = y < v.top + 60 && y > v.top - 420, out = y > v.foot - 60 && y < v.foot + 420;
    for (let i = 0; i < cols; i++, k++) {
      const x = i * CELL, w = into || out || y > hb.y - 300 ? .75 + noise(x / 75 + 40, y / 75) * .8 : 0; // uneven, so the shores look natural
      for (const b of by) { const R = Math.min(b[2], b[3]) * .8, q = Math.hypot(Math.max(0, Math.abs(x - b[0]) - b[2] + R), Math.max(0, Math.abs(y - b[1]) - b[3] + R)) - R; if (q > 270) continue; const m = noise(x / 170 + 5, y / 150) * .7 + noise(x / 60, y / 60 + 9) * .3; Q[k] *= 1 - b[4] * ease(clamp(1.1 - (q + (m - .35) * 170) / 190)); }
      if (into) V[k] = v.deep(x - v.from[0], y - v.from[1]) - sink((v.top - y) * w); if (out) V[k] = v.deep(x - v.until[0], y - v.until[1]) - sink((y - v.foot) * w);
      const d = sink(Math.max(hb.x + hb.in + (w - 1.1) * 150 - x, hb.y + 30 - y, y - hb.y - hb.h + 30) * w); if (d < 130 && y > v.foot) V[k] = Math.max(V[k], depth(hb.X0 + x / hb.k, hb.Y0 - y / hb.k) - d);
    }
    if (j % 10 === 9) yield;
  }
  if (mine !== turn) return;
  sh.mix = y => y < v.foot - 80 ? 0 : ease(clamp(1 - (y - v.foot) / 420)); sh.dx = v.from[0] - v.until[0]; sh.dy = v.from[1] - v.until[1];
  sh.busy = (x, y) => isles.some(s => x > s.x - 20 && x < s.x + s.w + 20 && y > s.y && y < s.y + s.h) || calm.some(b => b.much === 1 || b.h < 200 ? x > b.x - 14 && x < b.x + b.w + 14 && y > b.y - 8 && y < b.y + b.h + 14 : 0);
  sh.marks = (g, y0, y1) => { if (y1 > v.foot - 40 && y0 < v.foot + 260) { const m = g.createLinearGradient(0, v.foot, 0, v.foot + 200); m.addColorStop(0, C.magenta); m.addColorStop(1, 'rgb(176 32 122 / 0)'); dashed(g, v.track(v.until), m); } if (y1 > hb.y - 40 && y0 < hb.y + hb.h + 300) hb.marks(g); };
  lay('page', sh, sea, (y0, y1) => y0 > v.top + 20 && y1 < v.foot - 20);
}
function* chartRoom() { // the crossing's own sheet: the same sea, over the real islands
  const mine = turn, v = view, sh = sheet({ scale: 8 * v.k / 26, ox: v.from[0], oy: v.from[1], spot: () => { const top = cross.getBoundingClientRect(), y = Math.min(Math.max(top.top, 0), top.bottom - v.H); return [v.now[0], top.top > innerHeight * 2 ? 1e5 : y + v.now[1]]; } }, Math.ceil(v.w / CELL) + 1, Math.ceil(v.h / CELL) + 1);
  for (let j = 0, k = 0; j < sh.rows; j++) { for (let i = 0; i < sh.cols; i++, k++) sh.V[k] = v.deep(i * CELL, j * CELL); if (j % 6 === 5) yield; }
  if (mine !== turn) return; sh.marks = v.marks; lay('map', sh, map);
}
function soundings(ctx, gx, gy, x0, x1, y0, y1, p, q, at) { ctx.font = 'italic 11px "IBM Plex Mono", monospace'; ctx.fillStyle = C.ink; ctx.globalAlpha = .5; ctx.textAlign = 'center'; for (let b = Math.floor(y0 / gy) - 1; b < y1 / gy + 1; b++) for (let a = Math.floor(x0 / gx); a < x1 / gx; a++) { const x = (a + .15 + hash(a + p, b + q) * .7) * gx, y = (b + .15 + hash(b + q + 99, a + 9) * .7) * gy, v = at(x, y); if (v > .22 && v < .56) ctx.fillText(Math.round((LAND - v) * 90), x, y); } ctx.globalAlpha = 1; }
function* isleIn(el) { // each island has its own canvas, a little larger than its place so shadows and labels fit
  const isle = ISLES[el.dataset.isle], w = el.clientWidth, c = document.createElement('canvas'), M = 40, cw = w + M * 2, ch = w * isle.h + M * 2; c.width = cw * DPR; c.height = ch * DPR; c.style.cssText = `left:${-M}px;top:${-M}px;width:${cw}px;height:${ch}px`; const ctx = c.getContext('2d'); ctx.scale(DPR, DPR);
  yield* island(ctx, isle, M, M, w); isle.notes.forEach(([t, a, b]) => label(ctx, t, M + a * w, M + b * w + 4, t[0] === '2' ? C.magenta : C.ink, 'center')); el.replaceChildren(c); requestAnimationFrame(() => c.classList.add('ready'));
}

/* ---------- the ferry line down the page: one boat, all the way to the crossing ---------- */
const svg = document.querySelector('.line'), top2 = document.querySelector('.sail'), boat = top2.querySelector('.boat'), wash = boat.querySelector('.wake'); let line = [], miles = [], bend = 0, sailed = null, seen = null;
function curve(p) { const out = []; for (let i = 0; i < p.length - 1; i++) { const a = p[i - 1] || p[i], b = p[i], c = p[i + 1], e = p[i + 2] || c; for (let k = 0; k < 40; k++) { const t = k / 40, q = n => .5 * (2 * b[n] + (c[n] - a[n]) * t + (2 * a[n] - 5 * b[n] + 4 * c[n] - e[n]) * t * t + (3 * b[n] - a[n] - 3 * c[n] + e[n]) * t ** 3); out.push([q(0), q(1)]); } } out.push(p.at(-1)); return out; }
function route() {
  const W = main.clientWidth, H = main.offsetHeight, P = phone(), at = s => box(document.querySelector(s)), intro = at('.intro'), cof = at('#coffee'), bre = at('#breakfast'), bak = at('#baking'), mur = at('#mural'), mid = W * .955, v = view;
  const gap = (id, k) => { const w = at(id + ' .words'), i = at(id + ' .isle'); return w.x < i.x ? w.x + w.w + (i.x - w.x - w.w) * k : i.x + i.w + (w.x - i.x - i.w) * k; }; // open water between the words and the island
  const p = P ? [[W + 40, intro.y - 10], [mid, intro.y + 60], [mid + 2, intro.y + intro.h], [mid - 4, cof.y + cof.h * .3], [mid, cof.y + cof.h * .7], [mid + 4, bre.y + bre.h * .4], [mid - 4, bak.y], [mid, bak.y + bak.h * .6], [mid - 4, mur.y + mur.h * .3], [mid + 2, mur.y + mur.h * .7]]
    : [[W + 60, intro.y - 30], [W * .95, intro.y + intro.h * .5], [W * .7, intro.y + intro.h + 10], [gap('#coffee', .6), cof.y + cof.h * .4], [gap('#coffee', .72), cof.y + cof.h * .8], [gap('#breakfast', .55), bre.y + bre.h * .15], [gap('#breakfast', .5), bre.y + bre.h * .6], [gap('#breakfast', .1), bre.y + bre.h * .98], [gap('#baking', .4), bak.y + bak.h * .4], [gap('#baking', .6), bak.y + bak.h * .9], [at('.mural-text > div').x - W * .045, mur.y + mur.h * .2], [at('.mural-text > div').x - W * .04, mur.y + mur.h * .5]];
  const y = v.top, x = v.fx, f = v.fy, R = v.turn, [hx, hy] = v.head; // round the bend and onto the real route, heading north
  if (still) p.push([W + 70, mur.y + mur.h * .9]); else p.push([x + R * 2, y - v.H * .12], [x + R * 2.1, y + f * .55], [x + R * 1.85, y + f + R * .5], [x + R * .95 - hx * R * .5, y + f + R * 1.35], [x - hx * R * .85, y + f - hy * R * .85], [x, y + f]);
  line = curve(p); miles = [0]; for (let i = 1; i < line.length; i++) miles.push(miles[i - 1] + Math.hypot(line[i][0] - line[i - 1][0], line[i][1] - line[i - 1][1]));
  bend = line.findIndex(q => q[1] > y - v.H * .24); for (const e of [svg, top2]) { e.setAttribute('viewBox', `0 0 ${W} ${H}`); e.style.height = H + 'px'; } svg.querySelector('path').setAttribute('d', 'M' + line.map(q => q.map(n => n.toFixed(1))).join('L')); sailed = seen = null;
}
const reach = (list, d) => { let a = 0, b = list.length - 1; while (b - a > 1) { const m = a + b >> 1; if (list[m] > d) b = m; else a = m; } return [a, clamp((d - list[a]) / (list[b] - list[a] || 1))]; };
const along = d => { const [i, t] = reach(miles, d), b = line[Math.min(i + 1, line.length - 1)]; return [0, 1].map(n => line[i][n] + (b[n] - line[i][n]) * t); };
const docked = () => sailed && sailed.at >= miles.at(-1) - .5;
function sail() { // the ferry keeps level with a point just below the middle of the screen, then takes the bend as the crossing arrives
  if (still || !line.length) return; const s = scrollY - main.offsetTop, away = sailing !== null && sailing > view.start + 20; if (seen === s && sailed.done && !away) return; seen = s;
  const y = s + innerHeight * .56, s0 = line[bend][1] - innerHeight * .56; let want; if (away) want = miles.at(-1); else if (s >= s0) want = miles[bend] + (miles.at(-1) - miles[bend]) * clamp((s - s0) / (view.top - s0)); else { let i = 1; while (i < bend && line[i][1] < y) i++; want = miles[i - 1] + (miles[i] - miles[i - 1]) * clamp((y - line[i - 1][1]) / (line[i][1] - line[i - 1][1] || 1)); }
  const from = sailed ? sailed.at : want, step = want - from, now = Math.abs(step) > 1600 || s > view.foot - view.H || Math.abs(step) < .3 ? want : from + step * .14; sailed = { at: now, done: now === want };
  const p = along(now), q = along(now + 4), r = along(now - 4), pinned = Math.max(0, s - view.top); boat.setAttribute('transform', `translate(${p[0].toFixed(1)} ${(p[1] + pinned).toFixed(1)}) rotate(${(Math.atan2(q[1] - r[1], q[0] - r[0]) * 360 / TAU).toFixed(1)})`); wash.style.opacity = clamp(Math.abs(step) / 60, .15, .5);
  const over = docked() && s >= view.top - 1; boat.style.visibility = over ? 'hidden' : ''; ship.style.visibility = over ? '' : 'hidden';
}

/* ---------- J pod, from above ---------- */
const pod = document.querySelector('#pod'), pctx = pod.getContext('2d'); const HALF = [[0, 0], [.012, .3], [.05, .56], [.12, .82], [.22, .98], [.34, 1], [.48, .9], [.62, .66], [.76, .4], [.88, .2], [1, .1]];
const half = s => { for (let i = 1; i < HALF.length; i++) if (s <= HALF[i][0]) { const [a, b] = HALF[i - 1], [c, d] = HALF[i]; return b + (d - b) * (s - a) / (c - a); } return .1; };
function orca(ctx, at, s0, L, beat) { // at(s): point on the track; the body bends along it
  const w = L * .125, pt = (s, off) => { const a = at(s0 - s * L), b = at(s0 - s * L - 2), dx = a[0] - b[0], dy = a[1] - b[1], l = Math.hypot(dx, dy) || 1; return [a[0] - dy / l * off, a[1] + dx / l * off]; };
  const blob = (list, fill, line = 1.3, alpha = 1) => { trace(ctx, list); ctx.globalAlpha = alpha; ctx.fillStyle = fill; ctx.fill(); if (line) { ctx.lineWidth = line; ctx.strokeStyle = C.ink; ctx.stroke(); } ctx.globalAlpha = 1; };
  const side = (m, q) => q.map(([s, o]) => pt(s, o * w * m)), body = []; for (let i = 0; i <= 40; i++) { const s = (i / 40) ** 1.25; body.push([s, half(s)]); }
  const outline = [...side(1, body), ...side(-1, body).reverse()];
  ctx.save(); ctx.shadowColor = C.shallow; ctx.shadowBlur = L * .22 * DPR; blob(outline, C.shallow, 0); ctx.restore();
  ctx.save(); ctx.translate(L * .035, L * .05); blob(outline, C.ink, 0, .1); ctx.restore();
  for (const m of [1, -1]) { blob(side(m, smooth([[.2, .7], [.235, 1.35], [.3, 2.0], [.375, 2.25], [.42, 2.05], [.39, 1.5], [.33, .8]], 3)), C.ink, 1); const k = beat; blob(side(m, smooth([[.95, 0], [.965, .35], [.99 + .02 * k, 1.1], [1.06 + .03 * k, 1.75], [1.1 + .03 * k, 1.8], [1.075, 1.0], [1.055, .4], [1.07, 0]], 3)), C.ink, 1); }
  blob(outline, C.ink, 1);
  for (const m of [1, -1]) { blob(side(m, smooth([[.085, .42], [.1, .62], [.15, .74], [.19, .66], [.17, .5], [.12, .42]], 3)), C.paper, 0); blob(side(m, smooth([[.5, .08], [.485, .5], [.52, .74], [.585, .62], [.6, .3], [.63, .1]], 3)), '#8d9ba1', 0); }
  blob([...side(1, [[.38, 0], [.42, .1], [.5, .07]]), pt(.555, 0), ...side(-1, [[.5, .07], [.42, .1]])], '#2f3d45', .8); ctx.lineWidth = .8; ctx.strokeStyle = C.paper; ctx.globalAlpha = .5; trace(ctx, [pt(.385, 0), pt(.545, 0)], false); ctx.stroke(); ctx.globalAlpha = 1;
}
const PODS = [[0, 0, 1, 0], [.85, -.7, .78, 1.9], [.95, .64, .86, 3.2], [.05, .8, .47, 4.4], [1.8, -.08, .68, 5.5]]; // lengths behind the leader, to its side, size, rhythm
let lane = [], laps = [];
function podTrack() { // in from the left under the baking, across the page, and out past the ferry
  const W = pod.clientWidth, H = pod.clientHeight, up = H - pod.parentElement.offsetHeight, h = phone() ? box(document.querySelector('.mural-text')).y - box(pod.parentElement).y : H - up; pod.done = null; pod.room = h;
  lane = curve((phone() ? [[-1.1, .3], [-.5, .12], [-.1, .16], [.25, .42], [.6, .62], [.85, .66], [1.1, .56]] : [[-.45, -.08], [-.15, -.12], [.08, -.02], [.24, .17], [.38, .38], [.55, .58], [.78, .65], [1.06, .53]]).map(([x, y]) => [x * W, up + y * h])); laps = [0]; for (let i = 1; i < lane.length; i++) laps.push(laps[i - 1] + Math.hypot(lane[i][0] - lane[i - 1][0], lane[i][1] - lane[i - 1][1]));
}
const lanePoint = d => { const [i, t] = reach(laps, d), a = lane[i], b = lane[i + 1] || a; return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]; };
const swim = off => d => { const a = lanePoint(d), c = lanePoint(d - 70), e = lanePoint(d + 70), x = e[0] - c[0], y = e[1] - c[1], l = Math.hypot(x, y) || 1; return [a[0] - y / l * off, a[1] + x / l * off]; };
function drawPod(now) {
  const r = pod.getBoundingClientRect(); if (!lane.length || r.bottom < 0 || r.top > innerHeight || (still && pod.done === size)) return; pod.done = size; const W = pod.clientWidth, H = pod.clientHeight, dpr = Math.min(DPR, 1.5); if (pod.width !== Math.round(W * dpr) || pod.height !== Math.round(H * dpr)) { pod.width = Math.round(W * dpr); pod.height = Math.round(H * dpr); }
  pctx.setTransform(dpr, 0, 0, dpr, 0, 0); pctx.clearRect(0, 0, W, H); const P = phone(), t = still ? 0 : now / 1000, m = pod.parentElement.getBoundingClientRect(), p = still ? .5 : clamp((innerHeight - m.top) / (innerHeight + (P ? pod.room : m.height))), K = P ? Math.min(W * .38, pod.room * .42) : Math.min(W * .175, innerHeight * .34);
  const x0 = lane.findIndex(q => q[0] > W * (P ? .3 : .24)), x1 = lane.findIndex(q => q[0] > W * (P ? .84 : .53)), lead = laps[x0] + (laps[x1] - laps[x0]) * p;
  pctx.save(); pctx.setLineDash([7, 6]); pctx.lineWidth = 1.3; pctx.strokeStyle = C.ink; pctx.globalAlpha = .55; trace(pctx, lane, false); pctx.stroke(); pctx.restore();
  for (const [back, side, k, f] of PODS) orca(pctx, swim(side * K + Math.sin(t * .5 + f) * 5), lead - back * K + Math.sin(t * .35 + f) * 10, K * k, Math.sin(t * 1.6 + f));
  const [a, b] = swim(0)(lead + 26); label(pctx, 'J pod', Math.min(a, W - 60), b + 30);
}

/* ---------- the crossing: a chart of the real islands ---------- */
const raw = Uint8Array.from(atob(ISLANDS.data), c => c.charCodeAt(0)), I = ISLANDS;
const depth = (X, Y) => { const u = (X - I.x) / I.step, v = (I.y - Y) / I.step, i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j, w = t => [(1 - t) ** 3 / 6, (3 * t ** 3 - 6 * t * t + 4) / 6, (-3 * t ** 3 + 3 * t * t + 3 * t + 1) / 6, t ** 3 / 6], p = w(a), q = w(b); let s = 0; for (let m = 0; m < 4; m++) for (let n = 0; n < 4; n++) s += p[n] * q[m] * raw[clamp(j + m - 1, 0, I.ny - 1) * I.nx + clamp(i + n - 1, 0, I.nx - 1)]; return s - 128; };
const flare = (ctx, x, y, s = 1) => { ctx.save(); ctx.translate(x, y); ctx.scale(s, s); ctx.fillStyle = C.magenta; ctx.strokeStyle = C.paper; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(0, -28); ctx.bezierCurveTo(9, -14, 7, -4, 0, 0); ctx.bezierCurveTo(-7, -4, -9, -14, 0, -28); ctx.stroke(); ctx.fill(); ctx.beginPath(); ctx.arc(0, 0, 3, 0, TAU); ctx.fill(); ctx.restore(); };
const dashed = (ctx, pts, ink = C.magenta, skip = 0) => { ctx.save(); ctx.setLineDash([9, 6]); ctx.lineDashOffset = skip; ctx.strokeStyle = ink; ctx.globalAlpha = .8; ctx.lineWidth = 1.6; trace(ctx, pts, false); ctx.stroke(); ctx.restore(); };
const cross = document.querySelector('.crossing'), map = document.querySelector('#map'), ship = document.querySelector('.ship'), steps = [...cross.querySelectorAll('li')];
const course = (() => { // the way in from the south, eased into the ferry's real track
  const p = [[-1500, -10600], [-1650, -9000], [-1780, -7900], [-1960, -6900], [-2200, -6050], [-2480, -5400], [-2700, -4980], ...I.course.slice(4)]; let q = []; p.forEach((b, i) => { if (!i) return q.push(b); const a = p[i - 1], n = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 90); for (let k = 1; k <= n; k++) q.push([0, 1].map(m => a[m] + (b[m] - a[m]) * k / n)); });
  for (let n = 0; n < 60; n++) q = q.map((b, i) => i && b[1] < -3600 ? [0, 1].map(m => (q[i - 1][m] + b[m] * 2 + q[i + 1][m]) / 4) : b); return q;
})();
const run = [0]; for (let i = 1; i < course.length; i++) run.push(run[i - 1] + Math.hypot(course[i][0] - course[i - 1][0], course[i][1] - course[i - 1][1]));
const spot = d => { let i = run.findIndex(r => r > d); if (i < 1) i = d <= 0 ? 1 : run.length - 1; const t = clamp((d - run[i - 1]) / (run[i] - run[i - 1])); return [0, 1].map(n => course[i - 1][n] + (course[i][n] - course[i - 1][n]) * t); };
let view, sailing = null; const harbour = document.querySelector('.harbour');
function plot() { // where the map sits: the ferry stays put on the screen and the islands slide by. Its first and last views carry on into the page.
  const W = main.clientWidth, H = cross.firstElementChild.clientHeight, P = phone(), k = Math.max(W / 8000, H / 5400), fx = Math.round(W * (P ? .5 : .62)), fy = Math.round(H * (P ? H < 500 ? .6 : .6 : .54)), dock = run.at(-1) - 40, start = still ? 3300 + (dock - 3300) * .62 : 3300, end = still ? start : dock, c = box(cross), snap = n => Math.round(n / CELL) * CELL;
  const top = c.y, foot = c.y + c.h, [sx, sy] = spot(start), from = [snap(fx - (sx + 3450) * k - fx), snap(top + fy - (100 - sy) * k - fy)], X0 = sx - (fx - from[0]) / k, Y0 = sy + (top + fy - from[1]) / k; // sheet's corner: page pixels, and metres
  const to = (x, y) => [(x - X0) * k, (Y0 - y) * k], shift = d => { const a = to(...spot(d)); return [fx - a[0], fy - a[1]]; }, last = shift(end), until = [last[0], foot - H + last[1]], a = spot(start), b = spot(start + 60), l = Math.hypot(b[0] - a[0], b[1] - a[1]), route1 = course.filter((q, i) => run[i] > start);
  view = { W, H, k, fx, fy, top, foot, start, end, from, until, shift, now: shift(start), to, head: [(b[0] - a[0]) / l, (a[1] - b[1]) / l], turn: P ? Math.min(50, H * .09) : Math.min(76, H * .09), w: (700 - X0) * k + W - fx + CELL, h: (Y0 - sy) * k + H - fy + CELL, deep: (x, y) => { let v = depth(X0 + x / k, Y0 - y / k); const q = view.keep; if (q && v > -30 && x > q.x0 && x < q.x1 && y < q.y1) { let d = 1e9; for (const p of q.p) d = Math.min(d, Math.hypot(p[0] - x, p[1] - y)); v = Math.min(v, (d - 34) * .9); } return v; }, /* the land keeps clear of the bend */ track: o => route1.map(q => to(...q).map((n, i) => n + o[i])) };
  const e = harbour.getBoundingClientRect(), m = box(harbour), hk = P ? .2 : .27, bx = m.x + m.w * (P ? .55 : .48), by = m.y + m.h * .5, hx = -335 - bx / hk, hy = 290 + by / hk, ht = (x, y) => [(x - hx) * hk, (hy - y) * hk];
  view.harbour = { ...m, in: P ? -400 : 120, k: hk, X0: hx, Y0: hy, marks: g => { const n = g.createLinearGradient(0, m.y + m.h, 0, m.y + m.h + 90); n.addColorStop(0, C.magenta); n.addColorStop(1, 'rgb(176 32 122 / 0)'); dashed(g, course.slice(-60).map(q => ht(...q)), n); const b = ht(-335, 290), d = ht(30, -60); flare(g, ...b, 1.5); label(g, 'Sturdies Bay Bakery', b[0] - 16, b[1] - 24, C.magenta, 'right'); label(g, '44 Madrona Dr', b[0] - 16, b[1] - 9, C.magenta, 'right'); label(g, 'Ferry terminal', d[0] + 16, d[1] - 12); } };
  sailing = null;
}
function charted() { // names and the route on the crossing's sheet, starting with the bend that the page's line arrives on
  const v = view, i = still ? -1 : line.findIndex(q => q[1] > v.top - 30), tail = i < 0 ? [] : line.slice(i).map(q => [q[0] - v.from[0], q[1] - v.from[1]]), all = [...tail, ...(still ? course.map(q => v.to(...q)) : v.track([0, 0]))], skip = i < 0 ? 0 : miles[i] % 15;
  if (tail.length) { const p = tail.concat(line.slice(bend, i).map(q => [q[0] - v.from[0], q[1] - v.from[1]])).filter((q, n) => n % 5 === 0), xs = p.map(q => q[0]); v.keep = { p, x0: Math.min(...xs) - 140, x1: Math.max(...xs) + 140, y1: Math.max(...p.map(q => q[1])) + 140 }; }
  v.marks = g => { dashed(g, all, C.magenta, skip); label(g, 'Galiano Island', ...v.to(-2650, 850), C.ink, 'center'); label(g, 'Mayne Island', ...v.to(1750, -3500), C.ink, 'center'); label(g, 'Active Pass', ...v.to(-1000, -2180), C.ink, 'center'); const b = v.to(-335, 290); flare(g, ...b); label(g, 'Bakery', b[0] - 14, b[1] - 12, C.magenta, 'right'); };
}
function cruise() {
  const s = scrollY - main.offsetTop, v = view, on = s > v.top - innerHeight * 1.4 && s < v.foot + 50, p = still ? 0 : clamp((s - v.top) / ((v.foot - v.top - v.H) * .97)), want = !still && !docked() && on && sailing !== null && s >= v.top ? v.start : v.start + (v.end - v.start) * p; if (sailing === want) return;
  sailing = sailing === null || !on || Math.abs(want - sailing) < 1 ? want : sailing + (want - sailing) * (s < v.top + 60 ? .35 : .12); v.now = v.shift(sailing);
  const b = v.to(...spot(Math.min(run.at(-1) - 1, sailing + 60))), c = v.to(...spot(sailing - (sailing < v.start + 60 ? 0 : 60)));
  map.style.transform = `translate3d(${v.now[0].toFixed(1)}px,${v.now[1].toFixed(1)}px,0)`; ship.style.transform = `translate(${v.fx}px,${v.fy}px) rotate(${(Math.atan2(b[1] - c[1], b[0] - c[0]) * 360 / TAU).toFixed(1)}deg)`;
  const n = p < .3 ? 0 : p < .72 ? 1 : 2; steps.forEach((e, i) => e.classList.toggle('on', i === n));
}

/* ---------- run ---------- */
const links = [...document.querySelectorAll('.rail-nav a')], parts = [...document.querySelectorAll('main > section, main > #menu')]; let size = '', here = null, was = -1;
function build() { // draw everything for this width; done again only if the page changes shape
  const now = main.clientWidth + ' ' + main.offsetHeight; if (now === size) return; size = now; turn++; jobs = []; DPR = Math.min(devicePixelRatio || 1, 2);
  plot(); route(); charted(); podTrack(); job(document.querySelector('.hero'), survey); document.querySelectorAll('[data-isle]').forEach(el => job(el, () => isleIn(el))); job(cross, chartRoom); go();
}
function frame(now) {
  sail(); cruise(); drawPod(now); tide(now);
  if (was !== scrollY) { was = scrollY; const part = parts.filter(p => p.getBoundingClientRect().top <= innerHeight * .4).pop(); if (part !== here) { here = part; links.forEach(a => part && a.hash === '#' + part.id ? a.setAttribute('aria-current', 'true') : a.removeAttribute('aria-current')); } }
  requestAnimationFrame(frame);
}
let wait; const soon = ms => { clearTimeout(wait); wait = setTimeout(build, ms); };
Promise.race([document.fonts?.ready, new Promise(d => setTimeout(d, 1500))]).then(() => { build(); requestAnimationFrame(frame); new ResizeObserver(() => soon(250)).observe(main); });
})();
