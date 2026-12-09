/* El Foco · motor de escenas (estilo cuaderno). Determinista: window.seek(t) pinta el cuadro del segundo t.
   Lo carga build.py dentro de un HTML autocontenido junto con rough.js, fuentes, imágenes y window.PROJECT.
   No se edita en cada ejecución: cada día solo cambian scenes.json y los tiempos de la voz. */
(function () {
  'use strict';
  const P = window.PROJECT;
  const FMT = P.format;                       // 'h' | 'v' | 'thumb_h' | 'thumb_v'
  const IS_V = FMT === 'v' || FMT === 'thumb_v';
  const W = IS_V ? 1080 : 1920, H = IS_V ? 1920 : 1080;
  const C = {
    paper: '#F7FCFB', rule: 'rgba(227,234,233,0.65)', ink: '#16181D', grey: '#8A8F98', note: '#6B7079',
    sub: '#4A4F57', crimson: '#8A0A1E', amber: '#F2A20E', amberFill: '#F6D98A', teal: '#2B8C8A', white: '#FFFFFF'
  };
  const SERIF = '"Crimson Pro"', SANS = '"Nunito"';
  const L = IS_V ? {   // retícula vertical: usa todo el lienzo hasta y = 1500 (debajo, zona de la interfaz de TikTok/Reels)
    mx: 72, label: [72, 120], headTop: 236, headW: 936, headSize: 100, headMin: 70, headLines: 3,
    vis: { x: 72, y: 660, w: 936, h: 560 }, wide: { x: 72, y: 660, w: 936, h: 560 },
    noteY: 1248, noteW: 936, noteSize: 24, subY: 1318, subSize: 60, safeBottom: 1500, safeRight: 1008
  } : {
    mx: 120, label: [120, 56], headTop: 150, headW: 820, headSize: 80, headMin: 60, headLines: 3,
    vis: { x: 1000, y: 200, w: 820, h: 700 }, wide: { x: 120, y: 520, w: 1700, h: 400 },
    noteY: 1008, noteW: 1680, noteSize: 22, subY: 930, subSize: 40, safeBottom: 1080, safeRight: 1880
  };
  const cv = document.getElementById('c');
  cv.width = W; cv.height = H;
  const ctx = cv.getContext('2d');
  const rc = rough.canvas(cv);
  const IMG = window.IMAGES || {};
  const ISSUES = [];
  const issue = (k, msg) => { if (!ISSUES.some(i => i.k === k && i.msg === msg)) ISSUES.push({ k, msg }); };

  // ---------- utilidades ----------
  const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));
  const ease = x => { x = clamp(x); return x < 0.5 ? 2 * x * x : 1 - Math.pow(-2 * x + 2, 2) / 2; };
  const prog = (t, at, d) => (at == null ? 1 : clamp((t - at) / d));
  let SEED = 1;
  const seedOf = s => { let h = 2166136261; for (const ch of String(s)) { h ^= ch.charCodeAt(0); h = Math.imul(h, 16777619); } return (h >>> 0) % 100000 + 1; };
  const R = (key, extra) => Object.assign({ seed: seedOf(key), roughness: 1.0, bowing: 0.6, strokeWidth: 2.2, stroke: C.ink, hachureGap: 8, hachureAngle: -41 }, extra || {});

  function font(kind, size) {
    const f = { serif: `500 ${size}px ${SERIF}`, serifI: `italic 500 ${size}px ${SERIF}`, serifB: `600 ${size}px ${SERIF}`,
      serifBI: `italic 600 ${size}px ${SERIF}`, sans: `600 ${size}px ${SANS}`, sansB: `800 ${size}px ${SANS}` }[kind];
    ctx.font = f; return f;
  }
  // texto enriquecido: *palabra* = itálica carmesí. Devuelve tokens {t, em}
  function richTokens(s) {
    const out = []; const parts = String(s).split(/(\*[^*]+\*)/);
    for (const p of parts) {
      if (!p) continue;
      const em = p.startsWith('*') && p.endsWith('*');
      const txt = em ? p.slice(1, -1) : p;
      txt.split(/(\s+)/).forEach(w => { if (w) out.push({ t: w, em }); });
    }
    return out;
  }
  // corta en líneas; las cifras con espacio duro ( ) no se parten
  function layoutRich(s, size, maxW, kind = 'serif') {
    // agrupa tokens sin espacio entre ellos («¿» + «negocian») para que nunca se separen al cortar la línea
    const toks = richTokens(s); const groups = []; let g = [];
    for (const tk of toks) { if (/^\s+$/.test(tk.t)) { if (g.length) groups.push(g); groups.push([tk]); g = []; } else g.push(tk); }
    if (g.length) groups.push(g);
    const measure = tk => { font(tk.em ? (kind === 'serif' ? 'serifI' : 'sansB') : kind, size); return ctx.measureText(tk.t).width; };
    const lines = [[]]; let x = 0;
    for (const gr of groups) {
      const isSp = gr.length === 1 && /^\s+$/.test(gr[0].t);
      const ms = gr.map(tk => ({ ...tk, w: measure(tk) })); const gw = ms.reduce((a, b) => a + b.w, 0);
      if (isSp) { if (lines[lines.length - 1].length) { lines[lines.length - 1].push(...ms); x += gw; } continue; }
      if (x + gw > maxW && lines[lines.length - 1].length) {
        const ln = lines[lines.length - 1]; while (ln.length && /^\s+$/.test(ln[ln.length - 1].t)) ln.pop();
        lines.push([]); x = 0;
      }
      lines[lines.length - 1].push(...ms); x += gw;
    }
    const ln = lines[lines.length - 1]; while (ln.length && /^\s+$/.test(ln[ln.length - 1].t)) ln.pop();
    const widths = lines.map(l => l.reduce((a, b) => a + b.w, 0));
    return { lines, widths, size, kind, maxLineW: Math.max(0, ...widths) };
  }
  function fitRich(s, size, minSize, maxW, maxLines, kind = 'serif', key = '') {
    let L2;
    for (let sz = size; sz >= minSize; sz -= 2) {
      L2 = layoutRich(s, sz, maxW, kind);
      if (L2.lines.length <= maxLines && L2.maxLineW <= maxW) return L2;
    }
    issue('overflow', `Texto no cabe ni a ${minSize}px: «${s}» ${key}`);
    return L2;
  }
  function drawRich(Lr, x, yTop, opts = {}) {
    const lh = Lr.size * (opts.lh || 1.08); const align = opts.align || 'left';
    const col = opts.color || C.ink, emCol = opts.emColor || C.crimson;
    ctx.textBaseline = 'alphabetic';
    Lr.lines.forEach((ln, i) => {
      let cx = align === 'center' ? x - Lr.widths[i] / 2 : x;
      const y = yTop + Lr.size * 0.86 + i * lh;
      for (const tk of ln) {
        font(tk.em ? (Lr.kind === 'serif' ? 'serifI' : 'sansB') : Lr.kind, Lr.size);
        ctx.fillStyle = tk.em ? emCol : col; ctx.fillText(tk.t, cx, y); cx += tk.w;
      }
    });
    return yTop + Lr.lines.length * lh;
  }
  function wrapPlain(s, kind, size, maxW) { return layoutRich(String(s).replace(/\*/g, ''), size, maxW, kind); }
  function textW(s, kind, size) { font(kind, size); return ctx.measureText(s).width; }
  function alpha(a, fn) { if (a <= 0.001) return; ctx.save(); ctx.globalAlpha *= a; fn(); ctx.restore(); }
  function wipe(p, x, y, w, h, fn) { if (p <= 0) return; ctx.save(); ctx.beginPath(); ctx.rect(x - 20, y - 20, (w + 40) * ease(p), h + 40); ctx.clip(); fn(); ctx.restore(); }

  // ---------- papel, etiqueta ----------
  function paper(bg) {
    ctx.fillStyle = bg || C.paper; ctx.fillRect(0, 0, W, H);
    if (bg && bg !== C.paper) return;
    ctx.fillStyle = C.rule; for (let y = 44; y < H; y += 44) ctx.fillRect(0, y, W, 1);
  }
  function label(x, y, size, center) {
    const txt = 'El Foco'; font('serifI', size); const tw = ctx.measureText(txt).width;
    const w = tw + size * 1.3, h = size * 1.55; const x0 = center ? x - w / 2 : x;
    ctx.save(); ctx.fillStyle = C.amber; ctx.beginPath();
    const sk = h * Math.tan(8 * Math.PI / 180);
    ctx.moveTo(x0 + sk, y); ctx.lineTo(x0 + w + sk, y); ctx.lineTo(x0 + w - sk, y + h); ctx.lineTo(x0 - sk, y + h); ctx.closePath(); ctx.fill();
    ctx.fillStyle = C.ink; ctx.textBaseline = 'middle'; ctx.fillText(txt, x0 + (w - tw) / 2, y + h / 2 + 1); ctx.restore();
    return { x: x0, y, w, h };
  }

  // ---------- pictogramas a mano (rough.js) ----------
  // Cada uno se dibuja en una caja de 100x100 escalada. Color de acento ámbar en una sola pieza.
  const PICTO = {
    car: (g) => { g.path('M8 66 L8 52 Q10 46 18 45 L30 44 L40 30 Q43 27 48 27 L70 27 Q75 27 78 31 L88 44 Q94 46 94 52 L94 66 Z', { fill: C.amberFill, fillStyle: 'hachure' }); g.path('M43 31 L38 43 L62 43 L62 31 Z M66 31 L66 43 L84 43 L76 31 Z', { fill: C.white, fillStyle: 'solid' }); g.circle(28, 67, 16, { fill: '#ddd', fillStyle: 'solid' }); g.circle(74, 67, 16, { fill: '#ddd', fillStyle: 'solid' }); g.line(2, 76, 98, 76, { stroke: C.grey }); },
    factory: (g) => { g.path('M6 86 L6 48 L28 36 L28 48 L50 36 L50 48 L72 36 L72 86 Z', { fill: C.amberFill, fillStyle: 'hachure' }); g.rectangle(76, 16, 12, 70); g.rectangle(14, 62, 10, 12); g.rectangle(34, 62, 10, 12); g.rectangle(54, 62, 10, 12); g.line(2, 86, 98, 86, { stroke: C.grey }); g.path('M82 12 Q86 6 92 8', { stroke: C.grey }); },
    coins: (g) => { for (let i = 0; i < 4; i++) g.ellipse(38, 78 - i * 10, 52, 16, { fill: i === 3 ? C.amberFill : '#eee', fillStyle: 'solid' }); g.ellipse(72, 74, 40, 40, { fill: C.amberFill, fillStyle: 'hachure' }); g.text && 0; },
    bill: (g) => { g.rectangle(10, 30, 80, 44, { fill: C.amberFill, fillStyle: 'hachure' }); g.circle(50, 52, 20, { fill: C.white, fillStyle: 'solid' }); g.line(18, 38, 30, 38); g.line(70, 66, 82, 66); },
    calendar: (g) => { g.rectangle(14, 18, 72, 70, { fill: C.white, fillStyle: 'solid' }); g.rectangle(14, 18, 72, 18, { fill: C.amberFill, fillStyle: 'solid' }); g.line(30, 10, 30, 24); g.line(70, 10, 70, 24); for (let r = 0; r < 3; r++) for (let c = 0; c < 4; c++) g.rectangle(22 + c * 15, 44 + r * 13, 8, 7, { strokeWidth: 1.4 }); },
    document: (g) => { g.path('M22 8 L64 8 L80 24 L80 92 L22 92 Z', { fill: C.white, fillStyle: 'solid' }); g.path('M64 8 L64 24 L80 24'); for (let i = 0; i < 5; i++) g.line(32, 36 + i * 10, 70, 36 + i * 10, { stroke: C.grey, strokeWidth: 1.6 }); g.circle(62, 80, 16, { fill: C.amberFill, fillStyle: 'solid' }); },
    cart: (g) => { g.path('M6 18 L20 18 L30 64 L80 64 L90 30 L24 30', { strokeWidth: 2.6 }); g.path('M27 34 L86 34 L80 58 L32 58 Z', { fill: C.amberFill, fillStyle: 'hachure' }); g.circle(36, 76, 10); g.circle(74, 76, 10); },
    house: (g) => { g.path('M12 48 L50 14 L88 48', { strokeWidth: 2.6 }); g.rectangle(20, 46, 60, 44, { fill: C.amberFill, fillStyle: 'hachure' }); g.rectangle(42, 64, 16, 26, { fill: C.white, fillStyle: 'solid' }); },
    globe: (g) => { g.circle(50, 50, 78, { fill: C.amberFill, fillStyle: 'hachure' }); g.ellipse(50, 50, 34, 78); g.line(11, 50, 89, 50); g.path('M16 30 Q50 40 84 30'); g.path('M16 70 Q50 60 84 70'); },
    scale: (g) => { g.line(50, 14, 50, 86); g.line(20, 26, 80, 26); g.line(32, 90, 68, 90); g.path('M20 26 L8 56 L32 56 Z'); g.path('M80 26 L68 56 L92 56 Z'); g.ellipse(20, 58, 28, 8, { fill: C.amberFill, fillStyle: 'solid' }); g.ellipse(80, 58, 28, 8, { fill: '#eee', fillStyle: 'solid' }); },
    up: (g) => { g.line(10, 90, 92, 90, { stroke: C.grey }); g.line(10, 90, 10, 8, { stroke: C.grey }); g.path('M14 78 L36 62 L52 68 L86 24', { stroke: C.teal, strokeWidth: 3.2 }); g.path('M72 24 L86 24 L86 38', { stroke: C.teal, strokeWidth: 3.2 }); },
    down: (g) => { g.line(10, 90, 92, 90, { stroke: C.grey }); g.line(10, 90, 10, 8, { stroke: C.grey }); g.path('M14 22 L36 40 L52 34 L86 76', { stroke: C.crimson, strokeWidth: 3.2 }); g.path('M72 76 L86 76 L86 62', { stroke: C.crimson, strokeWidth: 3.2 }); },
    bank: (g) => { g.path('M8 34 L50 10 L92 34 Z', { fill: C.amberFill, fillStyle: 'hachure' }); for (let i = 0; i < 4; i++) g.rectangle(18 + i * 18, 40, 8, 38); g.rectangle(10, 80, 80, 8); },
    ship: (g) => { g.path('M6 60 L94 60 L82 82 L16 82 Z', { fill: C.amberFill, fillStyle: 'hachure' }); g.rectangle(22, 40, 18, 20); g.rectangle(42, 40, 18, 20, { fill: '#eee', fillStyle: 'solid' }); g.rectangle(62, 40, 18, 20); g.path('M2 90 Q14 84 26 90 Q38 96 50 90 Q62 84 74 90 Q86 96 98 90', { stroke: C.teal }); },
    handshake: (g) => { g.path('M4 40 L28 36 L48 50 L36 62 Q30 66 24 60 L4 60', { fill: '#eee', fillStyle: 'solid' }); g.path('M96 40 L72 36 L50 44 L64 70 Q70 74 76 68 L96 60', { fill: C.amberFill, fillStyle: 'hachure' }); g.path('M40 56 L52 68 M46 50 L60 64'); },
    question: (g) => { g.circle(50, 50, 84, { fill: C.amberFill, fillStyle: 'hachure' }); g.path('M36 38 Q36 22 50 22 Q66 22 66 36 Q66 46 52 52 L52 62', { strokeWidth: 4 }); g.circle(52, 76, 5, { fill: C.ink, fillStyle: 'solid' }); },
    phone: (g) => { g.rectangle(30, 8, 40, 84, { fill: C.white, fillStyle: 'solid' }); g.rectangle(35, 18, 30, 56, { fill: C.amberFill, fillStyle: 'hachure' }); g.circle(50, 83, 6); },
    oil: (g) => { g.path('M50 8 Q24 46 24 62 Q24 88 50 88 Q76 88 76 62 Q76 46 50 8 Z', { fill: C.amberFill, fillStyle: 'hachure' }); g.path('M38 62 Q38 74 48 76', { stroke: C.grey }); },
    people: (g) => { [[28, C.white], [72, C.white], [50, C.amberFill]].forEach(([x, f], i) => { const y = i === 2 ? 0 : 8; g.circle(x, 30 + y, 20, { fill: f, fillStyle: 'solid' }); g.path(`M${x - 18} ${88} Q${x - 18} ${50 + y} ${x} ${50 + y} Q${x + 18} ${50 + y} ${x + 18} 88 Z`, { fill: f, fillStyle: i === 2 ? 'hachure' : 'solid' }); }); },
    plane: (g) => { g.path('M8 54 L92 40 Q98 40 96 46 L14 62 Z', { fill: C.amberFill, fillStyle: 'hachure' }); g.path('M46 48 L30 20 L40 18 L62 45'); g.path('M50 58 L40 84 L50 84 L64 56'); },
    chip: (g) => { g.rectangle(26, 26, 48, 48, { fill: C.amberFill, fillStyle: 'hachure' }); for (let i = 0; i < 4; i++) { const p = 32 + i * 12; g.line(p, 12, p, 26); g.line(p, 74, p, 88); g.line(12, p, 26, p); g.line(74, p, 88, p); } },
    percent: (g) => { g.circle(28, 28, 26, { fill: C.amberFill, fillStyle: 'solid' }); g.circle(72, 72, 26, { fill: C.amberFill, fillStyle: 'solid' }); g.line(80, 12, 20, 88, { strokeWidth: 4 }); },
    coffee: (g) => { g.path('M18 36 L74 36 L68 86 L24 86 Z', { fill: C.white, fillStyle: 'solid' }); g.path('M74 46 Q92 46 90 60 Q88 72 70 70'); g.path('M24 44 L68 44 L66 60 L26 60 Z', { fill: C.amberFill, fillStyle: 'hachure' }); g.path('M36 26 Q32 18 38 10 M52 26 Q48 18 54 10', { stroke: C.grey }); },
  };
  PICTO.money = PICTO.coins;
  function drawPicto(name, x, y, size, p, key, color) {
    const fn = PICTO[name] || PICTO.question;
    if (!PICTO[name]) issue('picto', `Pictograma desconocido «${name}»; se usó «question». Opciones: ${Object.keys(PICTO).join(', ')}`);
    const s = size / 100;
    wipe(p, x, y, size, size, () => {
      ctx.save(); ctx.translate(x, y); ctx.scale(s, s);
      let n = 0;
      const o = (extra) => R(key + ':' + (n++), Object.assign({ strokeWidth: 2.4 / s * 0.9 * (size / 300), roughness: 0.9 }, extra || {}, color ? { stroke: color } : {}));
      const g = {
        path: (d, e) => rc.path(d, o(e)), circle: (cx, cy, dd, e) => rc.circle(cx, cy, dd, o(e)), ellipse: (cx, cy, w, h, e) => rc.ellipse(cx, cy, w, h, o(e)),
        rectangle: (a, b, c, d, e) => rc.rectangle(a, b, c, d, o(e)), line: (a, b, c, d, e) => rc.line(a, b, c, d, o(e))
      };
      fn(g); ctx.restore();
    });
  }

  // ---------- elementos visuales ----------
  const FILL = { amber: { fill: C.amberFill, fillStyle: 'hachure', hachureGap: 8 }, solid: { fill: C.amberFill, fillStyle: 'solid' },
    ref: { fill: '#16181D', fillStyle: 'hachure', hachureGap: 9, fillWeight: 1 }, crimson: { fill: C.crimson, fillStyle: 'hachure', stroke: C.crimson },
    teal: { fill: C.teal, fillStyle: 'hachure', stroke: C.teal }, grey: { fill: '#C9CDD2', fillStyle: 'hachure', stroke: C.grey } };

  function elBars(el, r, t, key) {
    const vals = el.values || []; const n = vals.length || 1;
    const maxV = Math.max(...vals.map(v => Math.abs(v.value)), 1e-9);
    const labelH = IS_V ? 110 : 84, topPad = 90;
    const hasNeg = vals.some(v => v.value < 0);
    const base = hasNeg ? r.y + topPad + (r.h - topPad - labelH) * 0.72 : r.y + r.h - labelH;
    const maxH = hasNeg ? (base - r.y - topPad) : (r.h - labelH - topPad);
    const bw = Math.min(IS_V ? 230 : 240, r.w / (n * 1.55)); const gap = (r.w - bw * n) / (n + 1);
    rc.line(r.x, base, r.x + r.w, base, R(key + 'base', { strokeWidth: 2 }));
    vals.forEach((v, i) => {
      const p = ease(prog(t, v.at, 0.75)); if (p <= 0) return;
      const x = r.x + gap + i * (bw + gap); const h = Math.max(2, maxH * Math.abs(v.value) / maxV * p);
      const y = v.value >= 0 ? base - h : base;
      rc.rectangle(x, y, bw, h, R(key + 'b' + i + ':' + Math.round(h / 6), FILL[v.style || (i === n - 1 ? 'amber' : 'ref')]));
      alpha(clamp((p - 0.6) / 0.4), () => {
        const disp = v.display != null ? String(v.display) : String(v.value);
        let sz = IS_V ? 56 : 52; font('serifB', sz); while (ctx.measureText(disp).width > bw + gap * 0.9 && sz > 30) font('serifB', sz -= 2);
        ctx.fillStyle = v.value < 0 ? C.crimson : C.ink; ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic';
        ctx.fillText(disp, x + bw / 2, v.value >= 0 ? y - 16 : y + h + sz);
        ctx.textAlign = 'left';
      });
      alpha(p, () => {
        const lab = wrapPlain(v.label || '', 'sansB', IS_V ? 38 : 30, bw + gap * 0.8);
        if (lab.lines.length > 2) issue('overflow', `Etiqueta de barra larga: «${v.label}» ${key}`);
        ctx.fillStyle = C.sub;
        drawRich(lab, x + bw / 2, (v.value >= 0 ? base : base) + 14 + (v.value < 0 ? 0 : 0) + (hasNeg && v.value < 0 ? -lab.lines.length * 34 - 30 : 0), { align: 'center', color: C.sub, lh: 1.15 });
      });
    });
  }
  function fmtNum(x, dec, sep) { const s = x.toFixed(dec); const [a, b] = s.split('.'); const a2 = a.replace(/\B(?=(\d{3})+(?!\d))/g, sep === false ? '' : ','); return b ? a2 + '.' + b : a2; }
  function elCounter(el, r, t, key) {
    const p = ease(prog(t, el.at, 0.7)); if (p <= 0) return;
    const dec = el.decimals || 0; const v = (el.from || 0) + (el.value - (el.from || 0)) * p;
    const txt = (el.prefix || '') + fmtNum(v, dec, el.thousands) + (el.suffix || '');
    const finalTxt = (el.prefix || '') + fmtNum(el.value, dec, el.thousands) + (el.suffix || '');
    let sz = IS_V ? 210 : 190; font('serifB', sz); while (ctx.measureText(finalTxt).width > r.w && sz > 60) font('serifB', sz -= 4);
    ctx.fillStyle = el.color === 'crimson' ? C.crimson : C.ink; ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic';
    const cy = r.y + r.h * 0.5; ctx.fillText(txt, r.x + r.w / 2, cy);
    ctx.textAlign = 'left';
    const uw = Math.min(r.w, ctx.measureText(finalTxt).width);
    wipe(clamp((t - el.at - 0.5) / 0.4), r.x + r.w / 2 - uw / 2, cy + 10, uw, 30, () => rc.line(r.x + r.w / 2 - uw / 2, cy + 24, r.x + r.w / 2 + uw / 2, cy + 20, R(key + 'u', { stroke: C.amber, strokeWidth: 6 })));
    if (el.label) alpha(p, () => { const lb = wrapPlain(el.label, 'sansB', IS_V ? 40 : 36, r.w); drawRich(lb, r.x + r.w / 2, cy + 60, { align: 'center', color: C.sub, lh: 1.2 }); });
  }
  function elStat(el, r, t, key) {
    const p = prog(t, el.at, 0.5); if (p <= 0) return;
    const big = fitRich(el.text, IS_V ? 150 : 130, 56, r.w, 2, 'serif', key);
    const totalH = big.lines.length * big.size * 1.08 + (el.label ? 120 : 0);
    let y = r.y + (r.h - totalH) / 2;
    alpha(ease(p), () => { y = drawRich(big, r.x + r.w / 2, y, { align: 'center' }); });
    wipe(clamp((t - el.at - 0.3) / 0.4), r.x + (r.w - big.maxLineW) / 2, y, big.maxLineW, 30, () => rc.line(r.x + (r.w - big.maxLineW) / 2, y + 10, r.x + (r.w + big.maxLineW) / 2, y + 6, R(key + 'u', { stroke: C.amber, strokeWidth: 6 })));
    if (el.label) alpha(clamp((t - el.at - 0.3) / 0.4), () => { const lb = wrapPlain(el.label, 'sansB', IS_V ? 38 : 34, r.w); drawRich(lb, r.x + r.w / 2, y + 40, { align: 'center', color: C.sub, lh: 1.2 }); });
  }
  function elTimeline(el, r, t, key) {
    const pts = el.points || []; const n = pts.length; if (!n) return;
    const p0 = prog(t, el.at, 0.6);
    if (IS_V) { // columna: línea vertical a la izquierda, textos a la derecha
      const x = r.x + 40, y0 = r.y + 40, y1 = r.y + r.h - 110; const step = n > 1 ? (y1 - y0) / (n - 1) : 0;
      let reach = y0 + (y1 - y0) * 0.02 * p0;
      pts.forEach((pt, i) => { if (t >= (pt.at ?? el.at)) reach = Math.max(reach, y0 + i * step); });
      rc.line(x, y0, x, Math.max(y0 + 1, reach), R(key + 'L' + Math.round(reach / 8), { stroke: C.teal, strokeWidth: 4 }));
      pts.forEach((pt, i) => {
        const pp = ease(prog(t, pt.at ?? el.at, 0.4)); if (pp <= 0) return; const y = y0 + i * step;
        alpha(pp, () => {
          rc.circle(x, y, 30, R(key + 'd' + i, { fill: C.amber, fillStyle: 'solid', stroke: C.ink }));
          font('serifB', 66); ctx.fillStyle = C.ink; ctx.textBaseline = 'middle'; ctx.fillText(pt.label, x + 56, y - 18);
          if (pt.sub) { const s = wrapPlain(pt.sub, 'sansB', 38, r.w - 110); drawRich(s, x + 56, y + 22, { color: C.sub, lh: 1.15 }); }
          ctx.textBaseline = 'alphabetic';
        });
      });
    } else {
      const y = r.y + r.h * 0.38, x0 = r.x + 40, x1 = r.x + r.w - 40; const step = n > 1 ? (x1 - x0) / (n - 1) : 0;
      let reach = x0 + 2;
      pts.forEach((pt, i) => { if (t >= (pt.at ?? el.at)) reach = Math.max(reach, x0 + i * step); });
      rc.line(x0, y, Math.max(x0 + 1, reach), y, R(key + 'L' + Math.round(reach / 8), { stroke: C.teal, strokeWidth: 4 }));
      pts.forEach((pt, i) => {
        const pp = ease(prog(t, pt.at ?? el.at, 0.4)); if (pp <= 0) return; const x = x0 + i * step;
        alpha(pp, () => {
          rc.circle(x, y, 30, R(key + 'd' + i, { fill: C.amber, fillStyle: 'solid' }));
          font('serifB', 48); ctx.fillStyle = C.ink; ctx.textAlign = 'center'; ctx.fillText(pt.label, x, y - 36); ctx.textAlign = 'left';
          if (pt.sub) { const s = wrapPlain(pt.sub, 'sansB', 28, Math.min(380, step * 0.92 || 380)); drawRich(s, x, y + 34, { align: 'center', color: C.sub, lh: 1.15 }); }
        });
      });
    }
  }
  function boxAt(x, y, w, h, it, t, key, i) {
    const pp = ease(prog(t, it.at, 0.45)); if (pp <= 0) return;
    alpha(pp, () => {
      rc.rectangle(x, y, w, h, R(key + 'x' + i, FILL[it.style] ? Object.assign({}, FILL[it.style], { fillStyle: 'solid', fill: it.style === 'amber' ? C.amberFill : it.style === 'crimson' ? '#F3D9DC' : it.style === 'teal' ? '#D5ECEB' : '#FFFFFF', stroke: C.ink }) : { fill: '#FFFFFF', fillStyle: 'solid' }));
      const pad = IS_V ? 30 : 22; const tsz = IS_V ? 52 : 36;
      const tt = fitRich(it.title || '', tsz, 26, w - pad * 2, 2, 'sansB', key);
      let yy = drawRich(tt, x + pad, y + pad, { lh: 1.12 });
      (it.lines || []).forEach((ln, j) => {
        const lp = prog(t, (typeof ln === 'object' ? ln.at : null) ?? it.at, 0.35); if (lp <= 0) return;
        const txt = typeof ln === 'object' ? ln.text : ln;
        const lw = wrapPlain('· ' + txt, 'sans', IS_V ? 42 : 30, w - pad * 2);
        alpha(lp, () => { yy = drawRich(lw, x + pad, yy + 8, { color: C.sub, lh: 1.15 }); });
      });
      if (yy > y + h + 4) issue('overflow', `Caja «${it.title}» desbordada ${key}`);
    });
  }
  function arrow(x1, y1, x2, y2, key, p) {
    if (p <= 0) return; const xe = x1 + (x2 - x1) * p, ye = y1 + (y2 - y1) * p;
    rc.line(x1, y1, xe, ye, R(key, { strokeWidth: 2.6 }));
    if (p > 0.9) { const a = Math.atan2(y2 - y1, x2 - x1), s = 16; rc.line(x2, y2, x2 - s * Math.cos(a - 0.5), y2 - s * Math.sin(a - 0.5), R(key + 'h1', { strokeWidth: 2.6 })); rc.line(x2, y2, x2 - s * Math.cos(a + 0.5), y2 - s * Math.sin(a + 0.5), R(key + 'h2', { strokeWidth: 2.6 })); }
  }
  function elBoxes(el, r, t, key) {
    const its = el.items || []; const n = its.length; if (!n) return; const flow = el.mode === 'flow';
    if (IS_V) {
      const gapY = flow ? 70 : 30; const bh = (r.h - gapY * (n - 1)) / n;
      its.forEach((it, i) => { const y = r.y + i * (bh + gapY); boxAt(r.x, y, r.w, bh, it, t, key, i);
        if (flow && i > 0) arrow(r.x + r.w / 2, y - gapY + 8, r.x + r.w / 2, y - 8, key + 'a' + i, ease(prog(t, it.at, 0.35))); });
    } else {
      const gapX = flow ? 90 : 40; const bw = (r.w - gapX * (n - 1)) / n; const bh = Math.min(r.h, flow ? 320 : 460);
      const y = r.y + (r.h - bh) / 2;
      its.forEach((it, i) => { const x = r.x + i * (bw + gapX); boxAt(x, y, bw, bh, it, t, key, i);
        if (flow && i > 0) arrow(x - gapX + 10, y + bh / 2, x - 10, y + bh / 2, key + 'a' + i, ease(prog(t, it.at, 0.35))); });
    }
  }
  function elList(el, r, t, key) {
    const its = el.items || []; const n = its.length; const sz = IS_V ? 66 : 50; const step = Math.min(r.h / n, sz * 2.9);
    its.forEach((it, i) => {
      const pp = ease(prog(t, it.at ?? el.at, 0.4)); if (pp <= 0) return; const y = r.y + i * step;
      alpha(pp, () => {
        rc.circle(r.x + 34, y + sz * 0.55, sz * 1.15, R(key + 'n' + i, { fill: C.amberFill, fillStyle: 'solid' }));
        font('serifB', sz * 0.8); ctx.fillStyle = C.ink; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(String(i + 1), r.x + 34, y + sz * 0.58); ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
        const tx = fitRich(typeof it === 'object' ? it.text : it, sz, 32, r.w - 100, 2, 'serif', key);
        drawRich(tx, r.x + 90, y + (tx.lines.length === 1 ? 0 : -sz * 0.3), { lh: 1.05 });
      });
    });
  }
  function elPicto(el, r, t, key) {
    const p = prog(t, el.at, 0.6); const lab = el.label ? (IS_V ? 110 : 90) : 0;
    const size = Math.min(r.w, r.h - lab) * (el.scale || 0.85);
    drawPicto(el.name, r.x + (r.w - size) / 2, r.y + (r.h - lab - size) / 2, size, p, key);
    if (el.label) alpha(clamp((t - el.at - 0.3) / 0.4), () => { const lb = fitRich(el.label, IS_V ? 48 : 42, 28, r.w, 2, 'sansB', key); drawRich(lb, r.x + r.w / 2, r.y + r.h - lab + 10, { align: 'center', color: C.sub, lh: 1.15 }); });
  }
  function elImage(el, r, t, key) {
    const im = IMG[el.src]; if (!im) { issue('image', `Falta la imagen «${el.src}»`); return; }
    const p = prog(t, el.at, 0.5); if (p <= 0) return;
    const s = Math.min(r.w / im.width, r.h / im.height); const w = im.width * s, h = im.height * s;
    const cam = 1 + 0.04 * clamp((t - el.at) / 8);
    ctx.save(); ctx.globalCompositeOperation = 'multiply';
    wipe(p, r.x + (r.w - w) / 2, r.y + (r.h - h) / 2, w, h, () => { ctx.translate(r.x + r.w / 2, r.y + r.h / 2); ctx.scale(cam, cam); ctx.drawImage(im, -w / 2, -h / 2, w, h); });
    ctx.restore();
  }
  function elDots(el, r, t, key) {
    const p = prog(t, el.at, 0.8); const total = el.total || 100, cols = 10, rows = Math.ceil(total / cols);
    const lab = el.label ? 100 : 0; const cell = Math.min(r.w / cols, (r.h - lab) / rows); const ox = r.x + (r.w - cell * cols) / 2;
    for (let i = 0; i < total; i++) {
      const c = i % cols, rr = Math.floor(i / cols); const on = i < el.n;
      const pp = clamp(p * total - i * 0.6); if (pp <= 0) continue;
      alpha(pp, () => rc.circle(ox + c * cell + cell / 2, r.y + rr * cell + cell / 2, cell * 0.62, R(key + 'o' + i, { fill: on ? C.crimson : '#D8DCE0', fillStyle: 'solid', stroke: on ? C.crimson : C.grey, strokeWidth: 1.4 })));
    }
    if (el.label) alpha(p, () => { const lb = fitRich(el.label, 40, 26, r.w, 2, 'sansB', key); drawRich(lb, r.x + r.w / 2, r.y + rows * cell + 24, { align: 'center', color: C.sub }); });
  }
  const DRAW = { bars: elBars, counter: elCounter, stat: elStat, timeline: elTimeline, boxes: elBoxes, list: elList, picto: elPicto, image: elImage, dots: elDots };
  const DATA_TYPES = new Set(['bars', 'counter', 'stat', 'dots', 'timeline']);
  const WIDE_TYPES = new Set(['timeline', 'list']);

  // ---------- escenas ----------
  const SC = P.scenes || [];
  function headlineAt(s, t) {
    let txt = IS_V && s.headline_v ? s.headline_v : s.headline; (s.headline_states || []).forEach(st => { if (t >= st.at) txt = (IS_V && st.text_v) ? st.text_v : st.text; }); return txt;
  }
  function visRect(s) {
    const v = s.visual || {}; const wide = !IS_V && (v.wide === true || (v.wide !== false && (WIDE_TYPES.has(v.type) || (v.type === 'boxes' && v.mode === 'flow')) && !s.compact));
    if (IS_V) { const r = Object.assign({}, L.vis); if (s._headBottom) { const top = s._headBottom + (s.chip ? 150 : 80); const bottom = r.y + r.h; r.y = Math.min(Math.max(top, 470), 760); r.h = bottom - r.y; } return r; }
    if (wide) { const r = Object.assign({}, L.wide); if (s._headBottom) { const top = Math.max(r.y, s._headBottom + (s.chip ? 110 : 50)); r.h -= (top - r.y); r.y = top; } return r; }
    return L.vis;
  }
  function drawScene(s, t, i) {
    // titular
    const htxt = headlineAt(s, t);
    const hw = (!IS_V && !(visRect(s) === L.vis)) ? 1700 : L.headW;
    const hl = fitRich(htxt, L.headSize, L.headMin, hw, L.headLines, 'serif', `escena ${s.pid}`);
    let y = drawRich(hl, L.mx, L.headTop);
    s._headBottom = y;
    if (s.chip) { const cp = prog(t, s.chip_at ?? s.start, 0.3); alpha(cp, () => chip(s.chip, L.mx, y + 20, IS_V ? 40 : 34)); }
    // visual principal
    const v = s.visual; if (v) { const r = visRect(s); const fn = DRAW[v.type]; if (fn) fn(v, r, t, `${s.pid}:${i}`); else issue('visual', `Tipo de visual desconocido «${v.type}» en ${s.pid}`); }
    // nota de fuente
    if (s.note) { const nl = wrapPlain(s.note, 'sans', L.noteSize, L.noteW); if (nl.lines.length > 2) issue('overflow', `Nota de fuente de más de 2 líneas en ${s.pid}`); drawRich(nl, L.mx, L.noteY - (IS_V ? 0 : (nl.lines.length - 1) * L.noteSize * 1.2), { color: C.note, lh: 1.2 }); }
  }
  function chip(txt, x, y, size) {
    const tt = String(txt).replace(/\*/g, ''); font('sansB', size); const w = ctx.measureText(tt).width + size * 1.1, h = size * 1.6;
    rc.rectangle(x, y, w, h, R('chip' + tt, { fill: C.amber, fillStyle: 'solid', stroke: C.ink, strokeWidth: 2 }));
    ctx.fillStyle = C.ink; ctx.textBaseline = 'middle'; ctx.fillText(tt, x + size * 0.55, y + h / 2 + 1); ctx.textBaseline = 'alphabetic';
    if (x + w > L.safeRight + 4) issue('overflow', `Chip «${tt}» se sale del cuadro`);
    return h;
  }

  // ---------- portada ----------
  function drawCover(t) {
    const cv = P.cover || {};
    label(W / 2, IS_V ? 250 : 120, IS_V ? 40 : 32, true);
    const tl = fitRich(cv.title || '', IS_V ? 112 : 96, IS_V ? 84 : 72, IS_V ? 936 : 1500, IS_V ? 4 : 2, 'serif', 'portada');
    let y = drawRich(tl, W / 2, IS_V ? 360 : 220, { align: 'center' });
    if (cv.line) { const gl = wrapPlain(cv.line, 'serif', IS_V ? 34 : 30, IS_V ? 936 : 1500); y = drawRich(gl, W / 2, y + 24, { align: 'center', color: C.note }); }
    const art = cv.image && IMG[cv.image];
    const box = IS_V ? { x: 90, y: y + 90, w: 900, h: Math.min(640, 1460 - y - 90) } : { x: 560, y: Math.max(y + 40, 520), w: 800, h: 440 };
    if (art) { const s = Math.min(box.w / art.width, box.h / art.height); ctx.save(); ctx.globalCompositeOperation = 'multiply'; ctx.drawImage(art, box.x + (box.w - art.width * s) / 2, box.y + (box.h - art.height * s) / 2, art.width * s, art.height * s); ctx.restore(); }
    else if (cv.picto) { const sz = Math.min(box.w, box.h); drawPicto(cv.picto, box.x + (box.w - sz) / 2, box.y + (box.h - sz) / 2, sz, 1, 'cover'); }
  }

  // ---------- cierre «Síguenos en El Foco» ----------
  const ICONS = [['youtube', '#FF0000'], ['tiktok', '#111111'], ['instagram', '#E4405F'], ['facebook', '#0866FF']];
  function icon(name, col, x, y, size) { const d = (window.ICON_PATHS || {})[name]; if (!d) { issue('brand', `Falta el ícono ${name}`); return; } ctx.save(); ctx.translate(x, y); ctx.scale(size / 24, size / 24); ctx.fillStyle = col; ctx.fill(new Path2D(d)); ctx.restore(); }
  function drawClose(t, t0) {
    const cl = P.close || {}; const k = t - t0;
    const ln = fitRich(cl.line || '', IS_V ? 68 : 76, 44, IS_V ? 936 : 1600, 3, 'serif', 'cierre');
    let y = drawRich(ln, W / 2, IS_V ? 250 : 90, { align: 'center' });
    const src = [cl.sources, cl.disclaimer === false ? '' : 'Ejemplos simplificados. No es asesoría financiera.'].filter(Boolean).join(' ');
    if (src) { const sl = wrapPlain(src, 'sans', 22, IS_V ? 900 : 1500); if (sl.lines.length > (IS_V ? 5 : 3)) issue('overflow', 'Fuentes del cierre demasiado largas'); y = drawRich(sl, W / 2, y + 28, { align: 'center', color: C.note, lh: 1.25 }); }
    const pb = ease(clamp(k / 0.7));
    const logo = IMG.__logo;
    if (IS_V) {
      const d = 340, cx = W / 2, cy = Math.max(y + 60 + d / 2, 820);
      alpha(pb, () => { const s = 0.9 + 0.1 * pb; if (logo) { ctx.save(); ctx.beginPath(); ctx.arc(cx, cy, d / 2 * s, 0, 7); ctx.clip(); ctx.drawImage(logo, cx - d / 2 * s, cy - d / 2 * s, d * s, d * s); ctx.restore(); }
        ctx.save(); ctx.strokeStyle = C.amber; ctx.lineWidth = 10; ctx.beginPath(); ctx.arc(cx, cy, d / 2 + 6, -Math.PI / 2, -Math.PI / 2 + 2 * Math.PI * pb); ctx.stroke(); ctx.restore(); });
      let yy = cy + d / 2 + 40;
      alpha(pb, () => { font('serifB', 126); ctx.fillStyle = C.ink; ctx.textAlign = 'center'; ctx.textBaseline = 'top'; ctx.fillText('El Foco', cx, yy); });
      yy += 150; alpha(clamp((k - 0.2) / 0.4), () => { font('serifI', 62); ctx.fillStyle = C.crimson; ctx.textAlign = 'center'; ctx.textBaseline = 'top'; ctx.fillText('Síguenos en El Foco', cx, yy); });
      yy += 110; const isz = 104, gap = 50, tw = isz * 4 + gap * 3;
      ICONS.forEach(([n, col], i) => alpha(clamp((k - 0.3 - i * 0.12) / 0.25), () => icon(n, col, cx - tw / 2 + i * (isz + gap), yy, isz)));
      if (yy + isz > L.safeBottom) issue('safe', 'El bloque de marca baja de y = 1500');
      ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
    } else {
      const d = 240; const tW = textW('El Foco', 'serifB', 110); const rowW = d + 40 + tW; const x0 = W / 2 - rowW / 2; const cy = Math.max(y + 60 + d / 2, 560);
      alpha(pb, () => { const s = 0.9 + 0.1 * pb; const cx = x0 + d / 2; if (logo) { ctx.save(); ctx.beginPath(); ctx.arc(cx, cy, d / 2 * s, 0, 7); ctx.clip(); ctx.drawImage(logo, cx - d / 2 * s, cy - d / 2 * s, d * s, d * s); ctx.restore(); }
        ctx.save(); ctx.strokeStyle = C.amber; ctx.lineWidth = 9; ctx.beginPath(); ctx.arc(cx, cy, d / 2 + 5, -Math.PI / 2, -Math.PI / 2 + 2 * Math.PI * pb); ctx.stroke(); ctx.restore();
        font('serifB', 110); ctx.fillStyle = C.ink; ctx.textBaseline = 'middle'; ctx.fillText('El Foco', x0 + d + 40, cy + 4); ctx.textBaseline = 'alphabetic'; });
      let yy = cy + d / 2 + 30;
      alpha(clamp((k - 0.2) / 0.4), () => { font('serifI', 54); ctx.fillStyle = C.crimson; ctx.textAlign = 'center'; ctx.textBaseline = 'top'; ctx.fillText('Síguenos en El Foco', W / 2, yy); ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic'; });
      yy += 80; const isz = 100, gap = 60, tw = isz * 4 + gap * 3;
      ICONS.forEach(([n, col], i) => alpha(clamp((k - 0.3 - i * 0.12) / 0.25), () => icon(n, col, W / 2 - tw / 2 + i * (isz + gap), yy, isz)));
      if (yy + isz > H - 20) issue('safe', 'El bloque de marca se sale por abajo');
    }
  }

  // ---------- subtítulos por frase ----------
  const SUBS = P.subtitles || [];
  function drawSubs(t) {
    let cur = null; for (const s of SUBS) { if (t >= s.t && t < s.e) { cur = s; break; } } if (!cur) return;
    const size = L.subSize; const maxW = IS_V ? 936 : 1500;
    const words = cur.words; font('sansB', size); const sp = ctx.measureText(' ').width;
    const lines = [[]]; let x = 0;
    words.forEach(w => { const ww = ctx.measureText(w.w).width; if (x + ww > maxW - 60 && lines[lines.length - 1].length) { lines.push([]); x = 0; } lines[lines.length - 1].push({ ...w, ww }); x += ww + sp; });
    let activeW = null; lines.flat().forEach(w => { if (t >= w.t - 0.02) activeW = w; });
    const lh = size * 1.25; const boxH = lines.length * lh + 30; const y0 = L.subY;
    const widths = lines.map(l => l.reduce((a, b) => a + b.ww, 0) + sp * (l.length - 1)); const bw = Math.max(...widths) + 56;
    ctx.save(); ctx.fillStyle = 'rgba(255,255,255,0.92)'; ctx.strokeStyle = 'rgba(22,24,29,0.12)'; ctx.lineWidth = 2;
    const bx = W / 2 - bw / 2; ctx.beginPath(); ctx.roundRect(bx, y0, bw, boxH, 18); ctx.fill(); ctx.stroke();
    ctx.textBaseline = 'middle';
    lines.forEach((ln, i) => { let cx = W / 2 - widths[i] / 2; const yy = y0 + 15 + lh * i + lh / 2;
      ln.forEach(w => { ctx.fillStyle = (w === activeW) ? C.crimson : C.ink; ctx.fillText(w.w, cx, yy); cx += w.ww + sp; }); });
    ctx.restore();
    if (y0 + boxH > L.safeBottom + 1) issue('safe', `Subtítulo baja de la zona segura: «${words.map(w => w.w).join(' ')}»`);
  }

  // ---------- línea de tiempo de escenas y transiciones ----------
  // Regla: la escena que sale se desvanece en 0.15 s y la nueva entra DESPUÉS (0.15-0.40 s). Nunca hay dos titulares encimados.
  const FADE_OUT = 0.15, FADE_IN = 0.25;
  const coverEnd = P.cover_end;           // segundos (build.py)
  const closeStart = P.close_start;
  function sceneAlpha(i, t) {
    const s = SC[i]; const start = s.start, end = i + 1 < SC.length ? SC[i + 1].start : closeStart;
    if (t < start + FADE_OUT) return 0; if (t >= end + FADE_OUT) return 0;
    const a = clamp((t - start - FADE_OUT) / FADE_IN); const b = t >= end ? 1 - clamp((t - end) / FADE_OUT) : 1; return Math.min(a, b);
  }
  function frame(t) {
    ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalAlpha = 1; ctx.textAlign = 'left';
    paper();
    const hook = P.cover && P.cover.hook ? (typeof P.cover.hook === 'object' ? P.cover.hook : P.thumb) : null;
    if (hook && t < coverEnd) {      // v10: portada «golpe» de alto contraste, completa desde el cuadro 0, con un acercamiento leve
      const z = 1 + 0.035 * ease(clamp(t / Math.max(coverEnd, 0.5)));
      ctx.save(); ctx.translate(W / 2, H * 0.42); ctx.scale(z, z); ctx.translate(-W / 2, -H * 0.42); drawCard(hook, true); ctx.restore();
      return;                        // sin subtítulos encima: la tarjeta ya dice el gancho
    } else if (!hook && t < coverEnd + FADE_OUT) {   // portada clásica: al 100 % desde el cuadro 0
      const a = t < coverEnd ? 1 : 1 - clamp((t - coverEnd) / FADE_OUT);
      alpha(a, () => drawCover(t));
    } else if (t >= closeStart) {
      alpha(clamp((t - closeStart - FADE_OUT) / FADE_IN), () => { label(W / 2, IS_V ? 120 : 30, IS_V ? 32 : 28, true); drawClose(t, closeStart); });
    } else {
      label(L.label[0], L.label[1], IS_V ? 30 : 28, false);
      for (let i = 0; i < SC.length; i++) { const a = sceneAlpha(i, t); if (a > 0) alpha(a, () => drawScene(SC[i], t, i)); }
    }
    if (P.show_subtitles && !(P.cover && P.cover.hook && t >= closeStart)) drawSubs(t);   // v10: la tarjeta de cierre va sin subtítulos encima
  }

  // ---------- miniaturas ----------
  const TH = { ink: ['#16181D', '#F7FCFB', C.amber], crimson: ['#8A0A1E', '#FFFFFF', C.amberFill], amber: [C.amber, C.ink, '#8A0A1E'], teal: ['#1F6E6C', '#FFFFFF', C.amberFill], paper: [C.paper, C.ink, C.crimson] };
  function thumb() { ctx.setTransform(1, 0, 0, 1, 0, 0); drawCard(P.thumb || {}, false); }
  // v10: la misma tarjeta de alto contraste sirve de miniatura y de portada «golpe» (cuadro 0 a fin de la primera frase)
  function drawCard(T, isCover) {
    const [bg, fg, em] = TH[T.theme || 'ink'] || TH.ink;
    paper(bg);
    if (bg !== C.paper) { ctx.fillStyle = 'rgba(255,255,255,0.05)'; for (let y = 44; y < H; y += 44) ctx.fillRect(0, y, W, 2); }
    if (IS_V) {
      label(72, 150, 40, false);
      const tl = fitRich(T.text || '', 200, 120, 936, 3, 'serif', 'miniatura');
      let y = drawRich(tl, 72, 260, { color: fg, emColor: em, lh: 1.0 }) + 50;
      let rowH = 0;
      if (T.big) { const bsz = fitRich(T.big, 210, 110, T.picto ? 560 : 936, 1, 'serif', 'miniatura cifra'); ctx.save(); font('serifB', bsz.size); const bw = ctx.measureText(T.big.replace(/\*/g, '')).width; ctx.fillStyle = C.amber; ctx.fillRect(60, y, bw + 50, bsz.size * 1.12); ctx.restore(); drawRich(Object.assign(bsz, { kind: 'serifB' }), 85, y + 8, { color: C.ink }); rowH = bsz.size * 1.12; }
      if (T.picto) { const ps = Math.max(280, Math.min(420, 1330 - y)); drawPicto(T.picto, 1008 - ps, y + Math.max(0, rowH - ps) / 2, ps, 1, 'thumb', bg === C.paper ? null : fg); rowH = Math.max(rowH, ps); }
      y += rowH;
      if (T.sub) { const sl = wrapPlain(T.sub, 'sansB', 44, 936); y = drawRich(sl, 72, Math.min(y + 40, 1300), { color: fg === C.ink ? C.note : 'rgba(255,255,255,0.75)' }); }
      if (y > 1350) issue('overflow', 'La miniatura vertical baja de y = 1350');
      if (IMG.__logo && !isCover) { ctx.save(); ctx.beginPath(); ctx.arc(130, 1420, 58, 0, 7); ctx.clip(); ctx.drawImage(IMG.__logo, 72, 1362, 116, 116); ctx.restore(); font('serifB', 52); ctx.fillStyle = fg; ctx.textBaseline = 'middle'; ctx.fillText('El Foco', 205, 1422); ctx.textBaseline = 'alphabetic'; }
    } else {
      label(90, 60, 38, false);
      const tl = fitRich(T.text || '', 170, 110, 1080, 3, 'serif', 'miniatura');
      let y = drawRich(tl, 90, 150, { color: fg, emColor: em, lh: 1.0 });
      if (T.big) { y += 30; const bs = fitRich(T.big, 150, 90, 1000, 1, 'serif', 'miniatura cifra'); ctx.save(); font('serifB', bs.size); const bw = ctx.measureText(T.big.replace(/\*/g, '')).width; ctx.fillStyle = C.amber; ctx.fillRect(75, y, bw + 40, bs.size * 1.12); ctx.restore(); drawRich(Object.assign(bs, { kind: 'serifB' }), 95, y + 6, { color: C.ink }); y += bs.size * 1.12; }
      if (T.sub) { const sl = wrapPlain(T.sub, 'sansB', 36, 1000); drawRich(sl, 90, Math.min(y + 30, 960), { color: fg === C.ink ? C.note : 'rgba(255,255,255,0.75)' }); }
      if (T.picto) drawPicto(T.picto, 1220, 220, 620, 1, 'thumb', bg === C.paper ? null : fg);
      if (IMG.__logo && !isCover) { ctx.save(); ctx.beginPath(); ctx.arc(1780, 960, 60, 0, 7); ctx.clip(); ctx.drawImage(IMG.__logo, 1720, 900, 120, 120); ctx.restore(); }
    }
  }

  // ---------- verificación ----------
  function verify() {
    const out = { format: FMT, issues: [], gaps: [], scenes: SC.length };
    const thr = IS_V ? 4.5 : 5.5;   // v10: cambio visual cada 2-4 s
    SC.forEach(s => {
      if (!s.visual) out.issues.push({ k: 'empty', msg: `La escena ${s.pid} («${s.headline}») no tiene visual: cada escena necesita uno` });
      if (s.visual && DATA_TYPES.has(s.visual.type) && !s.note) out.issues.push({ k: 'note', msg: `La escena ${s.pid} tiene datos y no tiene nota de fuente` });
    });
    // cambios visuales
    const ev = [coverEnd, closeStart]; SC.forEach(s => { ev.push(s.start); (s.headline_states || []).forEach(h => ev.push(h.at)); const v = s.visual || {}; [v.at].concat((v.values || v.items || v.points || []).map(x => x && x.at)).forEach(a => a != null && ev.push(a)); (v.items || []).forEach(it => (it && it.lines || []).forEach(ln => ln && typeof ln === 'object' && ln.at != null && ev.push(ln.at))); if (s.chip_at != null) ev.push(s.chip_at); });
    const evs = [...new Set(ev.filter(x => x != null).map(x => +x.toFixed(2)))].sort((a, b) => a - b);
    for (let i = 1; i < evs.length; i++) { const g = evs[i] - evs[i - 1]; if (g > thr && evs[i - 1] >= coverEnd && evs[i] <= closeStart) out.gaps.push({ from: evs[i - 1], to: evs[i], gap: +g.toFixed(2) }); }
    // pintar el último cuadro de cada escena y el primero, para detectar desbordes
    SC.forEach((s, i) => { const end = i + 1 < SC.length ? SC[i + 1].start : closeStart; frame(Math.max(s.start + 0.5, end - 0.05)); });
    frame(0); frame(closeStart + 3);
    out.issues.push(...ISSUES);
    out.ok = out.issues.length === 0 && out.gaps.length === 0;
    return out;
  }

  window.seek = t => (FMT.startsWith('thumb') ? thumb() : frame(t));
  window.verify = verify;
  window.DUR = P.dur;
  window.ENGINE_READY = (window.FONTS_LOADED || document.fonts.ready).then(() => Promise.all(Object.values(IMG).map(im => im.decode ? im.decode().catch(() => 0) : 0))).then(() => {
    const ok = ['500 40px "Crimson Pro"', 'italic 500 40px "Crimson Pro"', '600 40px "Crimson Pro"', '600 40px "Nunito"', '800 40px "Nunito"'].every(f => document.fonts.check(f));
    if (!ok) issue('fonts', 'Las fuentes no cargaron');
    window.seek(0); return ok;
  });
  // controles para revisar a mano
  let playing = false, t0 = 0, tStart = 0; const T = { now: 0 };
  window.addEventListener('keydown', e => { if (e.key === ' ') { playing = !playing; t0 = performance.now(); tStart = T.now; loop(); } if (e.key === 'ArrowRight') { T.now = Math.min(P.dur, T.now + 5); window.seek(T.now); } if (e.key === 'ArrowLeft') { T.now = Math.max(0, T.now - 5); window.seek(T.now); } });
  function loop() { if (!playing) return; T.now = tStart + (performance.now() - t0) / 1000; window.seek(T.now); if (T.now < P.dur) requestAnimationFrame(loop); }
})();
