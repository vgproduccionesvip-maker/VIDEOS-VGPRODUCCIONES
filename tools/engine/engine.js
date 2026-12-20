/* El Foco · motor de escenas (estilo cuaderno). Determinista: window.seek(t) pinta el cuadro del segundo t.
   Lo carga build.py dentro de un HTML autocontenido junto con rough.js, fuentes, imágenes y window.PROJECT.
   No se edita en cada ejecución: cada día solo cambian scenes.json y los tiempos de la voz. */
(function () {
  'use strict';
  const P = window.PROJECT;
  const FMT = P.format;                       // 'h' | 'v' | 'thumb_h' | 'thumb_v' | 'carousel'
  const IS_C = FMT === 'carousel';            // v13: carrusel de foto 4:5 con diseño propio (no cuadros del video)
  const IS_V = FMT === 'v' || FMT === 'thumb_v' || IS_C;
  const W = IS_V ? 1080 : 1920, H = IS_C ? 1350 : (IS_V ? 1920 : 1080);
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
    let wi = 0;   // v11: opts.reveal(i) da la opacidad de la palabra i (titulares que entran palabra por palabra)
    Lr.lines.forEach((ln, i) => {
      let cx = align === 'center' ? x - Lr.widths[i] / 2 : x;
      const y = yTop + Lr.size * 0.86 + i * lh;
      for (const tk of ln) {
        font(tk.em ? (Lr.kind === 'serif' ? 'serifI' : 'sansB') : Lr.kind, Lr.size);
        ctx.fillStyle = tk.em ? emCol : col;
        if (opts.reveal && !/^\s+$/.test(tk.t)) { const a = opts.reveal(wi++); if (a > 0) { ctx.save(); ctx.globalAlpha *= a; ctx.fillText(tk.t, cx, y + (1 - a) * Lr.size * 0.25); ctx.restore(); } }
        else ctx.fillText(tk.t, cx, y);
        cx += tk.w;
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
  // ---------- v11: trazos que se dibujan solos y visuales animados ----------
  const backOut = x => { x = clamp(x); const c1 = 1.70158, c3 = c1 + 1; return 1 + c3 * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2); };
  const STROKE = { ink: C.ink, crimson: C.crimson, teal: C.teal, amber: C.amber, grey: C.grey };
  const TINT = { amber: '#F6D98A', crimson: '#F3D9DC', teal: '#D5ECEB', grey: '#E4E7EA', ref: '#E4E7EA', ink: '#E4E7EA' };
  // polilínea que se dibuja de inicio a fin; los tramos completos llevan semilla fija (no tiemblan entre cuadros)
  function polyOn(pts, p, key, opts) {
    if (p <= 0 || pts.length < 2) return pts[0];
    const o = Object.assign({ strokeWidth: 2.4 }, opts || {});
    const lens = []; let total = 0;
    for (let i = 1; i < pts.length; i++) { const d = Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]); lens.push(d); total += d; }
    let rem = total * clamp(p), last = pts[0];
    for (let i = 1; i < pts.length && rem > 0; i++) {
      const a = pts[i - 1], b = pts[i], d = lens[i - 1];
      if (rem >= d - 0.01) { rc.line(a[0], a[1], b[0], b[1], R(key + 's' + i, o)); last = b; rem -= d; }
      else { const f = rem / d; const e = [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f];
        ctx.save(); ctx.strokeStyle = o.stroke || C.ink; ctx.lineWidth = o.strokeWidth; ctx.lineCap = 'round'; if (o.strokeLineDash) ctx.setLineDash(o.strokeLineDash);
        ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(e[0], e[1]); ctx.stroke(); ctx.restore(); last = e; rem = 0; }
    }
    return last;
  }
  // rectángulo trazado a mano: primero el contorno (p 0-0.75), luego el relleno (0.75-1)
  function rectOn(x, y, w, h, p, key, opts) {
    if (p <= 0) return; const o = opts || {};
    if (p < 0.75) { polyOn([[x, y], [x + w, y], [x + w, y + h], [x, y + h], [x, y]], p / 0.75, key + 'r', { stroke: o.stroke || C.ink, strokeWidth: o.strokeWidth || 2.2 }); return; }
    const fa = clamp((p - 0.75) / 0.25);
    if (o.fill && fa < 1) { alpha(fa, () => rc.rectangle(x, y, w, h, R(key, Object.assign({}, o, { stroke: 'transparent' })))); rc.rectangle(x, y, w, h, R(key + 'b', { stroke: o.stroke || C.ink, strokeWidth: o.strokeWidth || 2.2 })); return; }
    rc.rectangle(x, y, w, h, R(key, o));
  }
  function txt(s, kind, size, x, y, col, align, base) {
    font(kind, size); ctx.fillStyle = col || C.ink; ctx.textAlign = align || 'left'; ctx.textBaseline = base || 'alphabetic'; ctx.fillText(s, x, y); ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
  }
  function fitSize(s, kind, size, maxW, min) { let sz = size; font(kind, sz); while (ctx.measureText(s).width > maxW && sz > (min || 20)) font(kind, sz -= 2); return sz; }
  // «sello»: el texto entra grande y se asienta con un rebote
  function stamp(s, kind, size, x, y, p, col, align) { if (p <= 0) return; const k = 1 + 0.35 * (1 - backOut(p)); alpha(clamp(p * 2), () => { ctx.save(); ctx.translate(x, y); ctx.scale(k, k); txt(s, kind, size, 0, 0, col, align || 'center', 'middle'); ctx.restore(); }); }
  function niceTicks(a, b, n) { const span = b - a; const step0 = span / Math.max(1, n); const mag = Math.pow(10, Math.floor(Math.log10(step0))); const st = [1, 2, 2.5, 5, 10].map(m => m * mag).find(s => s >= step0) || step0; const out = []; for (let v = Math.ceil(a / st) * st; v <= b + 1e-9; v += st) out.push(+v.toFixed(6)); return out; }
  function fmtV(v, el) { return (el.prefix || '') + fmtNum(v, el.decimals != null ? el.decimals : (Math.abs(v) < 10 && v % 1 ? 2 : 0), el.thousands) + (el.unit || ''); }

  // línea de datos que se dibuja sola, con ejes, referencias y etiqueta del último punto
  function elLine(el, r, t, key) {
    const pts = el.points || []; if (pts.length < 2) { issue('visual', `line necesita 2 puntos o más ${key}`); return; }
    const ys = pts.map(p => p.y).concat((el.refs || []).map(q => q.y));
    let lo = el.min != null ? el.min : Math.min(...ys), hi = el.max != null ? el.max : Math.max(...ys);
    if (el.min == null || el.max == null) { const pad = (hi - lo || Math.abs(hi) || 1) * 0.18; if (el.min == null) lo -= pad; if (el.max == null) hi += pad; }
    const sz = IS_V ? 34 : 28;
    const ticks = el.ticks || niceTicks(lo, hi, 4);
    font('sans', sz); const yLabW = Math.max(...ticks.map(v => ctx.measureText(fmtV(v, el)).width)) + 24;
    const endW = IS_V ? 190 : 210;
    const g = { x: r.x + yLabW, y: r.y + 60, w: r.w - yLabW - endW, h: r.h - 60 - 70 };
    const X = i => g.x + g.w * i / (pts.length - 1), Y = v => g.y + g.h * (1 - (v - lo) / (hi - lo));
    const a0 = el.at, pa = prog(t, a0, 0.45);
    // ejes y rejilla
    polyOn([[g.x, g.y], [g.x, g.y + g.h], [g.x + g.w, g.y + g.h]], pa, key + 'ax', { stroke: C.grey, strokeWidth: 2 });
    alpha(pa, () => ticks.forEach((v, i) => { const y = Y(v); if (y < g.y - 2 || y > g.y + g.h + 2) return; ctx.save(); ctx.strokeStyle = 'rgba(138,143,152,0.28)'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(g.x, y); ctx.lineTo(g.x + g.w, y); ctx.stroke(); ctx.restore(); txt(fmtV(v, el), 'sans', sz, g.x - 14, y, C.note, 'right', 'middle'); }));
    const every = el.label_every || Math.max(1, Math.ceil(pts.length / (IS_V ? 4 : 6)));
    alpha(pa, () => pts.forEach((p, i) => { if (p.x != null && ((i % every === 0 && pts.length - 1 - i >= every * 0.75) || i === pts.length - 1 || p.tick)) txt(String(p.x), 'sans', sz * 0.9, X(i), g.y + g.h + 40, C.note, 'center'); }));
    // referencias (corrección, meta, etc.)
    (el.refs || []).forEach((q, i) => {
      const p = prog(t, q.at != null ? q.at : a0 + 0.3, 0.6); if (p <= 0) return; const y = Y(q.y); const col = STROKE[q.style] || C.grey;
      polyOn([[g.x, y], [g.x + g.w, y]], p, key + 'ref' + i, { stroke: col, strokeWidth: 2.4, strokeLineDash: [14, 10] });
      if (q.label) alpha(clamp((p - 0.5) * 2), () => { const ls = fitSize(q.label, 'sansB', sz, endW - 16, 18); txt(q.label, 'sansB', ls, g.x + g.w + 14, y, col, 'left', 'middle'); });
    });
    // serie
    const ds = el.draw_at != null ? el.draw_at : a0 + 0.4; const dd = el.dur || 1.8;
    const ps = clamp((t - ds) / dd); if (ps <= 0) return;
    const col = STROKE[el.color || 'crimson'] || C.crimson;
    const xy = pts.map((p, i) => [X(i), Y(p.y)]);
    const last = polyOn(xy, ease(ps), key + 'ln', { stroke: col, strokeWidth: IS_V ? 5 : 4.5, roughness: 0.7 });
    const reached = (pts.length - 1) * ease(ps);
    pts.forEach((p, i) => { if (!p.label || i > reached + 0.001) return; const pp = clamp((reached - i) * 3 + (ps >= 1 ? 1 : 0)); alpha(pp, () => { rc.circle(xy[i][0], xy[i][1], 18, R(key + 'pt' + i, { fill: C.white, fillStyle: 'solid', stroke: col })); const ls = fitSize(p.label, 'sansB', sz, 260, 18); txt(p.label, 'sansB', ls, xy[i][0], p.below ? xy[i][1] + 56 : xy[i][1] - 26, C.ink, 'center'); }); });
    if (last) rc.circle(last[0], last[1], IS_V ? 26 : 22, R(key + 'end', { fill: C.amber, fillStyle: 'solid', stroke: C.ink, strokeWidth: 2 }));
    if (ps >= 1) { const lab = el.end_label != null ? el.end_label : fmtV(pts[pts.length - 1].y, el); const ep = clamp((t - ds - dd) / 0.35); const es = fitSize(lab, 'serifB', IS_V ? 64 : 58, endW - 14, 28); stamp(lab, 'serifB', es, xy[xy.length - 1][0] + 18 + es * 0.0, xy[xy.length - 1][1] - (IS_V ? 56 : 48), ep, col, 'left'); }
  }

  // casillas que aparecen una por una y reciben su cifra (días, meses, votos…)
  function elCells(el, r, t, key) {
    const its = el.items || []; const n = its.length; if (!n) return;
    const cols = Math.min(n, el.cols || (IS_V ? 4 : 7)); const rows = Math.ceil(n / cols);
    const gap = IS_V ? 22 : 24; const cw = (r.w - gap * (cols - 1)) / cols; const ch = Math.min(cw * (el.ratio || 0.78), (r.h - gap * (rows - 1)) / rows);
    const oy = r.y + (r.h - (ch * rows + gap * (rows - 1))) / 2 * (el.top ? 0 : 1);
    its.forEach((it, i) => {
      const c = i % cols, rr = Math.floor(i / cols); const x = r.x + c * (cw + gap), y = oy + rr * (ch + gap);
      const at = it.at != null ? it.at : el.at + i * (el.step || 0.25);
      const p = prog(t, at, 0.4); if (p <= 0) return;
      const neg = /^[−-]/.test(String(it.value || ''));
      const style = it.style || (neg ? 'crimson' : el.style || 'grey');
      const filled = it.value != null && t >= at + 0.35;
      rectOn(x, y, cw, ch, p, key + 'c' + i, filled ? { fill: TINT[style] || TINT.grey, fillStyle: 'hachure', hachureGap: 10, fillWeight: 1.2, stroke: C.ink } : { stroke: C.ink });
      if (it.label) alpha(clamp(p * 2), () => { const ls = fitSize(it.label, 'sansB', IS_V ? 30 : 26, cw - 16, 16); txt(it.label, 'sansB', ls, x + cw / 2, y + ls + 10, C.sub, 'center'); });
      if (it.value != null) { const vs = fitSize(String(it.value), 'serifB', Math.min(ch * 0.42, IS_V ? 66 : 60), cw - 16, 20); stamp(String(it.value), 'serifB', vs, x + cw / 2, y + ch * (it.label ? 0.62 : 0.52), prog(t, at + 0.35, 0.35), neg ? C.crimson : (STROKE[it.color] || C.ink)); }
    });
  }

  // balanza: dos platos con texto; el brazo se inclina con rebote en cada estado
  function elSeesaw(el, r, t, key) {
    const p0 = prog(t, el.at, 0.6); if (p0 <= 0) return;
    let ang = 0, prev = 0, tAt = null; (el.states || (el.tilt != null ? [{ at: el.tilt_at != null ? el.tilt_at : el.at + 0.8, tilt: el.tilt }] : [])).forEach(s => { if (t >= s.at) { prev = ang; ang = s.tilt; tAt = s.at; } });
    if (tAt != null) { const k = backOut(clamp((t - tAt) / 0.8)); ang = prev + (ang - prev) * k; }
    const bh = clamp(r.h * 0.28, 70, IS_V ? 150 : 130), lab = IS_V ? 44 : 38;
    const cx = r.x + r.w / 2, top = r.y + bh + lab + 24, base = Math.min(r.y + r.h - 8, top + Math.max(90, r.h * 0.4)); const L2 = r.w * 0.42;
    wipe(p0, r.x, r.y, r.w, r.h, () => {
      rc.path(`M${cx} ${top} L${cx - 70} ${base} L${cx + 70} ${base} Z`, R(key + 'f', { fill: '#E4E7EA', fillStyle: 'hachure' }));
      rc.line(r.x + 20, base, r.x + r.w - 20, base, R(key + 'g', { stroke: C.grey }));
      ctx.save(); ctx.translate(cx, top); ctx.rotate(ang * Math.PI / 180);
      rc.line(-L2, 0, L2, 0, R(key + 'beam', { strokeWidth: 4 }));
      [['left', -1], ['right', 1]].forEach(([side, sg]) => {
        const it = el[side] || {}; const bw = Math.min(r.w * 0.4, IS_V ? 400 : 360);
        ctx.save(); ctx.translate(sg * (L2 - bw / 2), 0); ctx.rotate(-ang * Math.PI / 180);   // el plato cuelga derecho
        rc.line(-bw / 2 + 20, 0, -bw / 2 + 20, -bh * 0.05, R(key + side + 'h1'));
        rc.rectangle(-bw / 2, -bh - 6, bw, bh, R(key + side, { fill: TINT[it.style || (sg < 0 ? 'amber' : 'grey')], fillStyle: 'solid' }));
        const ts = fitSize(it.value || '', 'serifB', Math.min(IS_V ? 64 : 56, bh * 0.55), bw - 24, 24); if (it.value) txt(it.value, 'serifB', ts, 0, -bh * 0.48, it.style === 'crimson' ? C.crimson : C.ink, 'center', 'middle');
        const ls = fitSize(it.label || '', 'sansB', IS_V ? 34 : 30, bw - 20, 16); if (it.label) txt(it.label, 'sansB', ls, 0, -bh - 30, C.sub, 'center');
        ctx.restore();
      });
      ctx.restore();
      rc.circle(cx, top, 20, R(key + 'pv', { fill: C.amber, fillStyle: 'solid' }));
    });
  }

  // frascos que se llenan de monedas que caen
  function elJars(el, r, t, key) {
    const its = el.items || []; const n = its.length; if (!n) return;
    const gap = IS_V ? 60 : 80; const jw = Math.min((r.w - gap * (n - 1)) / n, IS_V ? 300 : 280); const ox = r.x + (r.w - (jw * n + gap * (n - 1))) / 2;
    const labH = IS_V ? 100 : 80; const jh = Math.min(r.h - labH - 40, jw * 1.35); const jy = r.y + (r.h - labH - jh);
    const maxN = el.max || Math.max(...its.map(i => i.n || 0), 1); const coin = Math.min(jw * 0.62, 150); const ch = Math.min((jh - 30) / maxN, coin * 0.32);
    its.forEach((it, i) => {
      const x = ox + i * (jw + gap); const at = it.at != null ? it.at : el.at; const p = prog(t, at, 0.5); if (p <= 0) return;
      polyOn([[x, jy], [x, jy + jh - 18], [x + 18, jy + jh], [x + jw - 18, jy + jh], [x + jw, jy + jh - 18], [x + jw, jy]], p, key + 'j' + i, { strokeWidth: 2.6 });
      if (p >= 1) rc.line(x - 12, jy, x + jw + 12, jy, R(key + 'lip' + i, { strokeWidth: 3 }));
      const st = it.style || 'amber';
      for (let k = 0; k < (it.n || 0); k++) {
        const tk = at + 0.45 + k * (el.step || 0.14); const q = clamp((t - tk) / 0.32); if (q <= 0) break;
        const yEnd = jy + jh - 14 - ch * (k + 0.5); const y = r.y - 40 + (yEnd - r.y + 40) * q * q;
        const cxx = x + jw / 2 + (k % 2 ? 6 : -6);
        alpha(clamp(q * 3), () => rc.ellipse(cxx, y, coin, Math.max(14, ch * 1.6), R(key + 'k' + i + ':' + k + (q < 1 ? ':' + Math.round(y / 6) : ''), { fill: st === 'grey' ? '#D8DCE0' : st === 'crimson' ? '#E9B8BF' : C.amberFill, fillStyle: 'solid', strokeWidth: 1.8 })));
      }
      alpha(p, () => { const ls = fitSize(it.label || '', 'sansB', IS_V ? 40 : 34, jw + gap - 10, 18); txt(it.label || '', 'sansB', ls, x + jw / 2, jy + jh + 50, C.sub, 'center'); });
      if (it.value) { const vp = prog(t, at + 0.45 + (it.n || 0) * (el.step || 0.14), 0.35); const vs = fitSize(it.value, 'serifB', IS_V ? 64 : 56, jw + gap - 10, 24); stamp(it.value, 'serifB', vs, x + jw / 2, jy - 46, vp, st === 'crimson' ? C.crimson : C.ink); }
    });
  }

  // medidor de media luna con aguja que gira (rebote al final)
  function elGauge(el, r, t, key) {
    const p0 = prog(t, el.at, 0.6); if (p0 <= 0) return;
    const below = (el.display ? (IS_V ? 150 : 130) : 50) + (el.label ? (IS_V ? 56 : 48) : 0);
    const rad = Math.max(80, Math.min(r.w / 2 - 20, r.h - 20 - below)); const cx = r.x + r.w / 2, cy = r.y + 20 + rad;
    const arc = []; for (let k = 0; k <= 36; k++) { const a = Math.PI + Math.PI * k / 36; arc.push([cx + rad * Math.cos(a), cy + rad * Math.sin(a)]); }
    polyOn(arc, p0, key + 'arc', { strokeWidth: 4 });
    (el.zones || []).forEach((z, i) => alpha(p0, () => { ctx.save(); ctx.strokeStyle = STROKE[z.style] || C.amber; ctx.globalAlpha *= 0.55; ctx.lineWidth = 26; ctx.beginPath(); ctx.arc(cx, cy, rad - 22, Math.PI + Math.PI * z.from, Math.PI + Math.PI * z.to); ctx.stroke(); ctx.restore(); }));
    alpha(p0, () => { for (let k = 0; k <= 10; k++) { const a = Math.PI + Math.PI * k / 10; const r1 = rad - (k % 5 ? 14 : 30); ctx.save(); ctx.strokeStyle = C.ink; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(cx + r1 * Math.cos(a), cy + r1 * Math.sin(a)); ctx.lineTo(cx + rad * Math.cos(a), cy + rad * Math.sin(a)); ctx.stroke(); ctx.restore(); }
      if (el.min_label) txt(el.min_label, 'sansB', IS_V ? 32 : 28, cx - rad, cy + 44, C.note, 'center'); if (el.max_label) txt(el.max_label, 'sansB', IS_V ? 32 : 28, cx + rad, cy + 44, C.note, 'center'); });
    const ta = el.needle_at != null ? el.needle_at : el.at + 0.5; const k = backOut(clamp((t - ta) / 0.9));
    const v = (el.from || 0) + ((el.value || 0) - (el.from || 0)) * (t < ta ? 0 : k); const a = Math.PI + Math.PI * clamp(v, -0.05, 1.05);
    if (p0 >= 1) { rc.line(cx, cy, cx + (rad - 40) * Math.cos(a), cy + (rad - 40) * Math.sin(a), R(key + 'nd' + Math.round(a * 40), { stroke: C.crimson, strokeWidth: 6, roughness: 0.4 })); rc.circle(cx, cy, 30, R(key + 'hub', { fill: C.ink, fillStyle: 'solid' })); }
    if (el.display) stamp(el.display, 'serifB', IS_V ? 76 : 66, cx, cy + (IS_V ? 92 : 80), prog(t, ta + 0.6, 0.35), C.crimson);
    if (el.label) alpha(p0, () => { const ls = fitSize(el.label, 'sansB', IS_V ? 36 : 30, r.w, 18); txt(el.label, 'sansB', ls, cx, cy + (el.display ? (IS_V ? 176 : 150) : 84), C.sub, 'center'); });
  }

  // «de cada 100»: un bloque que se parte en pedazos proporcionales, uno por uno
  function elSplit(el, r, t, key) {
    const its = el.items || []; if (!its.length) return; const total = el.total || its.reduce((a, b) => a + b.value, 0);
    const box = { x: r.x, y: r.y, w: r.w, h: r.h };
    const tiles = []; let rest = { ...box }; let remain = total; let vert = box.w < box.h;
    its.forEach((it, i) => { const f = i === its.length - 1 ? 1 : it.value / remain; let tile;
      if (vert) { const h = rest.h * f; tile = { x: rest.x, y: rest.y, w: rest.w, h }; rest = { x: rest.x, y: rest.y + h, w: rest.w, h: rest.h - h }; }
      else { const w = rest.w * f; tile = { x: rest.x, y: rest.y, w, h: rest.h }; rest = { x: rest.x + w, y: rest.y, w: rest.w - w, h: rest.h }; }
      remain -= it.value; tiles.push(tile); if (el.alternate !== false) vert = !vert; });
    const p0 = prog(t, el.at, 0.5); rectOn(box.x, box.y, box.w, box.h, p0, key + 'all', { stroke: C.ink, strokeWidth: 2.6 });
    its.forEach((it, i) => {
      const tl = tiles[i]; const at = it.at != null ? it.at : el.at + 0.5 + i * 0.5; const p = prog(t, at, 0.45); if (p <= 0) return;
      const st = it.style || ['amber', 'teal', 'crimson', 'grey', 'ref'][i % 5];
      rectOn(tl.x + 4, tl.y + 4, tl.w - 8, tl.h - 8, p, key + 't' + i, { fill: st === 'ref' ? '#16181D' : (st === 'grey' ? '#C9CDD2' : (STROKE[st] || C.amber)), fillStyle: 'hachure', hachureGap: st === 'amber' ? 9 : 11, fillWeight: 1.1, stroke: C.ink, strokeWidth: 2 });
      const v = (el.prefix || '') + fmtNum(it.value, it.decimals || 0) + (el.unit || '');
      const vs = fitSize(v, 'serifB', Math.min(tl.h * 0.42, IS_V ? 92 : 84), tl.w - 20, 18);
      alpha(clamp((p - 0.5) * 2), () => { ctx.save(); ctx.fillStyle = 'rgba(255,255,255,0.85)'; font('serifB', vs); const w = ctx.measureText(v).width + 20; ctx.fillRect(tl.x + tl.w / 2 - w / 2, tl.y + tl.h / 2 - vs * 0.72, w, vs * (it.label && tl.h > vs * 2.4 ? 1.95 : 1.2)); ctx.restore(); });
      stamp(v, 'serifB', vs, tl.x + tl.w / 2, tl.y + tl.h / 2 - (it.label && tl.h > vs * 2.4 ? vs * 0.15 : 0), prog(t, at + 0.25, 0.35), C.ink);
      if (it.label && tl.h > vs * 2.4) alpha(clamp((p - 0.6) * 2.5), () => { const ls = fitSize(it.label, 'sansB', IS_V ? 30 : 26, tl.w - 24, 14); txt(it.label, 'sansB', ls, tl.x + tl.w / 2, tl.y + tl.h / 2 + vs * 0.72, C.sub, 'center'); });
    });
  }

  // lista para palomear: casillas vacías y la paloma se traza cuando la voz lo dice
  function elChecklist(el, r, t, key) {
    const its = el.items || []; const n = its.length; if (!n) return; const sz = IS_V ? 58 : 46; const step = Math.min(r.h / n, sz * 3.1); const bs = sz * 1.15;
    const oy = r.y + (r.h - step * n) / 2 + step * 0.1;
    its.forEach((it, i) => {
      const y = oy + i * step; const p = prog(t, el.at + i * 0.12, 0.4); if (p <= 0) return;
      rectOn(r.x, y, bs, bs, p, key + 'b' + i, { stroke: C.ink, strokeWidth: 2.6 });
      const at = it.at != null ? it.at : el.at + 0.6 + i;
      const pc = prog(t, at, 0.35); if (pc > 0) polyOn([[r.x + bs * 0.18, y + bs * 0.5], [r.x + bs * 0.42, y + bs * 0.8], [r.x + bs * 1.05, y - bs * 0.15]], pc, key + 'k' + i, { stroke: C.crimson, strokeWidth: 7, roughness: 0.6 });
      const tx = fitRich(typeof it === 'object' ? it.text : it, sz, 30, r.w - bs - 40, 2, 'serif', key);
      alpha(clamp(pc * 2 + (el.show_all ? 1 : 0)), () => drawRich(tx, r.x + bs + 36, y + bs / 2 - tx.lines.length * tx.size * 0.56, { lh: 1.05, color: C.ink }));
      if (it.sub) alpha(pc, () => { const sl = wrapPlain(it.sub, 'sansB', IS_V ? 34 : 28, r.w - bs - 40); drawRich(sl, r.x + bs + 36, y + bs / 2 + tx.lines.length * tx.size * 0.56 + 4, { color: C.sub, lh: 1.1 }); });
    });
  }

  // cifra que cambia: «antes» se tacha, flecha y «ahora» cuenta hasta su valor; chip con la diferencia
  function elDelta(el, r, t, key) {
    const p0 = prog(t, el.at, 0.45); if (p0 <= 0) return;
    const dec = el.decimals != null ? el.decimals : 2; const f = v => (el.prefix || '') + fmtNum(v, dec) + (el.suffix || '');
    const ta = el.to_at != null ? el.to_at : el.at + 1.2; const q = ease(clamp((t - ta) / 0.8));
    const cx = r.x + r.w / 2; const big = IS_V ? 170 : 150;
    const y1 = r.y + r.h * 0.16, y2 = r.y + r.h * 0.70;
    // antes
    const s1 = fitSize(f(el.from), 'serifB', t < ta ? big : big * 0.62, r.w, 40);
    const yA = t < ta ? r.y + r.h * 0.42 : y1 + (r.y + r.h * 0.42 - y1) * (1 - q);
    alpha(p0, () => txt(f(el.from), 'serifB', s1 + (big - s1) * (1 - q) * (t < ta ? 0 : 1), cx, yA, t < ta ? C.ink : C.grey, 'center', 'middle'));
    if (el.from_label) alpha(p0 * (1 - q * 0.3), () => txt(el.from_label, 'sansB', IS_V ? 36 : 30, cx, yA + (t < ta ? big * 0.62 : big * (0.62 - 0.12 * q)), C.note, 'center', 'middle'));
    if (t < ta) return;
    font('serifB', s1); const w1 = ctx.measureText(f(el.from)).width;
    polyOn([[cx - w1 / 2 - 10, y1 + 4], [cx + w1 / 2 + 10, y1 - 4]], clamp((t - ta - 0.6) / 0.3), key + 'strike', { stroke: C.crimson, strokeWidth: 5 });
    arrow(cx, y1 + big * 0.82, cx, y2 - big * 0.6, key + 'ar', clamp((t - ta - 0.2) / 0.4));
    const v = el.from + (el.to - el.from) * q; const col = el.good ? C.teal : C.crimson;
    alpha(clamp((t - ta) / 0.3), () => { const s2 = fitSize(f(el.to), 'serifB', big, r.w, 40); txt(f(v), 'serifB', s2, cx, y2, col, 'center', 'middle'); });
    if (el.to_label) alpha(q, () => txt(el.to_label, 'sansB', IS_V ? 36 : 30, cx, y2 + big * 0.62, C.note, 'center', 'middle'));
    const d = el.to - el.from; const dl = el.delta_label || ((d >= 0 ? '+' : '−') + (el.prefix || '') + fmtNum(Math.abs(d), dec) + (el.suffix || ''));
    const cp = prog(t, ta + 0.9, 0.35); if (cp > 0) { const k = backOut(cp); ctx.save(); ctx.translate(cx + r.w * 0.3, y2 - big * 0.6); ctx.rotate(-0.08); ctx.scale(k, k); const cs = IS_V ? 44 : 38; font('sansB', cs); const w = ctx.measureText(dl).width + cs; rc.rectangle(-w / 2, -cs * 0.8, w, cs * 1.6, R(key + 'chip', { fill: el.good ? '#D5ECEB' : C.amber, fillStyle: 'solid' })); txt(dl, 'sansB', cs, 0, 2, C.ink, 'center', 'middle'); ctx.restore(); }
  }

  const DRAW = { bars: elBars, counter: elCounter, stat: elStat, timeline: elTimeline, boxes: elBoxes, list: elList, picto: elPicto, image: elImage, dots: elDots,
    line: elLine, cells: elCells, seesaw: elSeesaw, jars: elJars, gauge: elGauge, split: elSplit, checklist: elChecklist, delta: elDelta };
  const DATA_TYPES = new Set(['bars', 'counter', 'stat', 'dots', 'timeline', 'line', 'cells', 'split', 'delta']);
  const WIDE_TYPES = new Set(['timeline', 'list']);

  // ---------- escenas ----------
  const SC = P.scenes || [];
  function headlineAt(s, t) {
    let txt = IS_V && s.headline_v ? s.headline_v : s.headline; (s.headline_states || []).forEach(st => { if (t >= st.at) txt = (IS_V && st.text_v) ? st.text_v : st.text; }); return txt;
  }
  function headlineSince(s, t) { let t0 = s.start; (s.headline_states || []).forEach(st => { if (t >= st.at) t0 = st.at; }); return t0; }
  const visList = s => (Array.isArray(s.visual) ? s.visual : (s.visual ? [s.visual] : []));
  function visRect(s) {
    const v = visList(s)[0] || {}; const wide = !IS_V && (v.wide === true || (v.wide !== false && (WIDE_TYPES.has(v.type) || (v.type === 'boxes' && v.mode === 'flow')) && !s.compact));
    if (IS_V) { const r = Object.assign({}, L.vis); if (s._headBottom) { const top = s._headBottom + (s.chip ? 150 : 80); const bottom = r.y + r.h; r.y = Math.min(Math.max(top, 470), 760); r.h = bottom - r.y; } return r; }
    if (wide) { const r = Object.assign({}, L.wide); if (s._headBottom) { const top = Math.max(r.y, s._headBottom + (s.chip ? 110 : 50)); r.h -= (top - r.y); r.y = top; } return r; }
    return L.vis;
  }
  function drawScene(s, t, i) {
    // titular
    const htxt = headlineAt(s, t);
    const hw = (!IS_V && !(visRect(s) === L.vis)) ? 1700 : L.headW;
    const hl = fitRich(htxt, L.headSize, L.headMin, hw, L.headLines, 'serif', `escena ${s.pid}`);
    const h0 = headlineSince(s, t) + (headlineSince(s, t) === s.start ? FADE_OUT : 0);
    let y = drawRich(hl, L.mx, L.headTop, P.animated === false ? {} : { reveal: k => ease(clamp((t - h0 - k * 0.07) / 0.22)) });
    s._headBottom = y;
    if (s.chip) { const cp = prog(t, s.chip_at ?? s.start, 0.3); alpha(cp, () => { const k = backOut(cp); ctx.save(); ctx.translate(L.mx, y + 20); ctx.scale(k, k); chip(s.chip, 0, 0, IS_V ? 40 : 34); ctx.restore(); }); }
    // visuales: uno o varios (capas que se suman a lo largo de la escena); cámara que se acerca poco a poco
    const vs = visList(s);
    if (vs.length) {
      const r0 = visRect(s); const end = i + 1 < SC.length ? SC[i + 1].start : closeStart;
      const z = P.animated === false ? 1 : 1 + 0.03 * ease(clamp((t - s.start) / Math.max(4, end - s.start)));
      ctx.save(); ctx.translate(r0.x + r0.w / 2, r0.y + r0.h / 2); ctx.scale(z, z); ctx.translate(-(r0.x + r0.w / 2), -(r0.y + r0.h / 2));
      let acc = 0; const n = vs.length;
      vs.forEach((v, j) => {
        const a = v.area || [acc, acc + 1 / n]; acc = a[1];
        const r = IS_V || n === 1 || v.area ? { x: r0.x, y: r0.y + r0.h * a[0], w: r0.w, h: r0.h * (a[1] - a[0]) - (n > 1 ? 16 : 0) } : r0;
        const fn = DRAW[v.type]; if (fn) fn(v, r, t, `${s.pid}:${i}:${j}`); else issue('visual', `Tipo de visual desconocido «${v.type}» en ${s.pid}`);
      });
      ctx.restore();
    }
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
  const TH = { ink: ['#16181D', '#F7FCFB', C.amber], crimson: ['#8A0A1E', '#FFFFFF', C.amberFill], amber: [C.amber, C.ink, '#8A0A1E'], teal: ['#1F6E6C', '#FFFFFF', C.amberFill], paper: [C.paper, C.ink, C.crimson],
    sepia: ['#3A2A1C', '#F3E9D8', C.amber] };
  // v12: distintivo por tipo de video (sello arriba a la derecha + tema por omisión + marco de archivo en las historias)
  const KINDS = {
    noticia: { badge: 'LA NOTICIA', bg: C.crimson, fg: '#FFFFFF', theme: 'ink' },
    explicador: { badge: 'EXPLICADO', bg: '#2B8C8A', fg: '#FFFFFF', theme: 'teal' },
    empresa: { badge: 'HISTORIA DE EMPRESA', bg: C.amber, fg: C.ink, theme: 'paper', frame: true },
    historia: { badge: 'HISTORIA DEL DINERO', bg: '#F3E9D8', fg: '#3A2A1C', theme: 'sepia', frame: true },
  };
  function badge(K, text, xr, y, size) {
    font('sansB', size); const tw = ctx.measureText(text).width; const w = tw + size * 1.2, h = size * 1.7;
    ctx.save(); ctx.translate(xr - w / 2, y + h / 2); ctx.rotate(-3 * Math.PI / 180);
    ctx.fillStyle = K.bg; ctx.fillRect(-w / 2, -h / 2, w, h);
    ctx.strokeStyle = K.fg; ctx.lineWidth = Math.max(2, size * 0.07); ctx.strokeRect(-w / 2 + size * 0.18, -h / 2 + size * 0.18, w - size * 0.36, h - size * 0.36);
    ctx.fillStyle = K.fg; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(text, 0, 2); ctx.restore();
    return w;
  }
  function archiveFrame(color) {
    ctx.save(); ctx.strokeStyle = color; ctx.globalAlpha = 0.55; ctx.lineWidth = 6; const m = IS_V ? 28 : 24; ctx.strokeRect(m, m, W - 2 * m, H - 2 * m);
    ctx.lineWidth = 2; ctx.strokeRect(m + 14, m + 14, W - 2 * m - 28, H - 2 * m - 28); ctx.restore();
  }
  function thumb() { ctx.setTransform(1, 0, 0, 1, 0, 0); drawCard(P.thumb || {}, false); }
  // v10: la misma tarjeta de alto contraste sirve de miniatura y de portada «golpe» (cuadro 0 a fin de la primera frase)
  function drawCard(T, isCover) {
    const K = KINDS[T.kind] || null;
    const [bg, fg, em] = TH[T.theme || (K && K.theme) || 'ink'] || TH.ink;
    paper(bg);
    if (bg !== C.paper) { ctx.fillStyle = 'rgba(255,255,255,0.05)'; for (let y = 44; y < H; y += 44) ctx.fillRect(0, y, W, 2); }
    if (K && K.frame) archiveFrame(fg);
    if (K || T.badge) { const KK = K || KINDS.noticia; const bw = badge(KK, String(T.badge || KK.badge).toUpperCase(), IS_V ? 1008 : 1830, IS_V ? 146 : 56, IS_V ? 44 : 40); if (IS_V && bw > 700) issue('overflow', 'El distintivo de la miniatura es muy largo'); }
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

  // ---------- carrusel de foto 4:5 (v13) ----------
  // Una lámina por índice: window.seek(i). Diseño propio a todo el lienzo 1080 × 1350 (papel, serif, ámbar), sin barras ni
  // zona de subtítulos. Tipos: cover, context, step, you, checklist, end (los arma build.py carousel desde scenes.carousel).
  const CK = { mx: 80, w: 920, top: 150, bottom: 1290 };
  const SL = P.slides || [];
  function kindOf() { return KINDS[P.kind] || KINDS.noticia; }
  function slideTop(i, n, dark) {
    label(CK.mx, 50, 30, false);
    const K = kindOf(); badge(K, String(P.badge || K.badge).toUpperCase(), W - CK.mx, 48, 26);
    font('sansB', 26); ctx.fillStyle = dark ? 'rgba(255,255,255,0.72)' : C.note; ctx.textAlign = 'right'; ctx.textBaseline = 'alphabetic';
    ctx.fillText(`${i + 1}/${n}`, W - CK.mx, H - 46); ctx.textAlign = 'left';
  }
  // fuente en letra chica al pie (nunca como titular); devuelve dónde empieza para que el contenido no la pise
  function slideNote(S, dark) {
    if (!S.note) return CK.bottom - 20;
    const nl = wrapPlain(S.note, 'sans', 24, CK.w - 110);
    if (nl.lines.length > 3) issue('overflow', `Nota de fuente de más de 3 líneas en la lámina «${S.title || S.question || ''}»`);
    const top = H - 46 - 24 * 0.86 - (nl.lines.length - 1) * 24 * 1.22;
    drawRich(nl, CK.mx, top, { color: dark ? 'rgba(255,255,255,0.72)' : C.note, lh: 1.22 });
    return top - 30;
  }
  function kicker(txt, y, col) {
    if (!txt) return y;
    font('sansB', 30); ctx.fillStyle = col || C.crimson; ctx.textBaseline = 'top';
    const t = String(txt).replace(/\*/g, '').toUpperCase(); ctx.fillText(t, CK.mx, y); ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = C.amber; ctx.fillRect(CK.mx, y + 40, 64, 6);
    return y + 70;
  }
  function fitPlain(s, kind, size, min, maxW, maxLines, ctxName) {
    let Lr; for (let sz = size; sz >= min; sz -= 2) { Lr = wrapPlain(s, kind, sz, maxW); if (Lr.lines.length <= maxLines) return Lr; }
    issue('overflow', `Texto no cabe ni a ${min}px: «${s}» ${ctxName || ''}`); return Lr;
  }
  function slideArt(S, r, key, dark) {
    if (r.h < 160) return false;
    const vs = Array.isArray(S.visual) ? S.visual : (S.visual ? [S.visual] : []);
    if (vs.length) {
      if (r.h < 300) issue('overflow', `Poco espacio para la gráfica de la lámina «${S.title || ''}» (${Math.round(r.h)} px): acorta el titular o el texto`);
      const n = vs.length;
      vs.forEach((v, j) => { const rr = { x: r.x, y: r.y + (r.h / n) * j, w: r.w, h: r.h / n - (n > 1 ? 16 : 0) }; const fn = DRAW[v.type]; if (fn) fn(v, rr, 1e4, key + ':' + j); else issue('visual', `Tipo de visual desconocido «${v.type}» en el carrusel`); });
      return true;
    }
    const im = S.image && IMG[S.image];
    if (im) {
      const s = Math.min(r.w / im.width, r.h / im.height); const w = im.width * s, h = im.height * s;
      ctx.save(); if (!dark) ctx.globalCompositeOperation = 'multiply';
      ctx.drawImage(im, r.x + (r.w - w) / 2, r.y + (r.h - h) / 2, w, h); ctx.restore(); return true;
    }
    if (S.image) issue('image', `Falta la imagen «${S.image}»`);
    if (S.picto) { const sz = Math.min(r.w, r.h, S.picto_max || 420); drawPicto(S.picto, r.x + (r.w - sz) / 2, r.y + (r.h - sz) / 2, sz, 1, key + 'p', dark ? '#FFFFFF' : null); return true; }
    return false;
  }
  function chipW(txt, size) { return textW(String(txt).replace(/\*/g, ''), 'sansB', size) + size * 1.1; }

  function cCover(S, i, n) {
    const K = kindOf(); const [bg, fg, em] = TH[S.theme || K.theme || 'ink'] || TH.ink; const dark = fg !== C.ink;
    paper(bg); if (bg !== C.paper) { ctx.fillStyle = 'rgba(255,255,255,0.05)'; for (let y = 44; y < H; y += 44) ctx.fillRect(0, y, W, 2); }
    if (K.frame) archiveFrame(fg);
    slideTop(i, n, dark);
    let y = 176;
    if (S.who) { const wl = fitPlain(String(S.who).toUpperCase(), 'sansB', 34, 26, CK.w, 2, 'portada (quién)'); y = drawRich(wl, CK.mx, y, { color: dark ? em : C.crimson, lh: 1.2 }) + 22; }
    const tl = fitRich(S.title || '', 116, 70, CK.w, 4, 'serif', 'portada');
    y = drawRich(tl, CK.mx, y, { color: fg, emColor: em, lh: 1.02 }) + 26;
    if (S.promise) { const pl = fitPlain(S.promise, 'serifI', 50, 36, CK.w, 3, 'portada (promesa)'); y = drawRich(pl, CK.mx, y, { color: dark ? 'rgba(255,255,255,0.85)' : C.sub, lh: 1.12 }); }
    // fila de apoyo: la cifra (de apoyo, no sola) y el dibujo; abajo, «Desliza»
    const rowTop = y + 46, rowBottom = H - 150; const hasArt = !!(S.image || S.picto);
    let bx = 0;
    if (S.big) {
      const bsz = fitRich(S.big, 120, 64, hasArt ? 540 : CK.w, 1, 'serif', 'portada cifra'); const bh = bsz.size * 1.12;
      font('serifB', bsz.size); const bw = ctx.measureText(String(S.big).replace(/\*/g, '')).width;
      ctx.fillStyle = C.amber; ctx.fillRect(CK.mx - 12, rowTop, bw + 44, bh); drawRich(Object.assign(bsz, { kind: 'serifB' }), CK.mx + 10, rowTop + 6, { color: C.ink, emColor: C.crimson });
      let yb = rowTop + bh + 14;
      if (S.big_label) { const bl = fitPlain(S.big_label, 'sansB', 32, 24, hasArt ? 520 : CK.w, 2, 'portada (etiqueta de la cifra)'); yb = drawRich(bl, CK.mx, yb, { color: dark ? 'rgba(255,255,255,0.8)' : C.note, lh: 1.15 }); }
      if (yb > rowBottom) issue('overflow', 'La cifra de la portada baja demasiado: acorta el titular o la promesa');
      bx = bw;
    }
    if (hasArt) {
      const ah = rowBottom - rowTop; const aw = S.big ? Math.min(400, CK.w - bx - 80) : CK.w;
      if (ah < 200) { if (!S.big) issue('overflow', 'No queda espacio para el dibujo de la portada'); }
      else slideArt({ image: S.image, picto: S.picto, picto_max: S.big ? 380 : 460 }, { x: W - CK.mx - aw, y: rowTop, w: aw, h: ah }, 'cover', dark);
    }
    if (y > rowBottom) issue('overflow', 'El texto de la portada no cabe: acorta el titular o la promesa');
    const cs = 36; const ch = cs * 1.6; chip(S.swipe || 'Desliza →', CK.mx, H - 46 - ch + 12, cs);
  }
  function cContext(S, i, n) {
    paper(); slideTop(i, n, false); const foot = slideNote(S, false);
    let y = kicker(S.kicker || 'Contexto', CK.top + 10);
    const tl = fitRich(S.title || '', 100, 64, CK.w, 2, 'serif', 'contexto');
    y = drawRich(tl, CK.mx, y, { lh: 1.02 }) + 28;
    if (S.text) { const xl = fitRich(S.text, 52, 38, CK.w, 6, 'serif', 'contexto (texto)'); y = drawRich(xl, CK.mx, y, { lh: 1.2, color: C.ink }) + 10; }
    if (S.facts && S.facts.length) {
      y += 24; let x = CK.mx; const cs = 34, ch = cs * 1.6;
      S.facts.forEach(f => { const w = chipW(f, cs); if (x + w > CK.mx + CK.w) { x = CK.mx; y += ch + 16; } chip(f, x, y, cs); x += w + 18; });
      y += ch;
    }
    slideArt(S, { x: CK.mx, y: y + 40, w: CK.w, h: foot - y - 40 }, 'ctx' + i, false);
    if (y > foot) issue('overflow', 'La lámina de contexto no cabe: acorta el texto');
  }
  function cStep(S, i, n) {
    paper(); slideTop(i, n, false); const foot = slideNote(S, false);
    let y = kicker(S.kicker, CK.top + 10);
    const tl = fitRich(S.title || '', 84, 56, CK.w, 3, 'serif', `lámina ${i + 1}`);
    y = drawRich(tl, CK.mx, y, { lh: 1.04 }) + 22;
    if (S.text) { const xl = fitPlain(S.text, 'serif', 42, 32, CK.w, 3, `lámina ${i + 1} (texto)`); y = drawRich(xl, CK.mx, y, { lh: 1.18, color: C.sub }); }
    if (S.items && S.items.length) y = cItems(S.items, y + 30, foot);
    slideArt(S, { x: CK.mx, y: y + 36, w: CK.w, h: foot - y - 36 }, 'st' + i, false);
    if (y > foot) issue('overflow', `La lámina ${i + 1} no cabe: acorta el titular o el texto`);
  }
  // lista numerada a mano: «qué significa para ti»
  function cItems(items, y, foot) {
    const sz = items.length > 3 ? 42 : 48;
    const L2 = items.map(it => fitRich(typeof it === 'object' ? it.text : it, sz, 32, CK.w - 100, 3, 'serif', 'lista'));
    const hs = L2.map(l => Math.max(l.lines.length * l.size * 1.14, 64));
    const free = foot - y - hs.reduce((a, b) => a + b, 0);
    const gap = Math.max(24, Math.min(70, free / Math.max(1, items.length)));
    items.forEach((it, k) => {
      const t = typeof it === 'object' ? it.text : it;
      rc.circle(CK.mx + 30, y + 32, 60, R('it' + k + t, { fill: C.amberFill, fillStyle: 'solid', strokeWidth: 2 }));
      font('sansB', 32); ctx.fillStyle = C.ink; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(String(k + 1), CK.mx + 30, y + 34); ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
      drawRich(L2[k], CK.mx + 92, y + 2, { lh: 1.14 }); y += hs[k] + gap;
    });
    if (y - gap > foot) issue('overflow', 'La lista no cabe en la lámina: menos puntos o más cortos');
    return y - gap;
  }
  function cYou(S, i, n) { cStep(Object.assign({ kicker: 'Qué significa para ti' }, S), i, n); }
  function cChecklist(S, i, n) {
    paper(); slideTop(i, n, false); const foot = slideNote(S, false);
    let y = kicker(S.kicker || 'Revisa lo tuyo', CK.top + 10);
    const tl = fitRich(S.title || '', 80, 56, CK.w, 3, 'serif', 'lista para revisar');
    y = drawRich(tl, CK.mx, y, { lh: 1.04 }) + 30;
    const its = (S.items || []).map(it => (typeof it === 'object' ? Object.assign({}, it, { at: 0 }) : { text: it, at: 0 }));
    elChecklist({ items: its, at: 0, show_all: true }, { x: CK.mx, y, w: CK.w, h: foot - y }, 1e4, 'chk' + i);
  }
  function cEnd(S, i, n) {
    paper(); slideTop(i, n, false);
    const cx = W / 2;
    const ql = fitRich(S.question || '', 92, 58, CK.w, 3, 'serif', 'pregunta final');
    const ll = S.line ? fitRich(S.line, 48, 34, CK.w, 2, 'serif', 'frase final') : null;
    const save = S.save || 'Guárdalo para tenerlo a la mano'; const ss = fitSize(save, 'sansB', 42, CK.w - 170, 28);
    const d = 240, isz = 84, bh = 112;
    const hQ = ql.lines.length * ql.size * 1.04, hL = ll ? 20 + ll.lines.length * ll.size * 1.12 : 0;
    const total = hQ + hL + 56 + bh + 70 + d + 28 + 90 + isz + 36 + (S.youtube === false ? 0 : 40);
    const top = CK.top + 10, room = H - 90 - top;
    if (total > room) issue('overflow', 'La lámina final no cabe: acorta la pregunta o la frase');
    let y = top + Math.max(0, (room - total) / 2);
    y = drawRich(ql, cx, y, { align: 'center', lh: 1.04 });
    if (ll) y = drawRich(ll, cx, y + 20, { align: 'center', color: C.sub, lh: 1.12 });
    // «Guárdalo»: caja ámbar con un marcador dibujado
    y += 56; const bw = textW(save, 'sansB', ss) + 160, bx = cx - bw / 2;
    rc.rectangle(bx, y, bw, bh, R('save' + save, { fill: C.amber, fillStyle: 'solid', strokeWidth: 2.4 }));
    ctx.save(); ctx.translate(bx + 50, y + 26); ctx.fillStyle = C.ink; ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(42, 0); ctx.lineTo(42, 60); ctx.lineTo(21, 46); ctx.lineTo(0, 60); ctx.closePath(); ctx.fill(); ctx.restore();
    txt(save, 'sansB', ss, bx + 120, y + bh / 2 + 2, C.ink, 'left', 'middle');
    y += bh + 70;
    const logo = IMG.__logo; const cy = y + d / 2;
    if (logo) { ctx.save(); ctx.beginPath(); ctx.arc(cx, cy, d / 2, 0, 7); ctx.clip(); ctx.drawImage(logo, cx - d / 2, cy - d / 2, d, d); ctx.restore(); }
    ctx.save(); ctx.strokeStyle = C.amber; ctx.lineWidth = 10; ctx.beginPath(); ctx.arc(cx, cy, d / 2 + 6, 0, 7); ctx.stroke(); ctx.restore();
    y += d + 28;
    font('serifI', 64); ctx.fillStyle = C.crimson; ctx.textAlign = 'center'; ctx.textBaseline = 'top'; ctx.fillText('Síguenos en El Foco', cx, y); y += 90;
    const gap = 50, tw = isz * 4 + gap * 3; ICONS.forEach(([nm, col], k) => icon(nm, col, cx - tw / 2 + k * (isz + gap), y, isz)); y += isz + 36;
    if (S.youtube !== false) { font('sansB', 32); ctx.fillStyle = C.note; ctx.textAlign = 'center'; ctx.textBaseline = 'top'; ctx.fillText(S.youtube || 'Versión completa en YouTube: El Foco', cx, y); }
    ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
  }
  const SLIDE = { cover: cCover, context: cContext, step: cStep, you: cYou, checklist: cChecklist, end: cEnd };
  function slide(i) {
    ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalAlpha = 1; ctx.textAlign = 'left';
    const k = Math.max(0, Math.min(SL.length - 1, Math.round(i))); const S = SL[k] || {};
    const fn = SLIDE[S.type]; if (!fn) { paper(); issue('slide', `Tipo de lámina desconocido «${S.type}»`); return; }
    fn(S, k, SL.length);
  }

  // ---------- verificación ----------
  function verify() {
    if (IS_C) { SL.forEach((_, i) => slide(i)); const out = { format: FMT, slides: SL.length, issues: ISSUES.slice(), gaps: [] }; out.ok = out.issues.length === 0; return out; }
    const out = { format: FMT, issues: [], gaps: [], scenes: SC.length };
    const thr = IS_V ? 4.5 : 5.5;   // v10: cambio visual cada 2-4 s
    SC.forEach(s => {
      if (!visList(s).length) out.issues.push({ k: 'empty', msg: `La escena ${s.pid} («${s.headline}») no tiene visual: cada escena necesita uno` });
      if (visList(s).some(v => DATA_TYPES.has(v.type)) && !s.note) out.issues.push({ k: 'note', msg: `La escena ${s.pid} tiene datos y no tiene nota de fuente` });
    });
    // cambios visuales
    const ev = [coverEnd, closeStart]; SC.forEach(s => { ev.push(s.start); (s.headline_states || []).forEach(h => ev.push(h.at)); visList(s).forEach(v => { if (v.type === 'line') ev.push((v.draw_at != null ? v.draw_at : v.at + 0.4) + (v.dur || 1.8)); if (v.type === 'delta') ev.push((v.to_at != null ? v.to_at : v.at + 1.2) + 0.9); if (v.type === 'jars') (v.items || []).forEach(it => ev.push((it.at != null ? it.at : v.at) + 0.45 + (it.n || 0) * (v.step || 0.14)));
      [v.at, v.to_at, v.needle_at, v.draw_at].concat((v.values || v.items || v.points || v.refs || []).map(x => x && x.at), (v.states || []).map(x => x.at)).forEach(a => a != null && ev.push(a)); (v.items || []).forEach(it => (it && it.lines || []).forEach(ln => ln && typeof ln === 'object' && ln.at != null && ev.push(ln.at))); }); if (s.chip_at != null) ev.push(s.chip_at); });
    const evs = [...new Set(ev.filter(x => x != null).map(x => +x.toFixed(2)))].sort((a, b) => a - b);
    for (let i = 1; i < evs.length; i++) { const g = evs[i] - evs[i - 1]; if (g > thr && evs[i - 1] >= coverEnd && evs[i] <= closeStart) out.gaps.push({ from: evs[i - 1], to: evs[i], gap: +g.toFixed(2) }); }
    // pintar el último cuadro de cada escena y el primero, para detectar desbordes
    SC.forEach((s, i) => { const end = i + 1 < SC.length ? SC[i + 1].start : closeStart; frame(Math.max(s.start + 0.5, end - 0.05)); });
    frame(0); frame(closeStart + 3);
    out.issues.push(...ISSUES);
    out.ok = out.issues.length === 0 && out.gaps.length === 0;
    return out;
  }

  window.seek = t => (IS_C ? slide(t) : FMT.startsWith('thumb') ? thumb() : frame(t));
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
