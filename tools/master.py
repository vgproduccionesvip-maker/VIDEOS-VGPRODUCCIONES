#!/usr/bin/env python3
"""El Foco · voz maestra: une las fases de ElevenLabs, las acelera a 1.25x, corta cada frase en su silencio,
pone las pausas fijas y escribe timeline.json (palabra por palabra) para el motor de escenas.

python3 tools/master.py --script data/script_src.txt --format v --audio vertical/audio --out vertical
  vertical/audio/f1.mp3 … fN.mp3        un MP3 por fase, tal como lo da ElevenLabs (velocidad normal)
  vertical/audio/words_f1.json …        opcional: palabras de Scribe de cada fase (tiempos del MP3 original).
                                        Sin ellas, las fronteras entre frases salen de los silencios y las
                                        palabras se reparten por longitud dentro de cada frase.
Salida: <out>/voz.wav, <out>/voz.mp3, <out>/timeline.json, <out>/master_report.json
"""
import argparse, difflib, json, os, re, subprocess, sys, unicodedata
import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from elfoco_script import parse

SR = 44100
TEMPO = 1.25   # vertical: FIJO por decisión del dueño (4 dic 2026).
# v12 (15 dic 2026): el horizontal (versión larga) prueba una velocidad menor para ver si retiene más.
TEMPOS = {'v': 1.25, 'h': 1.15}
PAUSES = {   # segundos (v10): inicio, entre frases, entre párrafos, entre fases, final.
    # v12: fases compartidas entre formatos (mismo número = mismo MP3); el vertical cierra con su fase propia y el
    # horizontal agrega fases de profundización. La voz arranca en el cuadro 0 (sin silencio inicial).
    'h': {'start': 0.05, 'phrase': 0.18, 'para': 0.30, 'phase': 0.45, 'end': 0.30},
    'v': {'start': 0.05, 'phrase': 0.18, 'para': 0.30, 'phase': 0.45, 'end': 0.30},
}


def norm_tok(s):
    s = unicodedata.normalize('NFD', s.lower())
    s = ''.join(c for c in s if unicodedata.category(c) != 'Mn')
    return re.sub(r'[^a-z0-9ñ]+', '', s)


def load_audio(path, tempo):
    raw = subprocess.run(['ffmpeg', '-v', 'error', '-i', path, '-af', f'atempo={tempo}', '-ac', '1', '-ar', str(SR), '-f', 'f32le', '-'],
                         check=True, capture_output=True).stdout
    return np.frombuffer(raw, dtype=np.float32).copy()


def lufs_normalize(x, target=-20.0):
    import pyloudnorm as pyln
    m = pyln.Meter(SR)
    l = m.integrated_loudness(x.astype(np.float64))
    return (x * (10 ** ((target - l) / 20))).astype(np.float32)


def envelope(x, win=0.010, hop=0.0025):
    w, h = int(SR * win), int(SR * hop)
    n = max(1, (len(x) - w) // h)
    idx = np.arange(n)[:, None] * h + np.arange(w)[None, :]
    rms = np.sqrt(np.mean(x[idx] ** 2, axis=1) + 1e-12)
    return 20 * np.log10(rms + 1e-9), hop


def silence_runs(db, thr, hop, t0, t1, min_len=0.05):
    a, b = max(0, int(t0 / hop)), min(len(db), int(t1 / hop))
    runs, start = [], None
    for i in range(a, b):
        if db[i] < thr:
            if start is None:
                start = i
        elif start is not None:
            if (i - start) * hop >= min_len:
                runs.append((start * hop, i * hop))
            start = None
    if start is not None and (b - start) * hop >= min_len:
        runs.append((start * hop, b * hop))
    return runs


def load_words(path, tempo):
    if not path or not os.path.exists(path):
        return None
    d = json.load(open(path, encoding='utf-8'))
    ws = d.get('words', d) if isinstance(d, dict) else d
    out = []
    for w in ws:
        txt = w.get('text', w.get('word', ''))
        if w.get('type', 'word') != 'word' or not txt.strip():
            continue
        out.append({'w': txt.strip(), 't': float(w['start']) / tempo, 'e': float(w['end']) / tempo})
    return out


def align(script_tokens, scribe):
    """Asigna a cada palabra del guion (t, e) usando las palabras de Scribe; interpola las que no casan."""
    a = [norm_tok(t) for t in script_tokens]
    b = [norm_tok(w['w']) for w in scribe]
    sm = difflib.SequenceMatcher(a=a, b=b, autojunk=False)
    times = [None] * len(a)
    for blk in sm.get_matching_blocks():
        for k in range(blk.size):
            times[blk.a + k] = (scribe[blk.b + k]['t'], scribe[blk.b + k]['e'])
    known = [i for i, x in enumerate(times) if x]
    if not known:
        return None, 0.0
    for i in range(len(times)):
        if times[i] is None:
            prev = max([k for k in known if k < i], default=None)
            nxt = min([k for k in known if k > i], default=None)
            if prev is None:
                times[i] = (times[nxt][0] - 0.3 * (nxt - i), times[nxt][0] - 0.3 * (nxt - i) + 0.25)
            elif nxt is None:
                times[i] = (times[prev][1] + 0.3 * (i - prev - 1), times[prev][1] + 0.3 * (i - prev))
            else:
                span = (times[nxt][0] - times[prev][1]) / (nxt - prev)
                s = times[prev][1] + span * (i - prev - 1)
                times[i] = (s, s + span)
    return times, len(known) / len(a)


def process_phase(x, ph, words_path, tempo, report):
    db, hop = envelope(x)
    thr = np.percentile(db, 95) - 40 + 3
    voiced = np.where(db >= thr)[0]
    v0, v1 = voiced[0] * hop, voiced[-1] * hop + 0.01
    sents = [(p['pid'], s) for p in ph['paragraphs'] for s in p['sentences']]
    toks = [(si, w) for si, (_, s) in enumerate(sents) for w in s.split()]
    scribe = load_words(words_path, tempo)
    times, cover = (None, 0)
    if scribe:
        times, cover = align([w for _, w in toks], scribe)
    report['phases'].append({'phase': ph['n'], 'scribe': bool(scribe), 'match': round(cover, 3)})
    n = len(sents)
    bounds = []   # (fin de frase k, inicio de frase k+1) en el audio de la fase
    if times and cover >= 0.6:
        last_idx = {}
        first_idx = {}
        for i, (si, _) in enumerate(toks):
            last_idx[si] = i
            first_idx.setdefault(si, i)
        for k in range(n - 1):
            e, s = times[last_idx[k]][1], times[first_idx[k + 1]][0]
            mid = (e + s) / 2
            runs = silence_runs(db, thr, hop, min(e, s) - 0.35, max(e, s) + 0.35)
            if runs:
                r = min(runs, key=lambda r: abs((r[0] + r[1]) / 2 - mid))
                bounds.append(r)
            else:
                a, b = int((mid - 0.2) / hop), int((mid + 0.2) / hop)
                j = a + int(np.argmin(db[a:b])) if b > a else int(mid / hop)
                bounds.append((j * hop, j * hop))
                report['no_silence_cuts'] += 1
    else:
        # sin Scribe: las n-1 pausas más largas dentro de la fase, en orden
        runs = silence_runs(db, thr, hop, v0, v1, min_len=0.12)
        runs = sorted(sorted(runs, key=lambda r: r[1] - r[0], reverse=True)[:n - 1])
        if len(runs) < n - 1:
            report['warnings'].append(f'fase {ph["n"]}: encontré {len(runs)} pausas para {n} frases')
        bounds = runs
        times = None
    # cortes por frase
    cuts = []
    for k in range(n):
        st = v0 - 0.05 if k == 0 else (bounds[k - 1][1] - 0.05 if k - 1 < len(bounds) else v0)
        if k < n - 1 and k < len(bounds):
            r = bounds[k]
            en = r[0] + 0.08 if (r[1] - r[0]) > 0.16 else (r[0] + r[1]) / 2
        else:
            en = v1 + 0.10
        cuts.append([max(0, st), min(len(x) / SR, en)])
    for k in range(1, n):   # nunca hay solape
        if cuts[k][0] < cuts[k - 1][1]:
            m = (cuts[k][0] + cuts[k - 1][1]) / 2
            cuts[k - 1][1] = cuts[k][0] = m
    # palabras de cada frase
    sent_words = []
    for k, (pid, s) in enumerate(sents):
        ws = s.split()
        if times:
            idx = [i for i, (si, _) in enumerate(toks) if si == k]
            tw = [(ws[j], max(times[i][0], cuts[k][0]), min(times[i][1], cuts[k][1])) for j, i in enumerate(idx)]
        else:
            c0, c1 = cuts[k][0] + 0.05, cuts[k][1] - 0.08
            L = sum(len(w) + 1 for w in ws)
            acc, tw = 0, []
            for w in ws:
                a = c0 + (c1 - c0) * acc / L
                acc += len(w) + 1
                tw.append((w, a, c0 + (c1 - c0) * acc / L))
        sent_words.append(tw)
    return sents, cuts, sent_words


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--script', required=True)
    ap.add_argument('--format', required=True, choices=['h', 'v'])
    ap.add_argument('--audio', required=True, help='carpeta con f1.mp3… y opcionalmente words_f1.json…')
    ap.add_argument('--out', required=True)
    ap.add_argument('--tempo', type=float, default=None, help='por omisión 1.25 en vertical y 1.15 en horizontal (v12)')
    a = ap.parse_args()
    if a.tempo is None:
        a.tempo = TEMPOS[a.format]
    if abs(a.tempo - TEMPOS[a.format]) > 1e-6:
        print(f'AVISO: la velocidad fijada para este formato es {TEMPOS[a.format]}x', file=sys.stderr)
    pz = PAUSES[a.format]
    phases = parse(a.script, a.format)
    fade = int(SR * 0.012)
    out = [np.zeros(int(SR * pz['start']), np.float32)]
    t = pz['start']
    words, sentences, paras = [], [], []
    report = {'phases': [], 'no_silence_cuts': 0, 'warnings': [], 'join_clicks': 0}
    for pi, ph in enumerate(phases):
        mp3 = os.path.join(a.audio, f'f{ph["n"]}.mp3')
        if not os.path.exists(mp3):
            sys.exit(f'Falta {mp3}')
        x = lufs_normalize(load_audio(mp3, a.tempo))
        sents, cuts, sw = process_phase(x, ph, os.path.join(a.audio, f'words_f{ph["n"]}.json'), a.tempo, report)
        for k, ((pid, text), (c0, c1), tw) in enumerate(zip(sents, cuts, sw)):
            seg = x[int(c0 * SR):int(c1 * SR)].copy()
            if len(seg) > 2 * fade:
                seg[:fade] *= np.linspace(0, 1, fade); seg[-fade:] *= np.linspace(1, 0, fade)
            sid = len(sentences)
            if not paras or paras[-1]['pid'] != pid:
                paras.append({'pid': pid, 't': round(t, 3), 'e': None})
            sentences.append({'sid': sid, 'pid': pid, 't': round(t, 3), 'e': round(t + len(seg) / SR, 3), 'text': text})
            for w, wt, we in tw:
                words.append({'w': w, 't': round(t + (wt - c0), 3), 'e': round(t + (we - c0), 3), 'pid': pid, 'sid': sid})
            out.append(seg); t += len(seg) / SR
            paras[-1]['e'] = round(t, 3)
            last_in_phase = k == len(sents) - 1
            if last_in_phase:
                gap = pz['phase'] if pi < len(phases) - 1 else pz['end']
            else:
                gap = pz['phrase'] if sents[k + 1][0] == pid else pz['para']
            out.append(np.zeros(int(SR * gap), np.float32)); t += int(SR * gap) / SR
    y = np.concatenate(out)
    # comprobaciones básicas de uniones
    pos = 0
    for seg in out:
        pos += len(seg)
        a0, a1 = max(0, pos - int(SR * 0.002)), min(len(y), pos + int(SR * 0.002))
        if len(y[a0:a1]) and np.max(np.abs(y[a0:a1])) > 0.02:
            report['join_clicks'] += 1
    ts = [w['t'] for w in words]
    report['monotonic'] = all(b >= a for a, b in zip(ts, ts[1:]))
    os.makedirs(a.out, exist_ok=True)
    import soundfile as sf
    wav = os.path.join(a.out, 'voz.wav')
    sf.write(wav, y, SR, subtype='PCM_16')
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', wav, '-b:a', '192k', os.path.join(a.out, 'voz.mp3')], check=True)
    tl = {'format': a.format, 'tempo': a.tempo, 'voice_dur': round(len(y) / SR, 3), 'words': words, 'sentences': sentences, 'paragraphs': paras}
    json.dump(tl, open(os.path.join(a.out, 'timeline.json'), 'w', encoding='utf-8'), ensure_ascii=False, indent=0)
    report['voice_dur'] = tl['voice_dur']; report['words'] = len(words); report['sentences'] = len(sentences)
    json.dump(report, open(os.path.join(a.out, 'master_report.json'), 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
    print(json.dumps(report, ensure_ascii=False, indent=1))


if __name__ == '__main__':
    main()
