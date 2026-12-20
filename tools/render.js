#!/usr/bin/env node
/* El Foco · render cuadro a cuadro con Chromium sin cabeza.
   node tools/render.js verify --html v.html --out dir      → verify() del motor + cuadro 0 + hoja de contacto (JSON en stdout)
   node tools/render.js frames --html v.html --times 0,3.5 --out dir
   node tools/render.js video  --html v.html --out out/v_noaudio.mp4 [--jobs 2] [--block 60] [--from 0 --to D]
   node tools/render.js thumb  --html thumb.html --out miniatura.jpg
   node tools/render.js carousel --html carrusel.html --out dir   → s_01.png… (una por lámina) + verify() en JSON (v13)
   Requiere ffmpeg en el PATH. Busca Playwright local, global o playwright-core, y Chromium o Google Chrome. */
'use strict';
const fs = require('fs'), path = require('path'), cp = require('child_process');

function loadPW() {
  const tries = ['playwright', 'playwright-core'];
  try { const g = cp.execSync('npm root -g', { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim(); tries.push(path.join(g, 'playwright'), path.join(g, 'playwright-core')); } catch (e) { }
  for (const m of tries) { try { return require(m); } catch (e) { } }
  console.error('No encuentro Playwright. Instala con: npm i -g playwright-core  (o npm i playwright-core en tools/)'); process.exit(3);
}
async function launch() {
  const { chromium } = loadPW();
  const args = ['--no-sandbox', '--disable-gpu', '--font-render-hinting=none', '--allow-file-access-from-files'];
  try { return await chromium.launch({ args }); } catch (e) { }
  for (const p of ['/opt/pw-browsers/chromium', '/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser']) {
    let exe = p;
    if (fs.existsSync(p) && fs.statSync(p).isDirectory()) { exe = null; try { exe = cp.execSync(`find ${p} -maxdepth 4 -type f \\( -name chrome -o -name chromium \\) | head -1`).toString().trim(); } catch (e) { } }
    if (exe && fs.existsSync(exe)) { try { return await chromium.launch({ executablePath: exe, args }); } catch (e) { } }
  }
  console.error('No pude lanzar Chromium ni Google Chrome'); process.exit(3);
}
function argv() { const a = { _: [] }; const v = process.argv.slice(2); for (let i = 0; i < v.length; i++) { if (v[i].startsWith('--')) a[v[i].slice(2)] = v[i + 1] && !v[i + 1].startsWith('--') ? v[++i] : true; else a._.push(v[i]); } return a; }

async function openPage(browser, html) {
  const page = await browser.newPage({ viewport: { width: 400, height: 400 } });
  const errs = []; page.on('pageerror', e => errs.push(String(e))); page.on('console', m => { if (m.type() === 'error') errs.push(m.text()); });
  await page.goto('file://' + path.resolve(html));
  const ok = await page.evaluate(() => window.ENGINE_READY);
  if (errs.length) { console.error('Errores en la página:\n' + errs.join('\n')); process.exit(4); }
  if (!ok) console.error('AVISO: document.fonts.check falló');
  return page;
}
async function grab(page, t, type = 'image/jpeg', q = 0.95) {
  const d = await page.evaluate(([t, type, q]) => { window.seek(t); return document.getElementById('c').toDataURL(type, q); }, [t, type, q]);
  return Buffer.from(d.split(',')[1], 'base64');
}

async function renderRange(html, out, from, to, fps) {
  const browser = await launch(); const page = await openPage(browser, html);
  const tmp = out + '.part.mp4';
  const ff = cp.spawn('ffmpeg', ['-v', 'error', '-y', '-f', 'image2pipe', '-c:v', 'mjpeg', '-framerate', String(fps), '-i', '-',
    '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '17', '-pix_fmt', 'yuv420p', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-r', String(fps), tmp], { stdio: ['pipe', 'inherit', 'inherit'] });
  const f0 = Math.round(from * fps), f1 = Math.round(to * fps);
  for (let f = f0; f < f1; f++) { const buf = await grab(page, f / fps); if (!ff.stdin.write(buf)) await new Promise(r => ff.stdin.once('drain', r)); }
  ff.stdin.end(); await new Promise((r, j) => ff.on('close', c => c === 0 ? r() : j(new Error('ffmpeg ' + c))));
  fs.renameSync(tmp, out); await browser.close();
}

(async () => {
  const a = argv(); const cmd = a._[0]; const fps = +(a.fps || 30);
  if (!cmd || !a.html) { console.error('uso: render.js verify|frames|video|thumb --html archivo.html --out ...'); process.exit(1); }
  if (cmd === 'verify') {
    const out = a.out || path.dirname(a.html); fs.mkdirSync(out, { recursive: true });
    const browser = await launch(); const page = await openPage(browser, a.html);
    const rep = await page.evaluate(() => window.verify());
    const P = await page.evaluate(() => ({ dur: window.PROJECT.dur, scenes: window.PROJECT.scenes.map(s => s.start), close: window.PROJECT.close_start, cover: window.PROJECT.cover_end, fmt: window.PROJECT.format }));
    fs.writeFileSync(path.join(out, 'cuadro0.png'), await grab(page, 0, 'image/png'));
    // hoja de contacto: portada, mitad y final de cada escena, cierre
    const times = [0]; P.scenes.forEach((s, i) => { const e = i + 1 < P.scenes.length ? P.scenes[i + 1] : P.close; times.push(+(s + (e - s) * 0.5).toFixed(2), +(e - 0.05).toFixed(2)); }); times.push(+(P.close + 3).toFixed(2));
    const dir = path.join(out, 'contacto'); fs.mkdirSync(dir, { recursive: true });
    for (const [i, t] of times.entries()) fs.writeFileSync(path.join(dir, `${String(i).padStart(3, '0')}_${t.toFixed(2)}.jpg`), await grab(page, t, 'image/jpeg', 0.8));
    await browser.close();
    const isV = P.fmt === 'v'; const cols = isV ? 6 : 4, tw = isV ? 270 : 480, th = isV ? 480 : 270;
    const files = fs.readdirSync(dir).filter(f => f.endsWith('.jpg')).sort();
    for (let s = 0; s * cols * 3 < files.length; s++) {
      const chunk = files.slice(s * cols * 3, (s + 1) * cols * 3);
      const inputs = chunk.flatMap(f => ['-i', path.join(dir, f)]);
      const n = chunk.length; const layout = chunk.map((_, i) => `${(i % cols) * tw}_${Math.floor(i / cols) * th}`).join('|');
      const filt = chunk.map((_, i) => `[${i}:v]scale=${tw}:${th}[s${i}]`).join(';') + ';' + chunk.map((_, i) => `[s${i}]`).join('') + (n > 1 ? `xstack=inputs=${n}:layout=${layout}:fill=white` : 'null');
      cp.execFileSync('ffmpeg', ['-v', 'error', '-y', ...inputs, '-filter_complex', filt, '-frames:v', '1', path.join(out, `hoja_contacto_${s + 1}.jpg`)]);
    }
    console.log(JSON.stringify(rep, null, 1)); process.exit(rep.ok ? 0 : 5);
  }
  if (cmd === 'frames') {
    const out = a.out; fs.mkdirSync(out, { recursive: true }); const browser = await launch(); const page = await openPage(browser, a.html);
    for (const t of String(a.times).split(',').map(Number)) fs.writeFileSync(path.join(out, `f_${t.toFixed(2)}.png`), await grab(page, t, 'image/png'));
    await browser.close(); return;
  }
  if (cmd === 'carousel') {
    const out = a.out; fs.mkdirSync(out, { recursive: true }); const browser = await launch(); const page = await openPage(browser, a.html);
    const n = await page.evaluate(() => (window.PROJECT.slides || []).length);
    const rep = await page.evaluate(() => window.verify());
    for (let i = 0; i < n; i++) fs.writeFileSync(path.join(out, `s_${String(i + 1).padStart(2, '0')}.png`), await grab(page, i, 'image/png'));
    await browser.close(); console.log(JSON.stringify(rep, null, 1)); return;
  }
  if (cmd === 'thumb') {
    const browser = await launch(); const page = await openPage(browser, a.html);
    const png = await grab(page, 0, 'image/png'); await browser.close();
    const tmp = a.out + '.png'; fs.writeFileSync(tmp, png);
    let q = 2; do { cp.execFileSync('ffmpeg', ['-v', 'error', '-y', '-i', tmp, '-q:v', String(q), a.out]); q++; } while (fs.statSync(a.out).size > 1.9e6 && q < 12);
    fs.unlinkSync(tmp); console.log(a.out, fs.statSync(a.out).size, 'bytes'); return;
  }
  if (cmd === 'video') {
    const out = path.resolve(a.out); const blocksDir = path.join(path.dirname(out), 'blocks_' + path.basename(out, '.mp4')); fs.mkdirSync(blocksDir, { recursive: true });
    const browser = await launch(); const page = await openPage(browser, a.html); const dur = await page.evaluate(() => window.PROJECT.dur); await browser.close();
    const from = +(a.from || 0), to = +(a.to || dur), block = +(a.block || 60), jobs = +(a.jobs || 2);
    const tasks = []; for (let s = from, i = 0; s < to - 1e-6; s += block, i++) tasks.push({ i, s, e: Math.min(to, s + block), f: path.join(blocksDir, `b${String(i).padStart(3, '0')}.mp4`) });
    const t0 = Date.now(); let next = 0;
    async function worker() { while (next < tasks.length) { const tk = tasks[next++]; if (fs.existsSync(tk.f)) continue; await renderRange(a.html, tk.f, tk.s, tk.e, fps); console.error(`bloque ${tk.i} listo (${((Date.now() - t0) / 1000).toFixed(0)} s)`); } }
    await Promise.all(Array.from({ length: jobs }, worker));
    const list = path.join(blocksDir, 'list.txt'); fs.writeFileSync(list, tasks.map(t => `file '${t.f}'`).join('\n'));
    cp.execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'concat', '-safe', '0', '-i', list, '-c', 'copy', out]);
    console.log(JSON.stringify({ out, dur, blocks: tasks.length, seconds: (Date.now() - t0) / 1000 })); return;
  }
  console.error('comando desconocido ' + cmd); process.exit(1);
})().catch(e => { console.error(e); process.exit(1); });
