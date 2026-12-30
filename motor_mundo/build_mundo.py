#!/usr/bin/env python3
"""Formato «mundo animado» vertical: arma el plan del video a partir de la voz y de la historia.

python3 build_mundo.py --timeline timeline.json --story mundo.json --canal canal.json --out mundo_plan.json
  timeline.json   salida de master.py (palabras con sus tiempos finales)
  canal.json      lo que no cambia entre videos: nombre del canal, logo, presentador
  mundo.json      la historia: tablero, calle, lotes y eventos anclados a frases de la narración (ver README.md)
Salida: mundo_plan.json (lo lee mundo.html) y mundo_plan.events.json (efectos para mix.py).
Sale con código 4 si algo rompe el formato.
"""
import argparse, json, os, re, sys, unicodedata

TAIL = 1.3          # segundos después de la última palabra (tarjeta de seguir)
FUNC = set('a al con de del el en es la las lo los mi o para por que se si su sus te tu un una y ya no ni le les me'.split())
# Lo que se dice con palabras y en pantalla va en cifras: (palabras normalizadas, texto en pantalla).
# Las propias de cada tema van en mundo.json → "screen": [["diez mil pesos", "$10,000"], …].
MERGE = [(['por', 'ciento'], '%')]
STEP = {'paso', 'numero', 'regla', 'error', 'punto', 'parte', 'dia', 'semana', 'mes', 'etapa', 'nivel', 'clave'}   # «paso uno» → 1
NUM = {'dos': '2', 'tres': '3', 'cuatro': '4', 'cinco': '5', 'seis': '6', 'siete': '7', 'ocho': '8',
       'nueve': '9', 'diez': '10', 'once': '11', 'doce': '12', 'catorce': '14', 'quince': '15', 'diecinueve': '19',
       'veinte': '20', 'treinta': '30', 'cien': '100'}


def norm(s):
    s = unicodedata.normalize('NFD', s.lower())
    s = ''.join(c for c in s if unicodedata.category(c) != 'Mn')
    return re.sub(r'[^a-z0-9ñ$%]+', '', s)


class Anchors:
    def __init__(self, words):
        self.words = words
        self.by_pid = {}
        for i, w in enumerate(words):
            self.by_pid.setdefault(w['pid'], []).append(i)

    def resolve(self, spec):
        """'p06:ante notario' → tiempo de la primera palabra; 'p06:^' inicio; 'p06:$' fin de la última palabra;
        'p06:frase$' fin de la última palabra de la frase; alternativas con '|'."""
        pid, _, phrase = spec.partition(':')
        idx = self.by_pid.get(pid)
        if not idx:
            raise SystemExit(f'ancla sin párrafo: {spec}')
        if phrase in ('', '^'):
            return self.words[idx[0]]['t']
        if phrase == '$':
            return self.words[idx[-1]]['e']
        for alt in phrase.split('|'):
            end = alt.endswith('$')
            toks = [norm(x) for x in alt.rstrip('$').split() if norm(x)]
            for k in range(len(idx) - len(toks) + 1):
                if all(norm(self.words[idx[k + j]]['w']) == toks[j] for j in range(len(toks))):
                    w = self.words[idx[k + len(toks) - 1]] if end else self.words[idx[k]]
                    return w['e'] if end else w['t']
        raise SystemExit(f'ancla no encontrada: {spec}')


def subtitle_chunks(words):
    """Bloques de 1 a 3 palabras cortados por sentido; entran cuando la voz dice su primera palabra."""
    toks = []
    i = 0
    while i < len(words):
        hit = None
        for seq, disp in MERGE:
            n = len(seq)
            if [norm(w['w']) for w in words[i:i + n]] == seq:
                hit = (n, disp)
                break
        if hit:
            n, disp = hit
            last = words[i + n - 1]
            punct = re.findall(r'[,.:;?!]+$', last['w'])
            text = disp + (punct[0] if punct else '')
            if disp == '%' and toks:            # «cinco por ciento» → «5 %»
                toks[-1]['text'] = toks[-1]['text'] + ' ' + text
                toks[-1]['e'] = last['e']
            else:
                toks.append({'text': text, 't': words[i]['t'], 'e': last['e'], 'pid': words[i]['pid'], 'sid': words[i]['sid']})
            i += n
            continue
        w = words[i]
        core = re.sub(r'^[¿¡]+|[,.:;?!]+$', '', w['w'])
        nw = NUM.get(norm(core))
        if norm(core) == 'uno' and i and norm(words[i - 1]['w']) in STEP:
            nw = '1'
        text = w['w'].replace(core, nw) if nw else w['w']
        toks.append({'text': text, 't': w['t'], 'e': w['e'], 'pid': w['pid'], 'sid': w['sid']})
        i += 1
    chunks, cur = [], []
    for k, tk in enumerate(toks):
        cur.append(tk)
        nxt = toks[k + 1] if k + 1 < len(toks) else None
        ends = bool(re.search(r'[,.:;?!]$', tk['text']))
        brk = ends or nxt is None or nxt['sid'] != tk['sid'] or len(cur) >= 3
        if brk and not ends and nxt is not None and nxt['sid'] == tk['sid'] and len(cur) == 3 \
                and re.fullmatch(r'[\d$%/.,:]+', nxt['text']) and (k + 2 >= len(toks) or re.search(r'[,.:;?!]$', nxt['text'])
                                                                    or toks[k + 2]['sid'] != tk['sid']):
            brk = False                    # «EN EL ANEXO 14»: la cifra va con su nombre
        if not brk and len(cur) == 2 and norm(tk['text']) not in FUNC and norm(nxt['text']) in FUNC:
            brk = True                     # «HACER GANAR | DE …»: la función va con lo que sigue
        if not brk and len(cur) < 4 and len(''.join(x['text'] for x in cur)) + len(nxt['text']) > 18:
            brk = True
        carry = []
        if brk and not ends and nxt is not None and nxt['sid'] == tk['sid']:
            while len(cur) > 1 and (norm(cur[-1]['text']) in FUNC or re.fullmatch(r'\d+', cur[-1]['text'])):
                carry.insert(0, cur.pop())  # «CERTIFICA QUE | EL COMEDOR…»
        if brk:
            chunks.append({'t': cur[0]['t'], 'e': cur[-1]['e'], 'text': ' '.join(x['text'] for x in cur).upper()})
            cur = carry
    # Un bloque de una sola palabra de función se une al siguiente.
    out = []
    for c in chunks:
        if out and norm(out[-1]['text']) in FUNC and len(out[-1]['text'].split()) == 1 and c['t'] - out[-1]['e'] < 0.25:
            out[-1] = {'t': out[-1]['t'], 'e': c['e'], 'text': out[-1]['text'] + ' ' + c['text']}
        else:
            out.append(c)
    return out


DOS = {'camera', 'round', 'tile', 'label', 'counter', 'actor', 'pose', 'stamp', 'pop', 'card', 'seal', 'check', 'badge', 'coins', 'bills',
       'goal', 'bokeh', 'board', 'bubble', 'follow'}


def check(story, evs, subs, dur):
    """Reglas del formato. fails = hay que corregir; warns = revisar."""
    fails, warns = [], []
    n, lots = len(story['tiles']), len(story['world']['lots'])
    if not 6 <= n <= 12:
        fails.append(f'{n} fichas: deben ser de 6 a 12')
    if not 3 <= lots <= 6:
        fails.append(f'{lots} lotes: deben ser de 3 a 6')
    for e in evs:
        if e['do'] not in DOS:
            fails.append(f'evento desconocido: {e["do"]}')
    lit = {e['i'] for e in evs if e['do'] == 'tile'}
    if lit - set(range(n)):
        fails.append(f'fichas fuera de rango: {sorted(lit - set(range(n)))}')
    if set(range(n)) - lit:
        fails.append(f'fichas que nunca se encienden: {[story["tiles"][i] for i in sorted(set(range(n)) - lit)]}')
    rounds = [e for e in evs if e['do'] == 'round']
    if sorted(e['lot'] for e in rounds) != list(range(lots)):
        fails.append('debe haber exactamente una ronda por lote, y ninguno sin revelar')
    for k in ('follow', 'seal'):
        if not any(e['do'] == k for e in evs):
            fails.append(f'falta el evento «{k}» del cierre')
    if len(story['disclaimer']) != 2:
        fails.append('el aviso legal lleva 2 líneas')
    ts = sorted({0.0, dur} | {e['t'] for e in evs if e['do'] != 'actor' or e.get('show', True)})
    for a, b in zip(ts, ts[1:]):
        if b - a > 3.0:
            warns.append(f'{a:.1f}-{b:.1f} s: {b - a:.1f} s sin un elemento nuevo (además de la pose y el subtítulo)')
    for s in subs:
        if len(s['text']) > 24:
            warns.append(f'subtítulo largo en {s["t"]:.1f} s: {s["text"]}')
    d = [round(b['t'] - a['t'], 1) for a, b in zip(rounds, rounds[1:])]
    return fails, warns, d


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--timeline', required=True)
    ap.add_argument('--story', required=True)
    ap.add_argument('--canal', help='canal.json')
    ap.add_argument('--out', required=True)
    a = ap.parse_args()
    tl = json.load(open(a.timeline, encoding='utf-8'))
    story = json.load(open(a.story, encoding='utf-8'))
    if a.canal:
        canal = json.load(open(a.canal, encoding='utf-8'))
        for k in ('channel', 'presenter', 'second', 'coin'):
            if k in canal and k not in story:
                story[k] = canal[k]
        lg = story.get('channel', {}).get('logo')
        if lg:
            story['channel'] = {**story['channel'], 'logo': os.path.join(os.path.dirname(os.path.abspath(a.canal)), lg)}
    for said, shown in story.get('screen', []):
        MERGE.insert(0, ([norm(x) for x in said.split()], shown))
    MERGE.sort(key=lambda m: -len(m[0]))
    words = tl['words']
    anc = Anchors(words)
    evs = []
    for e in story['events']:
        e = dict(e)
        e['t'] = round(anc.resolve(e.pop('at')) + e.pop('dt', 0.0), 3)
        if e['t'] < 0.1:
            e['t'] = 0.0               # lo que arranca con la primera palabra ya está en el cuadro 0 (gancho)
        if 'until' in e:
            e['t1'] = round(anc.resolve(e.pop('until')) + e.pop('dt1', 0.0), 3)
        evs.append(e)
    evs.sort(key=lambda e: e['t'])
    dur = round(tl['voice_dur'] + TAIL, 3)
    subs = subtitle_chunks(words)
    plan = {k: v for k, v in story.items() if k != 'events'}
    plan.update({'dur': dur, 'voice_dur': tl['voice_dur'], 'events': evs, 'subs': subs,
                 'speech': [[round(w['t'], 3), round(w['e'], 3)] for w in words]})
    json.dump(plan, open(a.out, 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
    # Efectos: tic en fichas, etiquetas y contadores; «lápiz» (barrido) al levantar un edificio o mover la cámara.
    sfx = []
    for e in evs:
        if e['do'] in ('tile', 'label', 'counter', 'card', 'pop', 'stamp', 'check', 'follow'):
            sfx.append({'t': e['t'] + (0.3 if e['do'] == 'tile' else 0.0), 'sfx': 'tic'})
        elif e['do'] in ('round', 'seal'):
            sfx.append({'t': e['t'] + 0.45, 'sfx': 'pencil'})
    json.dump(sfx, open(a.out.replace('.json', '') + '.events.json', 'w'), indent=0)
    gaps = [round(subs[i + 1]['t'] - subs[i]['t'], 2) for i in range(len(subs) - 1)]
    gaps.sort()
    fails, warns, rd = check(story, evs, subs, dur)
    print(json.dumps({'ok': not fails, 'fallas': fails, 'avisos': warns, 'segundos_entre_rondas': rd, 'dur': dur, 'events': len(evs), 'subs': len(subs),
                      'sub_median_s': gaps[len(gaps) // 2] if gaps else None,
                      'longest_sub': max((s['text'] for s in subs), key=len)}, ensure_ascii=False, indent=1))
    if fails:
        sys.exit(4)


if __name__ == '__main__':
    main()
