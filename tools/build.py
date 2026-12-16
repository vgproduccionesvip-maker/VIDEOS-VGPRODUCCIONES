#!/usr/bin/env python3
"""El Foco · arma el HTML autocontenido de un formato a partir de scenes.json y la línea de tiempo de la voz.

Uso:
  python3 tools/build.py video --scenes data/scenes.json --timeline vertical/timeline.json --format v \
      --art art/ --out vertical/v.html [--subtitles auto|on|off]
  python3 tools/build.py thumb --scenes data/scenes.json --format thumb_v --art art/ --out thumbs/thumb_v.html

Escribe además <out>.events.json (efectos de sonido con su tiempo) y <out>.build.json (anclas resueltas,
anclas faltantes, duración). Sale con código 2 si falta un ancla obligatoria.
"""
import argparse, base64, io, json, os, re, sys, unicodedata

HERE = os.path.dirname(os.path.abspath(__file__))
VENDOR = os.path.join(HERE, 'vendor')
BRAND = os.path.join(HERE, 'brand')

COVER_MAX = 3.0      # la portada dura hasta 3 s o el final de la primera frase, lo primero que ocurra
CLOSE_GAP = 0.3      # el cierre entra 0.3 s después de la última palabra (si el guion no termina con «Síguenos en El Foco»)
CLOSE_LEN = 4.5      # duración de la tarjeta de cierre en ese caso
CLOSE_TAIL = 1.6     # v10: la tarjeta entra al decir «Síguenos en El Foco» y dura 1.6 s después de la última palabra


def norm(s):
    s = unicodedata.normalize('NFD', s.lower())
    s = ''.join(c for c in s if unicodedata.category(c) != 'Mn')
    return re.sub(r'[^a-z0-9ñ ]+', ' ', s).split()


class Resolver:
    def __init__(self, tl):
        self.words = tl['words']
        self.paras = {p['pid']: p for p in tl['paragraphs']}
        self.missing, self.optional_missing, self.resolved = [], [], {}
        self.by_pid = {}
        for i, w in enumerate(self.words):
            self.by_pid.setdefault(w['pid'], []).append(i)

    def has(self, pid):
        return pid in self.paras

    def anchor(self, a, pid_default, ctx=''):
        """'p03:frase', 'frase' (párrafo de la escena), '^' inicio, '$' final, alternativas con '|', '?' opcional,
        número = segundos desde el inicio del párrafo. Devuelve segundos o None."""
        if a is None:
            return None
        if isinstance(a, (int, float)):
            p = self.paras.get(pid_default)
            return None if p is None else p['t'] + float(a)
        a = str(a).strip()
        opt = a.startswith('?')
        if opt:
            a = a[1:]
        pid = pid_default
        m = re.match(r'^(p\d+[a-z]?):(.*)$', a)
        if m:
            pid, a = m.group(1), m.group(2)
        if pid not in self.paras:
            (self.optional_missing if opt else self.missing).append(f'{ctx}: párrafo {pid} no está en este formato ({a})')
            return None
        for alt in a.split('|'):
            alt = alt.strip()
            if alt == '^':
                return self.paras[pid]['t']
            if alt == '$':
                return self.paras[pid]['e']
            target = norm(alt)
            idx = self.by_pid.get(pid, [])
            toks = [norm(self.words[i]['w']) for i in idx]
            flat = []
            for k, tt in zip(idx, toks):
                for x in tt:
                    flat.append((k, x))
            n = len(target)
            for j in range(len(flat) - n + 1):
                if [x for _, x in flat[j:j + n]] == target:
                    t = self.words[flat[j][0]]['t']
                    self.resolved[f'{pid}:{alt}'] = round(t, 3)
                    return t
        (self.optional_missing if opt else self.missing).append(f'{ctx}: «{a}» no aparece en {pid}')
        return None


def subtitles(tl, max_words=4, max_chars=26):
    chunks, cur = [], []
    words = tl['words']
    for i, w in enumerate(words):
        cur.append(w)
        txt = ' '.join(x['w'] for x in cur)
        nxt = words[i + 1] if i + 1 < len(words) else None
        end_sent = nxt is None or nxt['sid'] != w['sid']
        punct = re.search(r'[,;:]$', w['w']) and len(cur) >= 3
        too_long = len(cur) >= max_words or (nxt is not None and len(txt) + 1 + len(nxt['w']) > max_chars)
        if end_sent or punct or too_long:
            chunks.append(cur)
            cur = []
    merged = []
    for ch in chunks:   # una palabra suelta al final de una frase se une al bloque anterior
        if merged and len(ch) == 1 and merged[-1][-1]['sid'] == ch[0]['sid'] and len(merged[-1]) <= max_words:
            merged[-1] = merged[-1] + ch
        else:
            merged.append(ch)
    chunks = merged
    out = []
    for k, ch in enumerate(chunks):
        t = ch[0]['t']
        nxt = chunks[k + 1][0]['t'] if k + 1 < len(chunks) else None
        e = ch[-1]['e'] + 0.25
        if nxt is not None and nxt - ch[-1]['e'] < 0.7:
            e = nxt
        out.append({'t': round(t, 3), 'e': round(e, 3), 'words': [{'w': x['w'], 't': round(x['t'], 3), 'e': round(x['e'], 3)} for x in ch]})
    return out


def b64(path):
    with open(path, 'rb') as f:
        return base64.b64encode(f.read()).decode()


def img_b64(path, max_side=None):
    from PIL import Image
    im = Image.open(path)
    if max_side and max(im.size) > max_side:
        im.thumbnail((max_side, max_side))
    buf = io.BytesIO()
    im.save(buf, 'PNG', optimize=True)
    return base64.b64encode(buf.getvalue()).decode()


def icon_paths():
    out = {}
    for n in ('youtube', 'tiktok', 'instagram', 'facebook'):
        svg = open(os.path.join(BRAND, 'redes', f'{n}.svg'), encoding='utf-8').read()
        m = re.search(r'<path[^>]*\sd="([^"]+)"', svg)
        out[n] = m.group(1)
    return out


def html(project, images):
    fonts = [('Crimson Pro', '500', 'normal', 'crimson-pro-latin-500-normal'), ('Crimson Pro', '500', 'italic', 'crimson-pro-latin-500-italic'),
             ('Crimson Pro', '600', 'normal', 'crimson-pro-latin-600-normal'), ('Crimson Pro', '600', 'italic', 'crimson-pro-latin-600-italic'),
             ('Nunito', '600', 'normal', 'nunito-latin-600-normal'), ('Nunito', '800', 'normal', 'nunito-latin-800-normal')]
    ff = ',\n'.join(
        f'new FontFace({json.dumps(fam)}, "url(data:font/woff2;base64,{b64(os.path.join(VENDOR, "fonts", fn + ".woff2"))})", {{weight: "{w}", style: "{st}"}})'
        for fam, w, st, fn in fonts)
    imgs = ',\n'.join(f'{json.dumps(k)}: "data:image/png;base64,{v}"' for k, v in images.items())
    rough = open(os.path.join(VENDOR, 'rough.js'), encoding='utf-8').read()
    engine = open(os.path.join(HERE, 'engine', 'engine.js'), encoding='utf-8').read()
    return f'''<!DOCTYPE html>
<html lang="es"><head><meta charset="utf-8"><title>El Foco · {project["format"]}</title>
<style>html,body{{margin:0;background:#222}} canvas{{display:block;max-width:100vw;max-height:100vh;margin:auto}}</style></head>
<body><canvas id="c"></canvas>
<script>{rough}</script>
<script>
window.FONTS_LOADED = Promise.all([{ff}].map(f => f.load().then(x => (document.fonts.add(x), x))));
window.ICON_PATHS = {json.dumps(icon_paths())};
window.IMAGES = {{}};
const __src = {{{imgs}}};
for (const k in __src) {{ const im = new Image(); im.src = __src[k]; window.IMAGES[k] = im; }}
window.PROJECT = {json.dumps(project, ensure_ascii=False)};
</script>
<script>{engine}</script>
</body></html>'''


def collect_images(scenes, art):
    names = set()
    cv = scenes.get('cover', {})
    if cv.get('image'):
        names.add(cv['image'])
    for s in scenes.get('scenes', []):
        vis = s.get('visual') or {}
        for v in (vis if isinstance(vis, list) else [vis]):
            if v.get('type') == 'image' and v.get('src'):
                names.add(v['src'])
    for k in ('h', 'v'):
        th = (scenes.get('thumb') or {}).get(k) or {}
        if th.get('image'):
            names.add(th['image'])
    images = {'__logo': img_b64(os.path.join(BRAND, 'logo_el_foco_circulo.png'), 480)}
    for n in names:
        p = os.path.join(art, n)
        if os.path.exists(p):
            images[n] = img_b64(p, 1600)
        else:
            print(f'AVISO: falta la imagen {p}', file=sys.stderr)
    return images


def resolve_visual(v, R, pid, ctx, sc, events):
    """Resuelve las anclas de un visual (y de sus elementos) y agrega los efectos de sonido."""
    v['at'] = R.anchor(v.get('at', '^'), pid, ctx)
    if v['at'] is None:
        v['at'] = sc['start'] + 0.4
    v['at'] = round(max(v['at'], sc['start'] + 0.35), 3)
    for k in ('to_at', 'needle_at', 'draw_at', 'tilt_at'):     # v11: momentos propios de delta, gauge, line y seesaw
        if v.get(k) is not None:
            t = R.anchor(v[k], pid, ctx)
            v[k] = round(max(t, v['at']), 3) if t is not None else None
    for key in ('values', 'items', 'points', 'refs', 'states'):
        kept = []
        for it in v.get(key, []):
            if isinstance(it, dict) and 'at' in it:
                t = R.anchor(it['at'], pid, ctx)
                if t is None and str(it['at']).startswith('?'):
                    continue        # ancla opcional ausente: el elemento no se muestra
                it['at'] = round(max(t if t is not None else v['at'], v['at']), 3)
            if isinstance(it, dict) and it.get('lines'):   # v10: líneas de caja con su propia ancla
                for ln in it['lines']:
                    if isinstance(ln, dict) and 'at' in ln:
                        t = R.anchor(ln['at'], pid, ctx)
                        ln['at'] = round(max(t, it.get('at', v['at'])), 3) if t is not None else it.get('at', v['at'])
            kept.append(it)
        if key in v:
            v[key] = kept
    typ = v.get('type')
    if typ == 'counter':
        for k in range(6):
            events.append({'t': round(v['at'] + k * 0.12, 3), 'sfx': 'tick'})
    elif typ == 'jars':
        for it in v.get('items', []):
            t0 = it.get('at', v['at'])
            events.append({'t': t0, 'sfx': 'pencil'})
            for k in range(int(it.get('n', 0))):
                events.append({'t': round(t0 + 0.45 + k * v.get('step', 0.14) + 0.3, 3), 'sfx': 'tick'})
    elif typ == 'delta':
        ta = v.get('to_at') or v['at'] + 1.2
        events.append({'t': v['at'], 'sfx': 'pencil'})
        for k in range(6):
            events.append({'t': round(ta + k * 0.12, 3), 'sfx': 'tick'})
    elif typ == 'gauge':
        events.append({'t': v['at'], 'sfx': 'pencil'})
        events.append({'t': round((v.get('needle_at') or v['at'] + 0.5) + 0.8, 3), 'sfx': 'tick'})
    elif typ == 'line':
        events.append({'t': v['at'], 'sfx': 'pencil'})
        events.append({'t': round((v.get('draw_at') or v['at'] + 0.4), 3), 'sfx': 'pencil'})
        events.append({'t': round((v.get('draw_at') or v['at'] + 0.4) + v.get('dur', 1.8), 3), 'sfx': 'tick'})
    elif typ == 'seesaw':
        events.append({'t': v['at'], 'sfx': 'pencil'})
        for st in v.get('states', []):
            events.append({'t': st['at'], 'sfx': 'tick'})
    elif typ in ('bars', 'boxes', 'timeline', 'list', 'cells', 'split', 'checklist'):
        for i, it in enumerate(v.get('values', v.get('items', v.get('points', [])))):
            t = (it.get('at') if isinstance(it, dict) else None)
            if t is None and typ == 'cells':
                t = round(v['at'] + i * v.get('step', 0.25), 3)
            events.append({'t': t or v['at'], 'sfx': 'pencil'})
            if typ in ('cells', 'split') and isinstance(it, dict) and it.get('value') is not None:
                events.append({'t': round((t or v['at']) + 0.4, 3), 'sfx': 'tick'})
    else:
        events.append({'t': v['at'], 'sfx': 'pencil'})
    return v


def build_video(a):
    scenes = json.load(open(a.scenes, encoding='utf-8'))
    tl = json.load(open(a.timeline, encoding='utf-8'))
    fmt = a.format
    R = Resolver(tl)
    words = tl['words']
    sents = tl['sentences']
    first_sent_end = sents[0]['e'] if sents else COVER_MAX
    cover_end = round(min(COVER_MAX, first_sent_end), 3)
    last_word_end = words[-1]['e']
    close_start = round(last_word_end + CLOSE_GAP, 3)
    dur = round(close_start + CLOSE_LEN, 3)
    # v10: si la última frase es «Síguenos en El Foco», la tarjeta de cierre entra con ella (menos tiempo muerto al final)
    if sents and ' '.join(norm(sents[-1].get('text', ''))) == 'siguenos en el foco':
        close_start = round(sents[-1]['t'], 3)
        dur = round(last_word_end + CLOSE_TAIL, 3)
    if tl.get('voice_dur') and tl['voice_dur'] > dur - 0.2:
        dur = round(tl['voice_dur'] + 0.2, 3)

    out_scenes, events = [], []
    for s in scenes.get('scenes', []):
        pid = s['pid']
        if s.get('only') and s['only'] != fmt:
            continue
        if not R.has(pid):
            continue
        ctx = f'escena {pid}'
        start = R.anchor(s.get('at', '^'), pid, ctx)
        if start is None:
            continue
        sc = {k: v for k, v in s.items() if k not in ('at',)}
        sc['start'] = round(max(start, cover_end), 3)
        if s.get('chip_at') is not None:
            sc['chip_at'] = R.anchor(s['chip_at'], pid, ctx)
        if s.get('headline_states'):
            hs = []
            for h in s['headline_states']:
                t = R.anchor(h['at'], pid, ctx)
                if t is not None:
                    hs.append(dict(h, at=round(t, 3)))
            sc['headline_states'] = sorted(hs, key=lambda h: h['at'])  # en orden de la voz, aunque el JSON los liste en otro
        vis = s.get('visual')
        if vis:
            vlist = vis if isinstance(vis, list) else [vis]   # v11: varias capas por escena
            done = [resolve_visual(json.loads(json.dumps(v)), R, pid, ctx, sc, events) for v in vlist]
            sc['visual'] = done if isinstance(vis, list) else done[0]
        out_scenes.append(sc)
    out_scenes.sort(key=lambda x: x['start'])
    # dos escenas con el mismo inicio: la segunda se descarta para no encimar
    dedup = []
    for sc in out_scenes:
        if dedup and abs(sc['start'] - dedup[-1]['start']) < 0.3:
            R.missing.append(f'escena {sc["pid"]} empieza junto con {dedup[-1]["pid"]}; usa «at» para separarlas')
            continue
        dedup.append(sc)
    events.append({'t': close_start + 0.3, 'sfx': 'pencil'})

    show_subs = {'on': True, 'off': False}.get(a.subtitles, fmt == 'v')
    project = {
        'format': fmt, 'dur': dur, 'cover_end': cover_end, 'close_start': close_start,
        'cover': scenes.get('cover', {}), 'close': scenes.get('close', {}), 'scenes': dedup,
        'subtitles': subtitles(tl) if show_subs else [], 'show_subtitles': show_subs,
        'thumb': (scenes.get('thumb') or {}).get(fmt),   # v10: la portada «golpe» reutiliza la miniatura del formato
    }
    images = collect_images(scenes, a.art)
    os.makedirs(os.path.dirname(os.path.abspath(a.out)), exist_ok=True)
    open(a.out, 'w', encoding='utf-8').write(html(project, images))
    json.dump(sorted(events, key=lambda e: e['t']), open(a.out + '.events.json', 'w'), indent=1)
    report = {'dur': dur, 'cover_end': cover_end, 'close_start': close_start, 'scenes': len(dedup),
              'missing_anchors': R.missing, 'optional_missing': R.optional_missing}
    json.dump(report, open(a.out + '.build.json', 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
    print(json.dumps(report, ensure_ascii=False, indent=1))
    return 2 if R.missing else 0


def build_thumb(a):
    scenes = json.load(open(a.scenes, encoding='utf-8'))
    key = 'v' if a.format == 'thumb_v' else 'h'
    th = (scenes.get('thumb') or {}).get(key)
    if a.variant > 1:   # v12: variantes 2 y 3 en scenes.thumb_alt = [{"v": {...}, "h": {...}}, ...]
        alts = scenes.get('thumb_alt') or []
        th = (alts[a.variant - 2] if len(alts) >= a.variant - 1 else {}).get(key)
    if not th:
        print(f'scenes.json no tiene la miniatura {key} de la variante {a.variant}', file=sys.stderr)
        return 2
    project = {'format': a.format, 'dur': 0.04, 'cover_end': 0, 'close_start': 1, 'thumb': th, 'scenes': []}
    open(a.out, 'w', encoding='utf-8').write(html(project, collect_images(scenes, a.art)))
    print(a.out)
    return 0


if __name__ == '__main__':
    ap = argparse.ArgumentParser()
    ap.add_argument('mode', choices=['video', 'thumb'])
    ap.add_argument('--scenes', required=True)
    ap.add_argument('--timeline')
    ap.add_argument('--format', required=True, choices=['h', 'v', 'thumb_h', 'thumb_v'])
    ap.add_argument('--art', default='art')
    ap.add_argument('--out', required=True)
    ap.add_argument('--subtitles', default='auto', choices=['auto', 'on', 'off'])
    ap.add_argument('--variant', type=int, default=1, choices=[1, 2, 3], help='miniatura: 1 = thumb, 2-3 = thumb_alt (v12)')
    a = ap.parse_args()
    sys.exit(build_video(a) if a.mode == 'video' else build_thumb(a))
