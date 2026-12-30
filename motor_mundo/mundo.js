/* Formato «mundo animado» vertical (1080×1920, 30 fps).
   Un solo mundo ilustrado: una calle nocturna que la cámara recorre sin cortes, un tablero arriba que se llena
   con la narración y subtítulos de 1 a 3 palabras. Todo sale de draw(t): cada cuadro es independiente (se puede
   renderizar en paralelo). La historia (mundo_plan.json) la arma build_mundo.py. */
'use strict';
const W = 1080, H = 1920, GY = 1180;            // GY: la banqueta en pantalla (la cámara pivotea ahí)
const C = document.getElementById('c');
const ctx = C.getContext('2d');
const PAL = {
  sky0: '#050719', sky1: '#0E132F', bld: ['#1B2146', '#20264B', '#242A4E'], floor: '#070C20',
  gold: '#C9AB6E', goldHi: '#E2C27A', taxi: '#E7BE48', card: '#121D33', text: '#F4F4F7', text2: '#8A90A8',
  cream: '#E7DCC8', green: '#37975A', blueTag: '#22336E', red: '#C0392B',
};
const RES = 1.5;                               // resolución de los sprites (para acercamientos)
const LOT_DX = 560; let GOAL_X = 2560, MAP = {x: 1540, z: 0.45};   // se recalculan según el número de lotes (3 a 6)
let P = null, SPR = {}, BG = {}, ASSETS = {};

// ───────────────────────── utilidades ─────────────────────────
const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));
const lerp = (a, b, k) => a + (b - a) * k;
const easeIO = x => (x = clamp(x), x < .5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2);
const easeOut = x => 1 - Math.pow(1 - clamp(x), 3);
const backOut = x => { x = clamp(x); const c1 = 1.25, c3 = c1 + 1; return 1 + c3 * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2); };
function rnd(seed) { let s = seed >>> 0 || 1; return () => (s = (s * 1664525 + 1013904223) >>> 0) / 4294967296; }
function rr(g, x, y, w, h, r) { r = Math.min(r, w / 2, h / 2); g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r);
  g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); }
function font(g, size, weight = 800, ls = 0) { g.font = `${weight} ${size}px PJS`; g.letterSpacing = `${ls}px`; }
function canvas(w, h) { const c = document.createElement('canvas'); c.width = Math.ceil(w); c.height = Math.ceil(h); return c; }
const FIT = {};                                // textos que hubo que achicar (los reporta «hoja»)
function fitFont(g, text, size, weight, maxW, ls = 0) { const size0 = size; font(g, size, weight, ls); let w = g.measureText(text).width;
  while (w > maxW && size > 12) { size -= 1; font(g, size, weight, ls); w = g.measureText(text).width; } if (size < size0 * 0.72) FIT[text] = `${size0} → ${size} px`; return size; }
function rhombus(g, x, y, r) { g.beginPath(); g.moveTo(x, y - r); g.lineTo(x + r, y); g.lineTo(x, y + r); g.lineTo(x - r, y); g.closePath(); g.fill(); }
function checkMark(g, x, y, s, color = '#fff', lw = 6) { g.strokeStyle = color; g.lineWidth = lw; g.lineCap = 'round'; g.lineJoin = 'round';
  g.beginPath(); g.moveTo(x - s * .45, y); g.lineTo(x - s * .12, y + s * .32); g.lineTo(x + s * .5, y - s * .35); g.stroke(); }
// Texto con segmentos *dorados*.
function richText(g, text, cx, y, size, weight, base, accent, maxW) {
  const parts = text.split('*'); const plain = parts.join('');
  size = fitFont(g, plain, size, weight, maxW); let w = g.measureText(plain).width; let x = cx - w / 2;
  g.textAlign = 'left'; g.textBaseline = 'alphabetic';
  parts.forEach((p, i) => { g.fillStyle = i % 2 ? accent : base; g.fillText(p, x, y); x += g.measureText(p).width; });
  return size;
}
// Contorno blanco grueso alrededor de un sprite (6-8 px), como en el formato.
function outlined(src, px) {
  const o = canvas(src.width + px * 2, src.height + px * 2), g = o.getContext('2d');
  const sil = canvas(src.width, src.height), s = sil.getContext('2d');
  s.drawImage(src, 0, 0); s.globalCompositeOperation = 'source-in'; s.fillStyle = '#FFFFFF'; s.fillRect(0, 0, sil.width, sil.height);
  for (let a = 0; a < 24; a++) { const an = a / 24 * Math.PI * 2; g.drawImage(sil, px + Math.cos(an) * px, px + Math.sin(an) * px); }
  g.drawImage(src, px, px); o.pad = px; return o;
}

// ───────────────────────── tiempo y eventos ─────────────────────────
let EV = [];
function evs(kind) { return EV.filter(e => e.do === kind); }
function lastBefore(list, t) { let r = null; for (const e of list) { if (e.t <= t) r = e; else break; } return r; }
function speaking(t) { const s = P.speech; let lo = 0, hi = s.length - 1;
  while (lo <= hi) { const m = (lo + hi) >> 1; if (s[m][1] < t) lo = m + 1; else if (s[m][0] > t) hi = m - 1; else return true; } return false; }

function lotX(i) { return LOT_DX * (i + 1); }
function camTarget(e) {
  if (e.target === 'map') return {x: MAP.x, z: MAP.z};
  if (e.target === 'home') return {x: (e.dx || 0), z: e.zoom || 1};
  if (e.target === 'goal') return {x: GOAL_X - 150, z: e.zoom || 1};
  return {x: lotX(e.target) - 120 + (e.dx || 0), z: e.zoom || 1};
}
// Movimientos de cámara y de personajes: cada uno parte de donde iba el anterior (aunque lo interrumpa).
function track(moves, t, init) {
  let from = init, to = init, t0 = -1, dur = 0;
  const val = time => { const k = dur > 0 ? easeIO((time - t0) / dur) : 1; const o = {}; for (const key in to) o[key] = lerp(from[key], to[key], k); return o; };
  for (const m of moves) { if (m.t > t) break; from = val(m.t); to = m.to; t0 = m.t; dur = m.dur; }
  return val(t);
}
let CAM_MOVES = [], PRES_MOVES = [], ROUNDS = [];
function prepare() {
  const n = P.world.lots.length; GOAL_X = LOT_DX * n + 320; { const span = GOAL_X + 420 - 340; MAP = {x: (GOAL_X + 420 + 340) / 2, z: W / span}; }
  EV = P.events.slice().sort((a, b) => a.t - b.t);
  const rounds = evs('round');
  ROUNDS = rounds.map((r, k) => {
    const nextCam = EV.find(e => e.t > r.t + 0.1 && (e.do === 'round' || e.do === 'camera'));
    return Object.assign({}, r, {t1: nextCam ? nextCam.t : P.dur, last: k === rounds.length - 1});
  });
  CAM_MOVES = [];
  PRES_MOVES = [];
  for (const e of EV) {
    if (e.do === 'camera') CAM_MOVES.push({t: e.t, dur: e.dur || 0, to: camTarget(e)});
    if (e.do === 'round') { CAM_MOVES.push({t: e.t - 0.35, dur: 0.9, to: {x: lotX(e.lot) - 120, z: 1}});
      PRES_MOVES.push({t: e.t - 0.35, dur: 0.9, to: {x: lotX(e.lot) - 330}}); }
    if (e.do === 'actor' && e.who === 'presenter' && e.x !== undefined) PRES_MOVES.push({t: e.t, dur: e.dur || 0, to: {x: e.x}});
    if (e.do === 'camera' && e.target === 'home') PRES_MOVES.push({t: e.t, dur: e.dur || 0, to: {x: -330}});
  }
  CAM_MOVES.sort((a, b) => a.t - b.t); PRES_MOVES.sort((a, b) => a.t - b.t);
}
function camera(t) { const c = track(CAM_MOVES, t, {x: 0, z: 1}); return c; }
function toScreen(cam, wx, wy) { return [W / 2 + (wx - cam.x) * cam.z, GY + wy * cam.z]; }

// ───────────────────────── sprites ─────────────────────────
function signPill(g, cx, y, text, size = 26) {
  const h = size + 26; size = fitFont(g, text, size, 800, 350, 1); const w = g.measureText(text).width + 44;
  rr(g, cx - w / 2, y, w, h, h / 2); g.fillStyle = PAL.card; g.fill(); g.lineWidth = 3; g.strokeStyle = PAL.gold; g.stroke();
  g.fillStyle = PAL.text; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(text, cx, y + h / 2 + 1);
  return {x: cx - w / 2, y, w, h};
}
function windowGrid(g, x0, y0, cols, rows, w, h, gx, gy, lit, seed) {
  const r = rnd(seed);
  for (let i = 0; i < cols; i++) for (let j = 0; j < rows; j++) {
    rr(g, x0 + i * (w + gx), y0 + j * (h + gy), w, h, 4);
    g.fillStyle = r() < lit ? '#F2D48A' : '#2C3560'; g.fill();
  }
}
const ALIAS = {restaurante: 'comedor', columnas: 'notaria', archivo: 'registro', torre: 'sat'};
const TYPES = ['restaurante', 'columnas', 'archivo', 'gobierno', 'torre', 'casa', 'tienda', 'fabrica', 'escuela', 'hospital', 'banco', 'almacen', 'panel'];
// Íconos para el edificio «panel» (y para la fachada de «tienda» y «almacen»). Se dibujan centrados en 0,0 con radio ~50.
function drawIcon(g, name, col) {
  g.fillStyle = col; g.strokeStyle = col; g.lineWidth = 9; g.lineCap = 'round'; g.lineJoin = 'round';
  const L = (...p) => { g.beginPath(); g.moveTo(p[0], p[1]); for (let i = 2; i < p.length; i += 2) g.lineTo(p[i], p[i + 1]); };
  const O = (x, y, r) => { g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); };
  const D = {
    moneda: () => { O(0, 0, 44); g.stroke(); font(g, 54, 800); g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(P.coin || '$', 0, 3); },
    foco: () => { O(0, -12, 32); g.stroke(); L(-12, 30, 12, 30); g.stroke(); L(-8, 46, 8, 46); g.stroke(); },
    libro: () => { L(0, -30, -46, -38, -46, 32, 0, 40, 46, 32, 46, -38); g.closePath(); g.stroke(); L(0, -30, 0, 40); g.stroke(); },
    corazon: () => { g.beginPath(); g.moveTo(0, 42); g.bezierCurveTo(-70, -6, -40, -58, 0, -24); g.bezierCurveTo(40, -58, 70, -6, 0, 42); g.fill(); },
    reloj: () => { O(0, 0, 44); g.stroke(); L(0, -24, 0, 0, 18, 12); g.stroke(); },
    candado: () => { rr(g, -34, -8, 68, 52, 10); g.fill(); g.beginPath(); g.arc(0, -10, 22, Math.PI, 0); g.stroke(); },
    grafica: () => { rr(g, -44, 8, 22, 34, 4); g.fill(); rr(g, -11, -14, 22, 56, 4); g.fill(); rr(g, 22, -42, 22, 84, 4); g.fill(); },
    telefono: () => { rr(g, -26, -46, 52, 92, 12); g.stroke(); L(-6, 32, 6, 32); g.stroke(); },
    documento: () => { rr(g, -34, -46, 68, 92, 8); g.stroke(); L(-16, -18, 16, -18); g.stroke(); L(-16, 4, 16, 4); g.stroke(); L(-16, 26, 4, 26); g.stroke(); },
    personas: () => { O(-20, -20, 18); g.fill(); O(24, -14, 15); g.fill(); g.beginPath(); g.arc(-20, 40, 30, Math.PI, 0); g.fill(); g.beginPath(); g.arc(26, 40, 22, Math.PI, 0); g.fill(); },
    estrella: () => { g.beginPath(); for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5, r = i % 2 ? 20 : 48; g.lineTo(Math.cos(a) * r, Math.sin(a) * r); } g.closePath(); g.fill(); },
    engrane: () => { for (let i = 0; i < 8; i++) { g.save(); g.rotate(i * Math.PI / 4); rr(g, -9, -50, 18, 22, 4); g.fill(); g.restore(); } g.lineWidth = 16; O(0, 0, 28); g.stroke(); },
    mundo: () => { O(0, 0, 44); g.stroke(); g.beginPath(); g.ellipse(0, 0, 18, 44, 0, 0, Math.PI * 2); g.stroke(); L(-44, 0, 44, 0); g.stroke(); },
    carrito: () => { L(-48, -32, -32, -32, -20, 18, 32, 18, 44, -18, -28, -18); g.stroke(); O(-12, 38, 8); g.fill(); O(26, 38, 8); g.fill(); },
    alerta: () => { L(0, -44, 48, 40, -48, 40); g.closePath(); g.stroke(); L(0, -10, 0, 12); g.stroke(); O(0, 26, 5); g.fill(); },
    paloma: () => { L(-38, 4, -10, 32, 42, -30); g.lineWidth = 14; g.stroke(); },
    casa: () => { L(-46, 2, 0, -42, 46, 2); g.stroke(); rr(g, -30, 2, 60, 42, 4); g.fill(); },
    cohete: () => { g.beginPath(); g.moveTo(0, -50); g.quadraticCurveTo(34, -10, 18, 28); g.lineTo(-18, 28); g.quadraticCurveTo(-34, -10, 0, -50); g.fill(); L(-22, 16, -36, 40); g.stroke(); L(22, 16, 36, 40); g.stroke(); L(0, 40, 0, 50); g.stroke(); },
  };
  if (!D[name]) throw new Error('ícono desconocido: ' + name + ' (hay: ' + Object.keys(D).join(', ') + ')');
  D[name]();
}
function makeBuilding(type, label, opt = {}) {
  type = ALIAS[type] || type; const col = opt.color, icon = (g, x, y, k, c) => { g.save(); g.translate(x, y); g.scale(k, k); drawIcon(g, opt.icon, c); g.restore(); };
  const BW = 420, BH = 360, c = canvas(BW * RES, BH * RES), g = c.getContext('2d'); g.scale(RES, RES);
  const cx = BW / 2, base = BH; let sign;
  g.lineJoin = 'round';
  if (type === 'comedor') {
    g.fillStyle = PAL.cream; rr(g, 30, 120, 360, 240, 10); g.fill();
    g.fillStyle = '#CDBFA6'; g.fillRect(30, 120, 360, 18);
    // toldo a rayas
    for (let i = 0; i < 9; i++) { g.fillStyle = i % 2 ? PAL.cream : '#C8553D'; g.beginPath(); g.moveTo(50 + i * 36, 200);
      g.lineTo(86 + i * 36, 200); g.lineTo(86 + i * 36, 232); g.quadraticCurveTo(68 + i * 36, 248, 50 + i * 36, 232); g.closePath(); g.fill(); }
    g.fillStyle = '#6B4A35'; rr(g, 175, 260, 70, 100, 8); g.fill();
    g.fillStyle = '#F2D48A'; rr(g, 70, 262, 80, 64, 6); g.fill(); rr(g, 270, 262, 80, 64, 6); g.fill();
    g.strokeStyle = '#6B4A35'; g.lineWidth = 4; g.beginPath(); g.moveTo(110, 262); g.lineTo(110, 326); g.moveTo(310, 262); g.lineTo(310, 326); g.stroke();
    // cuchara y tenedor
    g.fillStyle = '#6B4A35'; g.beginPath(); g.ellipse(196, 168, 9, 13, 0, 0, Math.PI * 2); g.fill(); g.fillRect(193, 176, 6, 26);
    g.fillRect(218, 156, 4, 18); g.fillRect(224, 156, 4, 18); g.fillRect(230, 156, 4, 18); g.fillRect(218, 172, 16, 5); g.fillRect(223, 176, 6, 26);
    sign = signPill(g, cx, 66, label, 26);
  } else if (type === 'notaria') {
    g.fillStyle = '#D8D2C2'; g.fillRect(40, 150, 340, 190);
    g.fillStyle = '#BFB8A6'; g.fillRect(20, 330, 380, 30); g.fillRect(34, 318, 352, 14);
    g.fillStyle = '#E6E0D0'; g.beginPath(); g.moveTo(24, 150); g.lineTo(210, 70); g.lineTo(396, 150); g.closePath(); g.fill();
    g.fillStyle = '#BFB8A6'; g.fillRect(24, 146, 372, 12);
    for (let i = 0; i < 5; i++) { const x = 62 + i * 70; g.fillStyle = '#F1ECDF'; g.fillRect(x, 160, 30, 160); g.fillStyle = '#CFC8B6'; g.fillRect(x + 20, 160, 6, 160); }
    // pluma
    g.save(); g.translate(210, 118); g.rotate(-0.5); g.fillStyle = PAL.goldHi; g.beginPath(); g.ellipse(0, 0, 9, 30, 0, 0, Math.PI * 2); g.fill();
    g.strokeStyle = '#8C6A2A'; g.lineWidth = 2; g.beginPath(); g.moveTo(0, -26); g.lineTo(0, 34); g.stroke(); g.restore();
    sign = signPill(g, cx, 14, label, 26);
  } else if (type === 'registro') {
    g.fillStyle = '#8E5B4A'; rr(g, 40, 110, 340, 250, 8); g.fill();
    g.fillStyle = '#7A4C3D'; g.fillRect(40, 110, 340, 20);
    for (let i = 0; i < 3; i++) for (let j = 0; j < 4; j++) {
      const x = 66 + i * 100, y = 146 + j * 50; g.fillStyle = '#C9B48F'; rr(g, x, y, 88, 40, 6); g.fill();
      g.fillStyle = '#6B4A35'; rr(g, x + 32, y + 15, 24, 9, 4); g.fill(); g.fillStyle = '#F4F0E6'; g.fillRect(x + 10, y + 8, 18, 10);
    }
    g.fillStyle = '#4A3028'; rr(g, 180, 318, 60, 42, 6); g.fill();
    sign = signPill(g, cx, 54, label, 24);
  } else if (type === 'gobierno') {
    g.fillStyle = '#D9D4C7'; g.fillRect(40, 170, 340, 190);
    g.fillStyle = '#C5BFB0'; g.fillRect(30, 160, 360, 16); g.fillRect(30, 344, 360, 16);
    g.fillStyle = '#E6E1D5'; g.beginPath(); g.arc(210, 160, 70, Math.PI, 0); g.fill(); g.fillRect(140, 150, 140, 12);
    g.strokeStyle = '#8A8577'; g.lineWidth = 3; g.beginPath(); g.moveTo(210, 90); g.lineTo(210, 54); g.stroke();
    g.fillStyle = PAL.goldHi; g.beginPath(); g.moveTo(212, 54); g.lineTo(246, 63); g.lineTo(212, 72); g.closePath(); g.fill();
    windowGrid(g, 62, 196, 2, 2, 44, 52, 18, 26, 0.7, 7); windowGrid(g, 254, 196, 2, 2, 44, 52, 18, 26, 0.7, 9);
    // constancia gigante con sello
    g.fillStyle = '#FFFFFF'; rr(g, 172, 200, 76, 104, 6); g.fill();
    g.fillStyle = '#B8BCCB'; for (let k = 0; k < 4; k++) g.fillRect(182, 216 + k * 14, 56, 5);
    g.fillStyle = PAL.red; g.beginPath(); g.arc(226, 282, 14, 0, Math.PI * 2); g.fill();
    g.fillStyle = '#5E584C'; rr(g, 188, 316, 44, 44, 4); g.fill();
    sign = signPill(g, cx, 0, label, 26);
  } else if (type === 'sat') {
    g.fillStyle = '#2F5E92'; rr(g, 60, 40, 300, 320, 10); g.fill();
    for (let i = 0; i < 5; i++) for (let j = 0; j < 7; j++) { g.fillStyle = (i * 7 + j) % 5 === 0 ? '#9CC3EA' : '#4D80B8'; rr(g, 78 + i * 56, 90 + j * 36, 46, 28, 3); g.fill(); }
    g.fillStyle = 'rgba(255,255,255,.18)'; g.beginPath(); g.moveTo(60, 40); g.lineTo(180, 40); g.lineTo(60, 220); g.closePath(); g.fill();
    g.fillStyle = '#1F3F66'; rr(g, 172, 320, 76, 40, 4); g.fill();
    sign = signPill(g, cx, 6, label, 30);
  } else if (type === 'casa') {
    g.fillStyle = col || PAL.cream; g.fillRect(80, 190, 260, 170);
    g.fillStyle = '#A5483A'; g.beginPath(); g.moveTo(50, 196); g.lineTo(210, 84); g.lineTo(370, 196); g.closePath(); g.fill(); g.fillRect(292, 96, 30, 60);
    g.fillStyle = '#6B4A35'; rr(g, 182, 264, 56, 96, 6); g.fill(); g.fillStyle = PAL.goldHi; g.beginPath(); g.arc(226, 314, 4, 0, Math.PI * 2); g.fill();
    windowGrid(g, 102, 226, 1, 1, 56, 56, 0, 0, 1, 3); windowGrid(g, 262, 226, 1, 1, 56, 56, 0, 0, 1, 3);
    sign = signPill(g, cx, 26, label, 26);
  } else if (type === 'tienda') {
    const aw = col || '#2F7F86'; g.fillStyle = PAL.cream; rr(g, 40, 110, 340, 250, 10); g.fill();
    for (let i = 0; i < 9; i++) { g.fillStyle = i % 2 ? '#F6F0E2' : aw; g.beginPath(); g.moveTo(39 + i * 38, 176); g.lineTo(77 + i * 38, 176); g.lineTo(77 + i * 38, 212); g.quadraticCurveTo(58 + i * 38, 230, 39 + i * 38, 212); g.closePath(); g.fill(); }
    g.fillStyle = '#F2D48A'; rr(g, 66, 246, 150, 84, 6); g.fill(); g.fillStyle = '#6B4A35'; rr(g, 256, 246, 80, 114, 6); g.fill(); g.fillStyle = '#F2D48A'; rr(g, 268, 260, 56, 50, 4); g.fill();
    if (opt.icon) icon(g, 141, 288, 0.62, '#6B4A35');
    sign = signPill(g, cx, 54, label, 26);
  } else if (type === 'fabrica') {
    g.fillStyle = '#7B8199'; g.fillRect(300, 60, 40, 200); g.fillStyle = '#A5483A'; g.fillRect(300, 76, 40, 16);
    g.fillStyle = 'rgba(220,224,240,.5)'; for (const [x, y, r] of [[322, 40, 16], [342, 22, 20], [368, 16, 14]]) { g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill(); }
    g.fillStyle = col || '#9A5B45'; g.beginPath(); g.moveTo(30, 360); g.lineTo(30, 170); for (let i = 0; i < 4; i++) { g.lineTo(30 + i * 90 + 90, 120 + 50); g.lineTo(30 + i * 90 + 90, i < 3 ? 116 : 170); } g.lineTo(390, 360); g.closePath(); g.fill();
    windowGrid(g, 56, 210, 6, 2, 36, 30, 18, 14, 0.75, 13); g.fillStyle = '#3A2A24'; rr(g, 172, 300, 76, 60, 4); g.fill();
    sign = signPill(g, 170, 62, label, 26);
  } else if (type === 'escuela') {
    g.fillStyle = col || '#C9704A'; g.fillRect(30, 180, 360, 180); g.fillRect(150, 120, 120, 240);
    g.fillStyle = '#8F4A30'; g.beginPath(); g.moveTo(136, 124); g.lineTo(210, 70); g.lineTo(284, 124); g.closePath(); g.fill();
    g.fillStyle = '#FFFFFF'; g.beginPath(); g.arc(210, 166, 26, 0, Math.PI * 2); g.fill(); g.strokeStyle = '#3A2A24'; g.lineWidth = 4; g.beginPath(); g.moveTo(210, 150); g.lineTo(210, 166); g.lineTo(221, 172); g.stroke();
    windowGrid(g, 48, 210, 2, 2, 38, 44, 12, 22, 0.8, 5); windowGrid(g, 286, 210, 2, 2, 38, 44, 12, 22, 0.8, 6);
    g.fillStyle = '#5A3626'; rr(g, 178, 270, 64, 90, 6); g.fill(); sign = signPill(g, cx, 14, label, 26);
  } else if (type === 'hospital') {
    g.fillStyle = '#E9EDF3'; rr(g, 60, 90, 300, 270, 8); g.fill(); g.fillStyle = col || '#3C8FA0'; g.fillRect(60, 90, 300, 16);
    g.fillStyle = PAL.red; g.fillRect(196, 124, 28, 76); g.fillRect(172, 148, 76, 28);
    windowGrid(g, 80, 126, 2, 4, 32, 32, 10, 18, 0.6, 15); windowGrid(g, 266, 126, 2, 4, 32, 32, 10, 18, 0.6, 16);
    g.fillStyle = '#7FB6C4'; rr(g, 166, 280, 88, 80, 4); g.fill(); g.fillStyle = '#E9EDF3'; g.fillRect(208, 280, 4, 80); sign = signPill(g, cx, 34, label, 26);
  } else if (type === 'banco') {
    g.fillStyle = '#CFC7B2'; g.fillRect(50, 160, 320, 170); g.fillStyle = '#A79E87'; g.fillRect(26, 328, 368, 32); g.fillRect(34, 146, 352, 16);
    g.fillStyle = '#E3DCC8'; g.beginPath(); g.moveTo(26, 148); g.lineTo(210, 66); g.lineTo(394, 148); g.closePath(); g.fill();
    g.fillStyle = PAL.taxi; g.beginPath(); g.arc(210, 118, 24, 0, Math.PI * 2); g.fill(); g.fillStyle = '#8C6A2A'; font(g, 30, 800); g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(P.coin || '$', 210, 120);
    for (const x of [64, 116, 274, 326]) { g.fillStyle = '#F1ECDF'; g.fillRect(x, 164, 28, 164); }
    g.fillStyle = '#4A4436'; rr(g, 168, 206, 84, 122, 6); g.fill(); g.strokeStyle = PAL.gold; g.lineWidth = 6; g.beginPath(); g.arc(210, 264, 24, 0, Math.PI * 2); g.stroke();
    sign = signPill(g, cx, 10, label, 26);
  } else if (type === 'almacen') {
    g.fillStyle = col || '#5E6B8C'; g.beginPath(); g.moveTo(30, 360); g.lineTo(30, 180); g.lineTo(210, 100); g.lineTo(390, 180); g.lineTo(390, 360); g.closePath(); g.fill();
    g.fillStyle = '#2C3454'; rr(g, 100, 220, 220, 140, 4); g.fill(); g.strokeStyle = '#46517A'; g.lineWidth = 4; for (let k = 0; k < 4; k++) { g.beginPath(); g.moveTo(100, 242 + k * 20); g.lineTo(320, 242 + k * 20); g.stroke(); }
    for (const [x, y] of [[116, 312], [168, 312], [142, 266]]) { g.fillStyle = '#C69A5B'; g.fillRect(x, y, 48, 46); g.fillStyle = '#A67C40'; g.fillRect(x + 20, y, 8, 46); }
    if (opt.icon) icon(g, 210, 166, 0.55, '#F2D48A'); sign = signPill(g, cx, 40, label, 26);
  } else if (type === 'panel') {   // sirve para cualquier idea: edificio con un ícono gigante (opt.icon) y color propio (opt.color)
    if (!opt.icon) throw new Error('el edificio «panel» necesita "icon"');
    const bc = col || '#3B4F8F'; g.fillStyle = bc; rr(g, 50, 70, 320, 290, 12); g.fill(); g.fillStyle = 'rgba(0,0,0,.22)'; g.fillRect(50, 300, 320, 60);
    g.fillStyle = 'rgba(255,255,255,.10)'; g.beginPath(); g.moveTo(50, 70); g.lineTo(190, 70); g.lineTo(50, 250); g.closePath(); g.fill();
    g.fillStyle = '#F6F0E2'; rr(g, 120, 116, 180, 166, 18); g.fill(); icon(g, 210, 199, 1.25, bc);
    g.fillStyle = '#F2D48A'; for (const x of [70, 318]) for (let j = 0; j < 3; j++) { rr(g, x, 124 + j * 54, 32, 36, 4); g.fill(); }
    g.fillStyle = '#1A2140'; rr(g, 180, 308, 60, 52, 4); g.fill(); sign = signPill(g, cx, 24, label, 28);
  } else throw new Error('edificio desconocido: ' + type + ' (hay: ' + TYPES.join(', ') + ')');
  c.sign = sign; c.bw = BW; c.bh = BH; return c;
}
// Presentador: se define en canal.json → presenter {name, skin, hair, hair_style: 'bob'|'corto'|'chongo', jacket, tie, glasses, pants}.
function shade(hex, k) { const n = parseInt(hex.slice(1), 16), f = v => Math.max(0, Math.min(255, Math.round(v * k))); return `rgb(${f(n >> 16)},${f(n >> 8 & 255)},${f(n & 255)})`; }
const POSES = {
  idle: {L: [[75, 225], [78, 278]], R: [[195, 225], [192, 278]]},
  point: {L: [[75, 225], [78, 278]], R: [[228, 182], [268, 166]], hand: 'point'},
  thumb: {L: [[75, 225], [78, 278]], R: [[212, 236], [196, 196]], hand: 'thumb'},
  celebrate: {L: [[62, 124], [58, 66]], R: [[208, 124], [212, 66]], hand: 'open', handL: 'open'},
  finger: {L: [[75, 225], [78, 278]], R: [[222, 168], [216, 104]], hand: 'finger'},
  wave: {L: [[75, 225], [78, 278]], R: [[226, 140], [244, 86]], hand: 'open'},
  present: {L: [[48, 214], [8, 204]], R: [[195, 225], [192, 278]], handL: 'open'},
  bill: {L: [[75, 225], [78, 278]], R: [[228, 200], [262, 190]], hand: 'bill'},
  receipt: {L: [[70, 220], [100, 238]], R: [[200, 220], [170, 238]], prop: 'receipt'},
  receiptno: {L: [[70, 220], [100, 238]], R: [[200, 220], [170, 238]], prop: 'receiptno'},
};
function drawHand(g, x, y, kind, skin) {
  g.fillStyle = skin; g.beginPath(); g.arc(x, y, 15, 0, Math.PI * 2); g.fill();
  if (kind === 'point') { rr(g, x + 6, y - 6, 26, 10, 5); g.fill(); }
  if (kind === 'finger') { rr(g, x - 5, y - 34, 10, 26, 5); g.fill(); }
  if (kind === 'thumb') { rr(g, x - 5, y - 34, 11, 24, 5); g.fill(); }
  if (kind === 'open') { for (let k = -2; k <= 2; k++) { g.save(); g.translate(x, y); g.rotate(k * 0.32); rr(g, -4, -32, 8, 22, 4); g.fill(); g.restore(); } }
  if (kind === 'bill') { g.save(); g.translate(x + 14, y - 8); g.rotate(-0.25); g.fillStyle = '#3FA866'; rr(g, -6, -22, 70, 38, 5); g.fill();
    g.strokeStyle = '#E8F5EC'; g.lineWidth = 2; rr(g, 0, -16, 58, 26, 4); g.stroke(); g.fillStyle = '#E8F5EC'; font(g, 20, 800); g.textAlign = 'center';
    g.textBaseline = 'middle'; g.fillText('$', 29, -3); g.restore(); g.fillStyle = skin; g.beginPath(); g.arc(x, y, 15, 0, Math.PI * 2); g.fill(); }
}
function makePresenter(pose, mouthOpen) {
  const SW = 340, SH = 400, c = canvas(SW * RES, SH * RES), g = c.getContext('2d'); g.scale(RES, RES); g.translate(35, 0);
  const pz = POSES[pose] || POSES.idle, cfg = P.presenter || {}, skin = cfg.skin || '#E8B98F', blazer = cfg.jacket || '#1F6E78', blazerD = shade(blazer, 0.76),
    hair = cfg.hair || '#2A1A14', hs = cfg.hair_style || 'corto', tie = cfg.tie || PAL.goldHi, glasses = cfg.glasses !== false;
  // piernas y zapatos
  g.fillStyle = cfg.pants || '#1B2146'; rr(g, 100, 270, 31, 96, 10); g.fill(); rr(g, 139, 270, 31, 96, 10); g.fill();
  g.fillStyle = '#0B0F1F'; g.beginPath(); g.ellipse(112, 372, 24, 10, 0, 0, Math.PI * 2); g.ellipse(160, 372, 24, 10, 0, 0, Math.PI * 2); g.fill();
  // brazo izquierdo detrás si va hacia el lado
  const arm = (pts, hand, sh) => { g.strokeStyle = blazer; g.lineWidth = 30; g.lineCap = 'round'; g.lineJoin = 'round';
    g.beginPath(); g.moveTo(sh[0], sh[1]); g.lineTo(pts[0][0], pts[0][1]); g.lineTo(pts[1][0], pts[1][1]); g.stroke(); drawHand(g, pts[1][0], pts[1][1], hand, skin); };
  // torso
  g.fillStyle = blazer; rr(g, 82, 150, 106, 136, 28); g.fill();
  g.fillStyle = '#F4F4F7'; g.beginPath(); g.moveTo(118, 152); g.lineTo(152, 152); g.lineTo(135, 200); g.closePath(); g.fill();
  g.fillStyle = blazerD; g.beginPath(); g.moveTo(112, 152); g.lineTo(135, 214); g.lineTo(104, 196); g.closePath(); g.fill();
  g.beginPath(); g.moveTo(158, 152); g.lineTo(135, 214); g.lineTo(166, 196); g.closePath(); g.fill();
  g.fillStyle = tie; g.beginPath(); g.moveTo(116, 150); g.lineTo(154, 150); g.lineTo(140, 172); g.lineTo(130, 172); g.closePath(); g.fill();
  g.beginPath(); g.moveTo(130, 168); g.lineTo(140, 168); g.lineTo(146, 196); g.lineTo(126, 196); g.closePath(); g.fill();
  g.fillStyle = tie; g.beginPath(); g.arc(166, 206, 6, 0, Math.PI * 2); g.fill();
  // cuello y cabeza
  g.fillStyle = skin; g.fillRect(124, 132, 22, 24);
  g.fillStyle = hair; if (hs === 'bob') { rr(g, 76, 40, 118, 104, 46); g.fill(); }
  if (hs === 'corto') { rr(g, 82, 42, 106, 62, 34); g.fill(); }
  if (hs === 'chongo') { rr(g, 82, 42, 106, 66, 36); g.fill(); g.beginPath(); g.arc(135, 30, 24, 0, Math.PI * 2); g.fill(); }
  g.fillStyle = skin; g.beginPath(); g.arc(135, 96, 50, 0, Math.PI * 2); g.fill();
  g.fillStyle = hair; g.beginPath(); g.ellipse(124, 58, 52, 26, -0.18, Math.PI, 0); g.fill();
  g.beginPath(); g.moveTo(80, 60); g.quadraticCurveTo(96, 40, 150, 46); g.quadraticCurveTo(186, 50, 192, 86); g.lineTo(178, 70); g.quadraticCurveTo(130, 76, 82, 84); g.closePath(); g.fill();
  g.fillStyle = 'rgba(230,110,110,.28)'; g.beginPath(); g.arc(106, 118, 10, 0, Math.PI * 2); g.arc(164, 118, 10, 0, Math.PI * 2); g.fill();
  // ojos y lentes
  for (const ex of [115, 155]) { g.fillStyle = '#FFFFFF'; g.beginPath(); g.ellipse(ex, 98, 11, 13, 0, 0, Math.PI * 2); g.fill();
    g.fillStyle = '#1A1A2A'; g.beginPath(); g.arc(ex + 1, 100, 6.5, 0, Math.PI * 2); g.fill(); g.fillStyle = '#FFF'; g.beginPath(); g.arc(ex + 3, 97, 2.2, 0, Math.PI * 2); g.fill();
    if (glasses) { g.strokeStyle = PAL.gold; g.lineWidth = 3.5; g.beginPath(); g.arc(ex, 98, 18, 0, Math.PI * 2); g.stroke(); } }
  if (glasses) { g.beginPath(); g.moveTo(133, 96); g.lineTo(137, 96); g.stroke(); }
  g.strokeStyle = hair; g.lineWidth = 4; g.lineCap = 'round'; g.beginPath(); g.moveTo(104, 74); g.lineTo(124, 72); g.moveTo(146, 72); g.lineTo(166, 74); g.stroke();
  if (mouthOpen) { g.fillStyle = '#5A1E22'; g.beginPath(); g.ellipse(135, 128, 13, 10, 0, 0, Math.PI * 2); g.fill(); g.fillStyle = '#D9606A'; g.beginPath(); g.ellipse(135, 133, 8, 4, 0, 0, Math.PI * 2); g.fill(); }
  else { g.strokeStyle = '#8A3A3A'; g.lineWidth = 4; g.beginPath(); g.arc(135, 120, 12, 0.2 * Math.PI, 0.8 * Math.PI); g.stroke(); }
  // brazos
  arm(pz.L, pz.handL, [92, 170]); arm(pz.R, pz.hand, [178, 170]);
  if (pz.prop) { // recibo grande
    g.save(); g.translate(135, 238); g.rotate(-0.04); g.fillStyle = '#FFFFFF'; rr(g, -82, -64, 164, 118, 8); g.fill();
    g.fillStyle = '#1B2146'; font(g, 22, 800, 1); g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText((P.doc && P.doc.title) || 'RECIBO', 0, -40);
    g.fillStyle = '#B8BCCB'; g.fillRect(-60, -18, 120, 7); g.fillRect(-60, -4, 90, 7); g.fillStyle = PAL.green; font(g, 30, 800); g.fillText((P.doc && P.doc.symbol) || '$', 46, 26);
    if (pz.prop === 'receiptno') { g.rotate(-0.22); g.strokeStyle = PAL.red; g.lineWidth = 6; rr(g, -70, -6, 120, 50, 8); g.stroke(); g.fillStyle = PAL.red; font(g, 26, 800, 1); g.fillText((P.doc && P.doc.stamp) || '¿NO?', -10, 20); }
    g.restore(); for (const hx of [56, 214]) drawHand(g, hx - 35 + 35, 238, null, skin);
  }
  return outlined(c, 7 * RES);
}
function makeSecond() {
  const SW = 300, SH = 380, c = canvas(SW * RES, SH * RES), g = c.getContext('2d'); g.scale(RES, RES); g.translate(15, 10);
  const c2 = P.second || {}, skin = c2.skin || '#C98E64', shirt = c2.shirt || '#8C3B3B';
  g.fillStyle = '#8F7A55'; rr(g, 98, 262, 34, 96, 10); g.fill(); rr(g, 140, 262, 34, 96, 10); g.fill();
  g.fillStyle = '#3A2A20'; g.beginPath(); g.ellipse(112, 362, 24, 10, 0, 0, Math.PI * 2); g.ellipse(162, 362, 24, 10, 0, 0, Math.PI * 2); g.fill();
  g.fillStyle = shirt; rr(g, 78, 150, 118, 130, 34); g.fill();
  g.strokeStyle = shade(shirt, 0.86); g.lineWidth = 3; for (let k = 0; k < 4; k++) { g.beginPath(); g.moveTo(84, 250 + k * 8); g.lineTo(190, 250 + k * 8); g.stroke(); }
  g.fillStyle = skin; g.fillRect(124, 132, 26, 22);
  g.beginPath(); g.arc(137, 98, 48, 0, Math.PI * 2); g.fill();
  g.fillStyle = '#B9B9B9'; g.beginPath(); g.ellipse(92, 104, 10, 22, 0, 0, Math.PI * 2); g.ellipse(182, 104, 10, 22, 0, 0, Math.PI * 2); g.fill();
  g.fillStyle = '#6B4F35'; g.beginPath(); g.ellipse(137, 62, 54, 24, 0, Math.PI, 0); g.fill(); rr(g, 120, 56, 82, 14, 7); g.fill();
  g.fillStyle = '#FFFFFF'; for (const ex of [120, 154]) { g.beginPath(); g.ellipse(ex, 96, 9, 10, 0, 0, Math.PI * 2); g.fill(); }
  g.fillStyle = '#1A1A2A'; for (const ex of [121, 155]) { g.beginPath(); g.arc(ex, 98, 5, 0, Math.PI * 2); g.fill(); }
  g.fillStyle = '#D4D4D4'; g.beginPath(); g.ellipse(137, 122, 26, 9, 0, 0, Math.PI * 2); g.fill();
  g.strokeStyle = '#7A3A2A'; g.lineWidth = 4; g.lineCap = 'round'; g.beginPath(); g.arc(137, 128, 10, 0.2 * Math.PI, 0.8 * Math.PI); g.stroke();
  g.strokeStyle = shirt; g.lineWidth = 30; g.beginPath(); g.moveTo(92, 172); g.lineTo(74, 226); g.lineTo(80, 270); g.stroke();
  g.beginPath(); g.moveTo(184, 172); g.lineTo(212, 210); g.lineTo(240, 196); g.stroke();
  g.fillStyle = skin; g.beginPath(); g.arc(80, 272, 15, 0, Math.PI * 2); g.fill();
  if (c2.holds !== 'nada') for (let k = 0; k < 4; k++) { g.save(); g.translate(244, 186); g.rotate(-0.6 + k * 0.25); g.fillStyle = k % 2 ? '#3FA866' : '#37975A'; rr(g, -8, -50, 36, 62, 4); g.fill();
    g.fillStyle = '#E8F5EC'; font(g, 18, 800); g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('$', 10, -20); g.restore(); }
  g.fillStyle = skin; g.beginPath(); g.arc(240, 196, 15, 0, Math.PI * 2); g.fill();
  return outlined(c, 6 * RES);
}
function makeCrowd() {
  const c = canvas(440 * RES, 340 * RES), g = c.getContext('2d'); g.scale(RES, RES);
  const cols = ['#5C6378', '#666D83', '#545A6E'];
  [[80, 0.92], [220, 1], [360, 0.9]].forEach(([x, s], i) => {
    g.save(); g.translate(x, 330); g.scale(s, s);
    g.fillStyle = '#3A3F52'; rr(g, -30, -100, 26, 96, 8); g.fill(); rr(g, 4, -100, 26, 96, 8); g.fill();
    g.fillStyle = cols[i]; rr(g, -48, -230, 96, 140, 26); g.fill();
    g.fillStyle = '#B9A48E'; g.beginPath(); g.arc(0, -262, 40, 0, Math.PI * 2); g.fill();
    g.fillStyle = '#3A3F52'; g.beginPath(); g.ellipse(0, -290, 40, 18, 0, Math.PI, 0); g.fill();
    g.strokeStyle = '#3A3F52'; g.lineWidth = 3; g.beginPath(); g.moveTo(-20, -262); g.lineTo(-8, -262); g.moveTo(8, -262); g.lineTo(20, -262); g.moveTo(-10, -242); g.lineTo(10, -242); g.stroke();
    g.fillStyle = '#FFFFFF'; rr(g, -34, -196, 68, 80, 5); g.fill(); g.fillStyle = PAL.gold; font(g, 46, 800); g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('?', 0, -154);
    g.restore();
  });
  return outlined(c, 5 * RES);
}
function makeSkyline() {
  const w = 2400, h = 760, c = canvas(w, h), g = c.getContext('2d'), r = rnd(11);
  for (let layer = 0; layer < 2; layer++) {
    let x = -40;
    while (x < w) { const bw = 90 + r() * 150, bh = (layer ? 220 : 340) + r() * (layer ? 260 : 380);
      g.fillStyle = PAL.bld[(layer * 2 + Math.floor(r() * 2)) % 3]; g.fillRect(x, h - bh, bw, bh);
      if (r() < 0.3) { g.fillRect(x + bw * 0.4, h - bh - 40, 6, 40); }
      for (let wy = h - bh + 18; wy < h - 30; wy += 26) for (let wx = x + 12; wx < x + bw - 16; wx += 22) {
        if (r() < 0.32) { g.fillStyle = `rgba(226,194,122,${0.18 + r() * 0.35})`; g.fillRect(wx, wy, 10, 13); } }
      x += bw + 6 + r() * 20; }
  }
  return c;
}
function glowSprite(r, color, alpha) {
  const c = canvas(r * 2, r * 2), g = c.getContext('2d'), gr = g.createRadialGradient(r, r, 0, r, r, r);
  gr.addColorStop(0, color.replace('A', alpha)); gr.addColorStop(1, color.replace('A', 0)); g.fillStyle = gr; g.fillRect(0, 0, r * 2, r * 2); return c;
}

// ───────────────────────── capas ─────────────────────────
function drawSky() { ctx.drawImage(BG.sky, 0, 0); }
function drawSkyline(cam) {
  const s = 0.78 + 0.22 * cam.z, w = BG.sky2.width * s, off = ((cam.x * 0.3 * cam.z) % w + w) % w;
  const y = GY - 30 - BG.sky2.height * s;
  for (let x = -off - w; x < W + w; x += w) ctx.drawImage(BG.sky2, x, y, w, BG.sky2.height * s);
}
function drawMid(cam, t) {
  const s = 0.5 + 0.5 * cam.z, f = 0.6, base = GY - 6 * s;
  // taxis
  for (let k = 0; k < 14; k++) {
    const mx0 = k * 360 - 600, sp = (k % 2 ? 38 : -30), mx = ((mx0 + sp * t) % 5040 + 5040) % 5040 - 1200;
    const sx = W / 2 + (mx - cam.x * f) * s; if (sx < -200 || sx > W + 200) continue;
    const cw = 150 * s, ch = 44 * s, y = base - ch - 10 * s;
    ctx.fillStyle = PAL.taxi; rr(ctx, sx - cw / 2, y, cw, ch, 10 * s); ctx.fill();
    ctx.beginPath(); ctx.moveTo(sx - cw * .28, y); ctx.lineTo(sx - cw * .18, y - 24 * s); ctx.lineTo(sx + cw * .2, y - 24 * s); ctx.lineTo(sx + cw * .3, y); ctx.fill();
    ctx.fillStyle = '#9CC3EA'; ctx.fillRect(sx - cw * .16, y - 19 * s, cw * .15, 16 * s); ctx.fillRect(sx + cw * .03, y - 19 * s, cw * .15, 16 * s);
    ctx.fillStyle = '#0B0F1F'; ctx.beginPath(); ctx.arc(sx - cw * .3, y + ch, 13 * s, 0, Math.PI * 2); ctx.arc(sx + cw * .3, y + ch, 13 * s, 0, Math.PI * 2); ctx.fill();
  }
  // faroles con halo que respira
  for (let k = -4; k < 16; k++) {
    const mx = k * 420 + 140, sx = W / 2 + (mx - cam.x * f) * s; if (sx < -100 || sx > W + 100) continue;
    const top = base - 300 * s;
    ctx.fillStyle = '#2A3158'; ctx.fillRect(sx - 4 * s, top, 8 * s, 300 * s); ctx.fillRect(sx - 4 * s, top, 40 * s, 7 * s);
    const hx = sx + 36 * s, hy = top + 14 * s, a = 0.75 + 0.15 * Math.sin(t * 2.1 + k);
    ctx.globalAlpha = a; const r = 90 * s; ctx.drawImage(BG.glow, hx - r, hy - r, r * 2, r * 2); ctx.globalAlpha = 1;
    ctx.fillStyle = '#F6DA8E'; ctx.beginPath(); ctx.arc(hx, hy, 9 * s, 0, Math.PI * 2); ctx.fill();
  }
}
function drawGround(cam) {
  const sw = 64 * cam.z;
  ctx.fillStyle = PAL.floor; ctx.fillRect(0, GY, W, H - GY);
  ctx.fillStyle = '#121933'; ctx.fillRect(0, GY, W, sw); ctx.fillStyle = '#2A3260'; ctx.fillRect(0, GY, W, 3);
  ctx.fillStyle = '#1A2244'; ctx.fillRect(0, GY + sw, W, 6);
  // cuadrícula en perspectiva
  const y0 = GY + sw + 6, vy = GY - 260; ctx.strokeStyle = 'rgba(90,106,154,.18)'; ctx.lineWidth = 2;
  ctx.beginPath();
  for (let k = 0, y = y0; y < H; k++) { y = y0 + 18 * Math.pow(k, 1.55); ctx.moveTo(0, y); ctx.lineTo(W, y); }
  const step = 150 * cam.z, off = ((-cam.x * cam.z) % step + step) % step;
  for (let x = off - step * 12; x < W + step * 12; x += step) { const xb = W / 2 + (x - W / 2) * (H - vy) / (y0 - vy); ctx.moveTo(x, y0); ctx.lineTo(xb, H); }
  ctx.stroke();
}
function spriteAt(img, cam, wx, wyBase, ax, ay, alpha = 1, scale = 1) {
  const [sx, sy] = toScreen(cam, wx, wyBase), k = cam.z * scale / RES;
  const w = img.width * k, h = img.height * k;
  if (sx + w < -50 || sx - w > W + 50) return;
  ctx.globalAlpha = alpha; ctx.drawImage(img, sx - ax * w, sy - ay * h, w, h); ctx.globalAlpha = 1;
}
function drawLot(cam, i, t) {
  const L = P.world.lots[i], x = lotX(i), r = ROUNDS.find(q => q.lot === i);
  const tRise = r ? r.t + 0.45 : 1e9, [sx, sy] = toScreen(cam, x, 0), z = cam.z;
  if (t < tRise + 0.05) { // lote vacío «?»
    ctx.save(); ctx.setLineDash([14 * z, 10 * z]); ctx.lineWidth = 4 * z; ctx.strokeStyle = 'rgba(201,171,110,.8)'; ctx.fillStyle = 'rgba(18,29,51,.45)';
    rr(ctx, sx - 180 * z, sy - 270 * z, 360 * z, 270 * z, 18 * z); ctx.fill(); ctx.stroke(); ctx.restore();
    ctx.fillStyle = PAL.gold; font(ctx, 170 * z, 800); ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('?', sx, sy - 140 * z);
    const fs = Math.max(26, 34 * z); font(ctx, fs, 800, 2); const tw = ctx.measureText(L.step).width + 36;
    ctx.fillStyle = PAL.blueTag; rr(ctx, sx - tw / 2, sy - 270 * z - fs - 34, tw, fs + 20, (fs + 20) / 2); ctx.fill();
    ctx.fillStyle = PAL.text; ctx.fillText(L.step, sx, sy - 270 * z - fs / 2 - 23);
  }
  if (t >= tRise) {
    const img = SPR['lot' + i], p = (t - tRise) / 0.5, yoff = (1 - backOut(p)) * img.bh;
    ctx.save(); ctx.beginPath(); ctx.rect(0, 0, W, sy + 2); ctx.clip();
    spriteAt(img, cam, x, yoff, 0.5, 1);
    ctx.restore();
    const gl = clamp((t - tRise - 0.45) / 0.3); // letrero que se enciende
    if (gl > 0 && gl < 1) { const sg = img.sign, k = cam.z, bx = sx - img.bw / 2 * k + sg.x * k, by = sy - img.bh * k + sg.y * k;
      ctx.save(); ctx.globalAlpha = (1 - gl) * 0.9; ctx.shadowColor = PAL.goldHi; ctx.shadowBlur = 40; ctx.strokeStyle = PAL.goldHi; ctx.lineWidth = 6;
      rr(ctx, bx, by, sg.w * k, sg.h * k, sg.h * k / 2); ctx.stroke(); ctx.restore(); }
    const chk = evs('check').find(e => e.lot === i), tc = chk ? chk.t : (r && !r.last ? r.t1 - 0.8 : 1e9);
    if (t >= tc) { const q = backOut((t - tc) / 0.28), cx = sx + 150 * z, cy = sy - 300 * z, rad = 34 * Math.max(z, .6) * q;
      ctx.fillStyle = PAL.green; ctx.beginPath(); ctx.arc(cx, cy, rad, 0, Math.PI * 2); ctx.fill(); ctx.lineWidth = 4; ctx.strokeStyle = '#fff'; ctx.stroke();
      if (q > 0.3) checkMark(ctx, cx, cy, rad * 1.1, '#fff', Math.max(4, 7 * z)); }
  }
}
function drawHome(cam, t) {
  spriteAt(SPR.home, cam, 0, 0, 0.5, 1);
  const b = lastBefore(evs('badge'), t);
  if (b) { const q = backOut((t - b.t) / 0.3), [sx, sy] = toScreen(cam, 0, -372), z = Math.max(cam.z, .55);
    ctx.save(); ctx.translate(sx, sy); ctx.scale(q * z, q * z); font(ctx, 28, 800, 1); const tx = b.text || '¡LISTO!', w = ctx.measureText(tx).width + 90;
    ctx.fillStyle = PAL.green; rr(ctx, -w / 2, -28, w, 56, 28); ctx.fill(); ctx.strokeStyle = '#fff'; ctx.lineWidth = 3; ctx.stroke();
    checkMark(ctx, -w / 2 + 34, 0, 26, '#fff', 6); ctx.fillStyle = '#fff'; ctx.textAlign = 'left'; ctx.textBaseline = 'middle'; ctx.fillText(tx, -w / 2 + 60, 2); ctx.restore(); }
}
function drawGoal(cam, t) {
  const g = lastBefore(evs('goal'), t); if (!g) return;
  const p = backOut((t - g.t) / 0.5), [sx, sy] = toScreen(cam, GOAL_X, 0), z = cam.z, hgt = 380 * z * p;
  ctx.fillStyle = '#8A90A8'; ctx.fillRect(sx - 5 * z, sy - hgt, 10 * z, hgt);
  if (p > 0.5) { const fs = Math.max(30, 44 * z); font(ctx, fs, 800, 1); const tw = ctx.measureText(P.world.goal).width + 50 * Math.max(z, .7);
    const wave = Math.sin(t * 3) * 6 * z; ctx.fillStyle = PAL.goldHi; ctx.beginPath(); ctx.moveTo(sx + 5 * z, sy - hgt);
    ctx.lineTo(sx + 5 * z + tw, sy - hgt + wave); ctx.lineTo(sx + 5 * z + tw - 20 * z, sy - hgt + (fs + 30) / 2 + wave); ctx.lineTo(sx + 5 * z + tw, sy - hgt + fs + 30 + wave);
    ctx.lineTo(sx + 5 * z, sy - hgt + fs + 30); ctx.closePath(); ctx.fill(); ctx.fillStyle = PAL.card; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
    ctx.fillText(P.world.goal, sx + 18 * Math.max(z, .7), sy - hgt + (fs + 30) / 2 + 2 + wave / 2); }
}
// Pose de la presentadora: eventos explícitos (con duración) y, si no hay, un ciclo que cambia cada ~1.4 s.
const CYCLE = ['point', 'idle', 'present', 'finger', 'point', 'thumb', 'idle', 'present'];
function presenterPose(t) {
  let held = null;
  for (const e of EV) { if (e.t > t) break;
    if ((e.do === 'pose' && e.who === 'presenter') || (e.do === 'actor' && e.who === 'presenter' && e.pose)) {
      const end = e.t1 || e.t + (e.hold || 1.8); if (t < end) held = e.pose; }
    if (e.do === 'stamp') { const end = e.t1 || e.t + 1.8; if (t < end) held = 'receiptno'; }
  }
  for (const r of ROUNDS) { if (t >= r.t + 0.45 && t < r.t + 2.0) held = held && held !== 'idle' ? held : 'point';
    if (!r.last && t >= r.t1 - 0.9 && t < r.t1 - 0.1) held = 'celebrate'; }
  if (held) return held;
  return CYCLE[Math.floor(t / 1.4) % CYCLE.length];
}
function actorShown(who, t) { const e = lastBefore(evs('actor').filter(a => a.who === who && a.show !== undefined), t); return e ? (e.show ? e : null) : null; }
function lastX(who, t, d) { const e = lastBefore(evs('actor').filter(a => a.who === who && a.x !== undefined), t); return e ? e.x : d; }
function drawActors(cam, t) {
  const crowd = actorShown('crowd', t); const crowdHide = lastBefore(evs('actor').filter(a => a.who === 'crowd'), t);
  if (crowd) spriteAt(SPR.crowd, cam, crowd.x, 50, 0.5, 1);
  else if (crowdHide && t - crowdHide.t < 0.4) spriteAt(SPR.crowd, cam, lastX('crowd', t, 300), 50, 0.5, 1, 1 - (t - crowdHide.t) / 0.4);
  const beto = actorShown('second', t), betoEv = lastBefore(evs('actor').filter(a => a.who === 'second'), t);
  if (beto) { const q = backOut((t - beto.t) / 0.35); spriteAt(SPR.second, cam, beto.x, 52, 0.5, 1, 1, q); }
  else if (betoEv && t - betoEv.t < 0.35) spriteAt(SPR.second, cam, lastX('second', t, 290), 52, 0.5, 1, 1 - (t - betoEv.t) / 0.35);
  if (actorShown('presenter', t)) {
    const px = track(PRES_MOVES, t, {x: -330}).x, pose = presenterPose(t), open = speaking(t) && (Math.floor(t * 11) % 3 !== 0);
    const bob = Math.abs(Math.sin(t * 6)) * 6 * (CAM_MOVES.some(m => t > m.t && t < m.t + m.dur) ? 1 : 0);
    spriteAt(SPR['p_' + pose + (open ? '_o' : '')], cam, px, 52 - bob, 0.5, 0.975);
  }
}
function drawPops(cam, t) {
  for (const e of evs('pop')) { if (t < e.t) continue; const age = t - e.t, q = backOut(age / 0.25);
    const fade = clamp((P.events.find(x => (x.do === 'camera' || x.do === 'round') && x.t > e.t + 0.5) || {t: 1e9}).t - 0.35 - t, 0, 0.3) / 0.3;
    if (!fade) continue;
    const [sx, sy] = e.sx !== undefined ? [e.sx, e.sy] : toScreen(cam, e.x || 0, e.y || -420);
    ctx.save(); ctx.globalAlpha = fade; ctx.translate(sx, sy); ctx.scale(q, q); font(ctx, 30, 800, 1); const w = ctx.measureText(e.text).width + 48;
    ctx.fillStyle = PAL.card; rr(ctx, -w / 2, -30, w, 60, 30); ctx.fill(); ctx.strokeStyle = PAL.gold; ctx.lineWidth = 2; ctx.stroke();
    ctx.fillStyle = PAL.text; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(e.text, 0, 2); ctx.restore(); }
}
function drawBills(cam, t) {
  const e = lastBefore(evs('bills'), t); if (!e || t - e.t > 1.6) return; const beto = actorShown('second', t) || {x: 290};
  const r = rnd(5);
  for (let k = 0; k < 9; k++) { const d = k * 0.08, p = clamp((t - e.t - d) / 1.0); if (p <= 0 || p >= 1) continue;
    const x0 = beto.x + 90, y0 = -230, x1 = 40 + r() * 60, y1 = -110 - r() * 40, x = lerp(x0, x1, p), y = lerp(y0, y1, p) - Math.sin(p * Math.PI) * 140;
    const [sx, sy] = toScreen(cam, x, y); ctx.save(); ctx.translate(sx, sy); ctx.rotate(p * 6 + k); ctx.globalAlpha = 1 - p * p;
    ctx.fillStyle = '#3FA866'; rr(ctx, -30 * cam.z, -16 * cam.z, 60 * cam.z, 32 * cam.z, 4); ctx.fill(); ctx.fillStyle = '#E8F5EC'; font(ctx, 20 * cam.z, 800);
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('$', 0, 1); ctx.restore(); }
}

// ───────────────────────── tablero ─────────────────────────
function boardAlpha(t) {
  const b = lastBefore(evs('board'), t); if (!b) return 1;
  return b.show ? clamp((t - b.t) / 0.4) : 1 - clamp((t - b.t) / 0.4);
}
let B0 = 0;                                     // el tablero entra después de la portada «golpe»
function popScale(t, t0, d = 0.2) { return t < t0 ? 0 : (0.4 + 0.6 * backOut((t - t0) / d)); }
function drawProgress(t) {
  ctx.fillStyle = 'rgba(201,171,110,.16)'; ctx.fillRect(60, 104, 960, 4);
  ctx.fillStyle = PAL.gold; ctx.fillRect(60, 104, 960 * clamp(t / P.dur), 4);
}
function drawBrand(t, a) {
  const s = popScale(t, B0 + 0.25); if (!s) return; ctx.save(); ctx.globalAlpha = a; ctx.translate(540, 234); ctx.scale(s, s);
  font(ctx, 22, 600, 4.4); const tx = P.brand, w = Math.max(570, ctx.measureText(tx).width + 90);
  ctx.fillStyle = 'rgba(9,13,34,.82)'; rr(ctx, -w / 2, -26, w, 52, 26); ctx.fill(); ctx.strokeStyle = PAL.gold; ctx.lineWidth = 2; ctx.stroke();
  ctx.fillStyle = PAL.gold; const tw = ctx.measureText(tx).width; rhombus(ctx, -tw / 2 - 20, 0, 8);
  ctx.fillStyle = PAL.text; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(tx, 10, 2); ctx.restore();
}
function tileTimes() { const m = {}; for (const e of evs('tile')) if (m[e.i] === undefined) m[e.i] = e.t; return m; }
let TILE_T = {};
function drawTiles(t, a) {
  const n = P.tiles.length, gap = 8, w = (960 - gap * (n - 1)) / n, h = 60, y = 300;
  for (let i = 0; i < n; i++) {
    const x = 60 + i * (w + gap), s = popScale(t, B0 + 0.7 + i * 0.22); if (!s) continue;
    const lit = TILE_T[i] !== undefined && t >= TILE_T[i] + 0.3, k = lit ? clamp((t - TILE_T[i] - 0.3) / 0.12) : 0;
    ctx.save(); ctx.globalAlpha = a; ctx.translate(x + w / 2, y + h / 2); ctx.scale(s * (1 + 0.08 * Math.sin(k * Math.PI)), s * (1 + 0.08 * Math.sin(k * Math.PI)));
    rr(ctx, -w / 2, -h / 2, w, h, 14); ctx.fillStyle = lit ? PAL.gold : 'rgba(12,18,48,.88)'; ctx.fill();
    ctx.lineWidth = 2; ctx.strokeStyle = lit ? PAL.goldHi : '#2E3A6A'; ctx.stroke();
    const fs = fitFont(ctx, P.tiles[i], 17, 800, w - 12, 0.3); ctx.fillStyle = lit ? PAL.card : '#7C86AA'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(P.tiles[i], 0, 2); ctx.restore();
    // moneda que vuela a la ficha
    if (TILE_T[i] !== undefined && t >= TILE_T[i] && t < TILE_T[i] + 0.3) { const p = (t - TILE_T[i]) / 0.3, cx = lerp(540, x + w / 2, easeOut(p)), cy = lerp(1020, y + h / 2, easeOut(p)) - Math.sin(p * Math.PI) * 120;
      coin(cx, cy, 22); }
  }
}
function coin(x, y, r) { ctx.fillStyle = '#B8902F'; ctx.beginPath(); ctx.arc(x, y + 3, r, 0, Math.PI * 2); ctx.fill(); ctx.fillStyle = PAL.taxi; ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#8C6A2A'; font(ctx, r * 1.2, 800); ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(P.coin || '$', x, y + 1); }
function counterValue(side, t) { let v = P.counters[side].value, prev = v, tc = -9;
  for (const e of evs('counter')) { if (e.side !== side || e.t > t) continue; prev = v; v = e.value; tc = e.t; } return {v, prev, tc}; }
function drawCounters(t, a) {
  [['left', 355, 2.6], ['right', 725, 2.85]].forEach(([side, cx, t0]) => {
    const s = popScale(t, B0 + t0); if (!s) return; let {v, prev, tc} = counterValue(side, t);
    if (side === 'right' && P.counters.right.auto !== false) { const n = Object.values(TILE_T).filter(x => t >= x + 0.3).length, last = Math.max(-9, ...Object.values(TILE_T).filter(x => t >= x + 0.3).map(x => x + 0.3));
      v = `${n}/${P.tiles.length}`; prev = `${Math.max(0, n - 1)}/${P.tiles.length}`; tc = last; }
    ctx.save(); ctx.globalAlpha = a; ctx.translate(cx, 418); ctx.scale(s, s);
    rr(ctx, -175, -28, 350, 56, 18); ctx.fillStyle = 'rgba(12,18,48,.9)'; ctx.fill(); ctx.strokeStyle = '#2E3A6A'; ctx.lineWidth = 2; ctx.stroke();
    font(ctx, 13, 700, 1.4); ctx.fillStyle = PAL.text2; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; fitFont(ctx, P.counters[side].label, 13, 700, 326, 1.4); ctx.fillText(P.counters[side].label, 0, -12);
    ctx.save(); ctx.beginPath(); ctx.rect(-170, -2, 340, 30); ctx.clip(); const k = easeOut((t - tc) / 0.4);
    font(ctx, 25, 800, 0.5); ctx.fillStyle = side === 'left' && v !== P.counters.left.value ? PAL.goldHi : PAL.text;
    fitFont(ctx, String(v), 25, 800, 326, 0.5); if (k < 1) { ctx.globalAlpha = a * (1 - k); ctx.fillText(prev, 0, 13 - 26 * k); ctx.globalAlpha = a; ctx.fillText(v, 0, 13 + 26 * (1 - k)); } else ctx.fillText(v, 0, 13);
    ctx.restore(); ctx.restore();
  });
}
function drawLabel(t, a) {
  const e = lastBefore(evs('label'), t); if (!e || t < B0) return; const s = popScale(t, Math.max(e.t, B0)); const gold = e.style === 'gold';
  ctx.save(); ctx.globalAlpha = a; ctx.translate(540, 534); ctx.scale(s, s); const fs = fitFont(ctx, e.text, 29, 800, 900, 1);
  const w = ctx.measureText(e.text).width + 64; rr(ctx, -w / 2, -28, w, 56, 28); ctx.fillStyle = gold ? PAL.goldHi : PAL.blueTag; ctx.fill();
  if (!gold) { ctx.strokeStyle = 'rgba(244,244,247,.25)'; ctx.lineWidth = 2; ctx.stroke(); }
  ctx.fillStyle = gold ? PAL.card : PAL.text; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(e.text, 0, 2); ctx.restore();
}
function drawTicker(t, a) {
  const s = clamp((t - B0 - 3.2) / 0.4); if (!s) return; ctx.save(); ctx.globalAlpha = a * s;
  ctx.fillStyle = 'rgba(4,6,15,.92)'; ctx.fillRect(0, 762, W, 38); ctx.fillStyle = 'rgba(201,171,110,.35)'; ctx.fillRect(0, 762, W, 1.5); ctx.fillRect(0, 798.5, W, 1.5);
  font(ctx, 21, 700, 1.5); const tw = ctx.measureText(P.ticker).width; let x = W - ((t * 60) % tw) - tw;
  ctx.fillStyle = PAL.gold; ctx.textAlign = 'left'; ctx.textBaseline = 'middle'; for (; x < W; x += tw) ctx.fillText(P.ticker, x, 782); ctx.restore();
}
function drawSigla(t, a) {
  for (const r of ROUNDS) { const t0 = r.t + 0.9, t1 = r.t1 - 0.25; if (t < t0 || t > t1 + 0.3) continue;
    const s = popScale(t, t0), fade = 1 - clamp((t - t1) / 0.3); ctx.save(); ctx.globalAlpha = a * fade; ctx.translate(540, 769); ctx.scale(s, s);
    const fs = fitFont(ctx, r.sigla, 66, 800, 520, 1); const w = Math.max(290, ctx.measureText(r.sigla).width + 70);
    rr(ctx, -w / 2, -55, w, 110, 22); ctx.fillStyle = PAL.card; ctx.fill(); ctx.strokeStyle = PAL.gold; ctx.lineWidth = 3; ctx.stroke();
    ctx.fillStyle = PAL.gold; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(r.sigla, 0, 4); ctx.restore(); }
}
// ───────────────────────── tarjetas, sello y cierre ─────────────────────────
function cardWindow(e, t) { const t1 = e.t1 || e.t + 3; if (t < e.t || t > t1 + 0.3) return 0; return Math.min(clamp((t - e.t) / 0.3), 1 - clamp((t - t1) / 0.3)); }
function drawCards(t) {
  for (const e of evs('card')) { const a = cardWindow(e, t); if (!a) continue; const grow = 0.94 + 0.06 * easeOut((t - e.t) / 0.3);
    ctx.save(); ctx.globalAlpha = a; ctx.translate(540, 712); ctx.scale(grow, grow);
    rr(ctx, -470, -105, 940, 210, 28); ctx.fillStyle = 'rgba(18,29,51,.97)'; ctx.fill(); ctx.strokeStyle = PAL.gold; ctx.lineWidth = 3; ctx.stroke();
    const [l1, l2] = e.lines; richText(ctx, l1.toUpperCase(), 0, l2 ? -14 : 18, 52, 800, PAL.text, PAL.goldHi, 860);
    if (l2) richText(ctx, l2.toUpperCase(), 0, 54, 40, 700, PAL.text, PAL.goldHi, 860); ctx.restore(); }
}
function drawSeal(t) {
  const e = lastBefore(evs('seal'), t); if (!e) return; const t1 = e.t1 || e.t + 2.5; if (t > t1 + 0.3) return;
  const q = backOut((t - e.t) / 0.4), a = 1 - clamp((t - t1) / 0.3);
  ctx.save(); ctx.globalAlpha = a; ctx.translate(540, 712); ctx.scale(q * 0.8, q * 0.8); ctx.rotate((t - e.t) * 0.35);
  ctx.fillStyle = 'rgba(226,194,122,.28)'; for (let k = 0; k < 16; k++) { ctx.rotate(Math.PI / 8); ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(-18, -200); ctx.lineTo(18, -200); ctx.closePath(); ctx.fill(); }
  ctx.rotate(-(t - e.t) * 0.35); ctx.fillStyle = PAL.goldHi; ctx.beginPath(); ctx.arc(0, 0, 150, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = PAL.card; ctx.lineWidth = 4; ctx.beginPath(); ctx.arc(0, 0, 132, 0, Math.PI * 2); ctx.stroke();
  checkMark(ctx, 0, -52, 64, PAL.green, 12); ctx.fillStyle = PAL.card; fitFont(ctx, e.text, 40, 800, 230, 1); ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(e.text, 0, 22); if (e.sub) { font(ctx, 26, 800, 2); ctx.fillText(e.sub, 0, 66); } ctx.restore();
}
function drawCoins(t) {
  const e = lastBefore(evs('coins'), t); if (!e || t - e.t > 2.4) return; const r = rnd(21);
  for (let k = 0; k < 46; k++) { const x = r() * W, d = r() * 0.8, sp = 900 + r() * 700, rad = 14 + r() * 14, p = t - e.t - d; if (p < 0) continue;
    const y = -40 + sp * p + 300 * p * p; if (y > 1600) continue; ctx.save(); ctx.translate(x + Math.sin(p * 5 + k) * 20, y); ctx.scale(Math.abs(Math.cos(p * 6 + k)) * 0.8 + 0.2, 1); coin(0, 0, rad); ctx.restore(); }
}
function drawBokeh(t) {
  const e = lastBefore(evs('bokeh'), t); if (!e) return; const r = rnd(33), a0 = clamp((t - e.t) / 0.8);
  for (let k = 0; k < 42; k++) { const x = r() * W, y0 = r() * 1700, sp = 30 + r() * 70, rad = 14 + r() * 40, y = (y0 + sp * (t - e.t)) % 1650;
    ctx.globalAlpha = a0 * (0.25 + r() * 0.3); ctx.drawImage(BG.bokeh, x - rad, y - rad, rad * 2, rad * 2); }
  ctx.globalAlpha = 1;
}
function drawBubble(t) {
  for (const e of evs('bubble')) { const a = cardWindow(e, t); if (!a) continue; const q = 0.4 + 0.6 * backOut((t - e.t) / 0.25);
    ctx.save(); ctx.globalAlpha = a; ctx.translate(560, 640); ctx.scale(q, q);
    ctx.fillStyle = PAL.cream; rr(ctx, -420, -120, 840, 220, 40); ctx.fill(); ctx.beginPath(); ctx.moveTo(-250, 96); ctx.lineTo(-330, 190); ctx.lineTo(-170, 96); ctx.closePath(); ctx.fill();
    const [l1, l2] = e.lines; richText(ctx, l1, 0, -42, 54, 800, PAL.card, PAL.card, 780); richText(ctx, l2, 0, 18, 54, 800, PAL.card, PAL.card, 780);
    font(ctx, 26, 800, 2); ctx.fillStyle = '#8C6A2A'; ctx.textAlign = 'center'; ctx.fillText(e.sub || '', 0, 70); ctx.restore(); }
}
function drawFollow(t) {
  const e = lastBefore(evs('follow'), t); if (!e) return; const q = 0.4 + 0.6 * backOut((t - e.t) / 0.3), a = clamp((t - e.t) / 0.3);
  ctx.save(); ctx.globalAlpha = a; ctx.translate(540, 650); ctx.scale(q, q);
  rr(ctx, -420, -100, 840, 200, 34); ctx.fillStyle = 'rgba(18,29,51,.97)'; ctx.fill(); ctx.strokeStyle = PAL.gold; ctx.lineWidth = 3; ctx.stroke();
  if (ASSETS.logo) { ctx.save(); ctx.beginPath(); ctx.arc(-320, 0, 62, 0, Math.PI * 2); ctx.clip(); ctx.drawImage(ASSETS.logo, -382, -62, 124, 124); ctx.restore(); }
  else { ctx.fillStyle = PAL.goldHi; ctx.beginPath(); ctx.arc(-320, 0, 62, 0, Math.PI * 2); ctx.fill(); ctx.fillStyle = PAL.card; font(ctx, 64, 800); ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(((P.channel || {}).name || '?')[0].toUpperCase(), -320, 4); }
  const ch = P.channel || {}; ctx.fillStyle = PAL.text; ctx.textAlign = 'left'; ctx.textBaseline = 'middle'; fitFont(ctx, ch.name || '', 46, 800, 350, 0.5); ctx.fillText(ch.name || '', -236, ch.tagline ? -20 : 2);
  ctx.fillStyle = PAL.text2; if (ch.tagline) { fitFont(ctx, ch.tagline, 24, 600, 350, 0.3); ctx.fillText(ch.tagline, -236, 26); }
  const tap = e.t + 0.7, on = t >= tap; const bw = 250, bx = 150;
  rr(ctx, bx - 20, -40, bw, 80, 40); ctx.fillStyle = on ? PAL.green : PAL.goldHi; ctx.fill();
  ctx.fillStyle = on ? '#fff' : PAL.card; font(ctx, 28, 800, 1); ctx.textAlign = 'center';
  if (on) { checkMark(ctx, bx + 18, 0, 28, '#fff', 6); ctx.fillText('SIGUIENDO', bx + 125, 2); } else ctx.fillText('+ SEGUIR', bx + bw / 2 - 20, 2);
  if (t > tap - 0.15 && t < tap + 0.35) { const p = (t - tap + 0.15) / 0.5; ctx.strokeStyle = `rgba(255,255,255,${1 - p})`; ctx.lineWidth = 5; ctx.beginPath(); ctx.arc(bx + 105, 8, 20 + 50 * p, 0, Math.PI * 2); ctx.stroke(); }
  ctx.restore();
}
function drawSubtitle(t) {
  const s = P.subs; let cur = null, i;
  for (i = 0; i < s.length; i++) { if (s[i].t > t) break; cur = s[i]; }
  if (!cur) return; const nxt = s[i]; const tEnd = nxt ? Math.min(nxt.t, cur.e + 0.6) : cur.e + 0.8; if (t > tEnd) return;
  const a = 0.4 + 0.6 * clamp((t - cur.t) / 0.12);
  ctx.save(); ctx.globalAlpha = a; ctx.shadowColor = 'rgba(0,0,0,.45)'; ctx.shadowBlur = 14; ctx.shadowOffsetY = 3;
  fitFont(ctx, cur.text, 80, 800, 980, -0.8); ctx.fillStyle = PAL.text; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(cur.text, 540, 1454); ctx.restore();
}
function drawDisclaimer() {
  ctx.fillStyle = PAL.text2; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  P.disclaimer.forEach((l, k) => { fitFont(ctx, l, 20, 400, 1000, 0); ctx.fillText(l, 540, 1541 + k * 25); });
}

// ───────────────────────── cuadro ─────────────────────────
function draw(t) {
  const cam = camera(t);
  drawSky(); drawSkyline(cam);
  ctx.drawImage(BG.vign, 0, 0);
  drawMid(cam, t); drawGround(cam);
  // edificios de atrás hacia adelante
  drawGoal(cam, t);
  for (let i = 0; i < P.world.lots.length; i++) drawLot(cam, i, t);
  drawHome(cam, t);
  drawPops(cam, t);
  drawActors(cam, t); drawBills(cam, t);
  drawBokeh(t);
  // tablero
  const a = boardAlpha(t);
  drawProgress(t);
  if (a > 0) { drawBrand(t, a); drawTiles(t, a); drawCounters(t, a); drawTicker(t, a); drawLabel(t, a); drawSigla(t, a); }
  drawCover(t); drawCards(t); drawSeal(t); drawBubble(t); drawFollow(t); drawCoins(t);
  drawSubtitle(t); drawDisclaimer();
}
function titleBlock(th, dy = 0) {
  font(ctx, 26, 800, 4); const chip = th.chip || 'EXPLICADO', cw = ctx.measureText(chip).width + 70;
  rr(ctx, 540 - cw / 2, 190 + dy, cw, 58, 29); ctx.fillStyle = PAL.goldHi; ctx.fill(); ctx.fillStyle = PAL.card; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(chip, 540, 221 + dy);
  const nl = (th.title || []).length, dyS = Math.max(0, nl - 2) * 128;
  (th.title || []).forEach((l, k) => richText(ctx, l, 540, 380 + dy + k * 128, 118, 800, PAL.text, PAL.goldHi, 1000));
  if (th.sub) { dy += dyS; fitFont(ctx, th.sub, 34, 800, 940, 1); const w = ctx.measureText(th.sub).width + 60; rr(ctx, 540 - w / 2, 560 + dy, w, 70, 35); ctx.fillStyle = PAL.blueTag; ctx.fill();
    ctx.fillStyle = PAL.text; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(th.sub, 540, 597 + dy); }
}
function drawCover(t) {
  if (!B0 || t > B0 + 0.3) return; const a = 1 - clamp((t - B0) / 0.3);
  ctx.save(); ctx.globalAlpha = a; ctx.fillStyle = 'rgba(5,7,25,.55)'; ctx.fillRect(0, 0, W, 760); titleBlock(P.thumb || {}, 40); ctx.restore();
}
// Miniatura vertical (= portada): la calle con la presentadora y la pregunta grande.
function drawThumb() {
  const th = P.thumb || {}, t = P.thumb_t || (ROUNDS.length ? ROUNDS[ROUNDS.length - 1].t1 - 0.2 : 10);
  const cam = {x: 40, z: 1.0};
  drawSky(); drawSkyline(cam); ctx.drawImage(BG.vign, 0, 0); drawMid(cam, 3); drawGround(cam);
  spriteAt(SPR.home, cam, 0, 0, 0.5, 1);
  spriteAt(SPR.p_point, cam, -330, 52, 0.5, 0.975); if (th.second) spriteAt(SPR.second, cam, 290, 52, 0.5, 1);
  ctx.fillStyle = 'rgba(5,7,25,.55)'; ctx.fillRect(0, 0, W, 760); titleBlock(th);
  if (!th.badge) return;
  ctx.save(); ctx.translate(540, 1340); ctx.rotate(-0.04); fitFont(ctx, th.badge, 40, 800, 820, 1); const bt = th.badge, bw = ctx.measureText(bt).width + 150;
  ctx.fillStyle = PAL.green; rr(ctx, -bw / 2, -50, bw, 100, 50); ctx.fill(); ctx.strokeStyle = '#fff'; ctx.lineWidth = 5; ctx.stroke();
  checkMark(ctx, -bw / 2 + 58, 0, 44, '#fff', 10); ctx.fillStyle = '#fff'; ctx.textAlign = 'left'; ctx.textBaseline = 'middle'; ctx.fillText(bt, -bw / 2 + 100, 3); ctx.restore();
}

async function setup(plan, assets = {}) {
  P = plan; prepare(); TILE_T = tileTimes(); B0 = (P.cover && P.cover.until) || 0;
  await document.fonts.load('800 40px PJS'); await document.fonts.load('700 40px PJS'); await document.fonts.load('600 40px PJS'); await document.fonts.load('400 40px PJS');
  if (assets.logo) { ASSETS.logo = new Image(); ASSETS.logo.src = assets.logo; await ASSETS.logo.decode(); }
  // fondo fijo
  BG.sky = canvas(W, H); { const g = BG.sky.getContext('2d'), gr = g.createLinearGradient(0, 0, 0, GY);
    gr.addColorStop(0, PAL.sky0); gr.addColorStop(0.55, PAL.sky1); gr.addColorStop(1, '#161C40'); g.fillStyle = gr; g.fillRect(0, 0, W, H);
    const r = rnd(3); for (let k = 0; k < 90; k++) { g.fillStyle = `rgba(255,255,255,${0.2 + r() * 0.5})`; g.fillRect(r() * W, r() * 700, 2, 2); } }
  BG.sky2 = makeSkyline();
  BG.vign = canvas(W, H); { const g = BG.vign.getContext('2d'), gr = g.createLinearGradient(0, 0, 0, 700);
    gr.addColorStop(0, 'rgba(5,7,25,.7)'); gr.addColorStop(1, 'rgba(5,7,25,0)'); g.fillStyle = gr; g.fillRect(0, 0, W, 700); }
  BG.glow = glowSprite(64, 'rgba(240,200,110,A)', 0.55);
  BG.bokeh = glowSprite(64, 'rgba(226,194,122,A)', 0.9);
  SPR.home = makeBuilding(P.world.home.type, P.world.home.label, P.world.home);
  P.world.lots.forEach((l, i) => { SPR['lot' + i] = makeBuilding(l.type, l.label, l); });
  for (const pose of Object.keys(POSES)) { SPR['p_' + pose] = makePresenter(pose, false); SPR['p_' + pose + '_o'] = makePresenter(pose, true); }
  SPR.second = makeSecond(); SPR.crowd = makeCrowd();
  return true;
}
function frame(t, q = 0.9) { draw(t); return C.toDataURL('image/jpeg', q).slice(23); }
function thumb(q = 0.92) { drawThumb(); return C.toDataURL('image/jpeg', q).slice(23); }
window.setup = setup; window.fits = () => FIT; window.frame = frame; window.thumb = thumb; window.draw = draw;
