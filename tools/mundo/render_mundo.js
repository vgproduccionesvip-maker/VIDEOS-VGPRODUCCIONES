#!/usr/bin/env node
/* El Foco · render del formato «mundo animado».
   node tools/mundo/render_mundo.js video  --plan vertical/mundo_plan.json --out vertical/out/v_noaudio.mp4 [--jobs 3]
   node tools/mundo/render_mundo.js stills --plan vertical/mundo_plan.json --out vertical/logs/stills --times 1,5.5,12
   node tools/mundo/render_mundo.js thumb  --plan vertical/mundo_plan.json --out out/miniatura_vertical.jpg
   Cada cuadro se dibuja en un canvas (mundo.html) y se toma como JPEG; ffmpeg arma el MP4 (H.264, 30 fps). */
'use strict';
const fs = require('fs'), path = require('path'), {spawn, execFileSync} = require('child_process');
const {chromium} = require('playwright');
const FPS = 30;
const args = process.argv.slice(2), mode = args[0];
const opt = k => { const i = args.indexOf('--' + k); return i >= 0 ? args[i + 1] : undefined; };
const plan = JSON.parse(fs.readFileSync(opt('plan'), 'utf8'));
const out = opt('out');
const HTML = 'file://' + path.join(__dirname, 'mundo.html');
const logo = 'data:image/png;base64,' + fs.readFileSync(path.join(__dirname, '..', 'brand', 'logo_el_foco_circulo.png')).toString('base64');

async function openPage(browser) {
  const page = await browser.newPage({viewport: {width: 1080, height: 1920}});
  page.on('pageerror', e => { console.error('error en la página:', e.message); process.exit(3); });
  await page.goto(HTML);
  await page.evaluate(async ([p, l]) => { await window.setup(p, {logo: l}); }, [plan, logo]);
  return page;
}
async function segment(browser, f0, f1, file) {
  const page = await openPage(browser);
  const ff = spawn('ffmpeg', ['-v', 'error', '-y', '-f', 'image2pipe', '-framerate', String(FPS), '-c:v', 'mjpeg', '-i', '-',
    '-c:v', 'libx264', '-preset', 'medium', '-crf', '18', '-pix_fmt', 'yuv420p', '-r', String(FPS), file], {stdio: ['pipe', 'inherit', 'inherit']});
  const done = new Promise((res, rej) => ff.on('close', c => c === 0 ? res() : rej(new Error('ffmpeg ' + c))));
  for (let f = f0; f < f1; f++) {
    const b64 = await page.evaluate(t => window.frame(t, 0.92), f / FPS);
    if (!ff.stdin.write(Buffer.from(b64, 'base64'))) await new Promise(r => ff.stdin.once('drain', r));
  }
  ff.stdin.end(); await done; await page.close();
}
(async () => {
  const browser = await chromium.launch();
  if (mode === 'video') {
    const n = Math.ceil(plan.dur * FPS), jobs = Math.max(1, parseInt(opt('jobs') || '3'));
    const dir = out + '.parts'; fs.mkdirSync(dir, {recursive: true});
    const per = Math.ceil(n / jobs), t0 = Date.now(), files = [];
    await Promise.all(Array.from({length: jobs}, (_, k) => { const f = path.join(dir, `seg${k}.mp4`); files.push(f);
      return segment(browser, k * per, Math.min(n, (k + 1) * per), f); }));
    fs.writeFileSync(path.join(dir, 'list.txt'), files.map(f => `file '${path.resolve(f)}'`).join('\n'));
    execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'concat', '-safe', '0', '-i', path.join(dir, 'list.txt'), '-c', 'copy', '-movflags', '+faststart', out]);
    fs.rmSync(dir, {recursive: true});
    console.log(JSON.stringify({out, frames: n, seconds: +(n / FPS).toFixed(2), render_s: Math.round((Date.now() - t0) / 1000)}));
  } else if (mode === 'stills') {
    fs.mkdirSync(out, {recursive: true}); const page = await openPage(browser);
    for (const t of opt('times').split(',').map(Number)) {
      const b64 = await page.evaluate(t => window.frame(t, 0.9), t); fs.writeFileSync(path.join(out, `t${t.toFixed(2).padStart(6, '0')}.jpg`), Buffer.from(b64, 'base64'));
    }
  } else if (mode === 'thumb') {
    const page = await openPage(browser); const b64 = await page.evaluate(() => window.thumb(0.93));
    fs.mkdirSync(path.dirname(out), {recursive: true}); fs.writeFileSync(out, Buffer.from(b64, 'base64'));
  }
  await browser.close();
})().catch(e => { console.error(e); process.exit(1); });
