#!/usr/bin/env python3
"""Verificación del MP4 final (obligatoria antes de entregar o publicar).

python3 verify.py --mp4 X_vertical.mp4 --timeline vertical/timeline.json --voice vertical/voz.wav \
    --format v --out vertical/logs/verify
Comprueba: duraciones de audio y video, duración dentro del rango del encargo, sonoridad (−16 LUFS ±0.5, pico ≤ −1 dBTP),
cuadro 0 con portada (no en blanco), sincronía al inicio de CADA frase (desfase < 40 ms, correlación ≥ 0.9)
y extrae cuadros de la tarjeta de cierre para revisarlos con Read. Sale con código 7 si algo falla.
"""
import argparse, json, os, subprocess, sys
import numpy as np

# Vertical: meta 75-95 s, tope 100 s, piso 62 s. Con guion cerrado del dueño se pasan --min, --max y --tope.
RANGES = {'v': (75, 95, 100), 'h': (150, 240, 300)}
FLOORS = {'v': 62, 'h': 90}


def probe(path, stream):
    r = subprocess.run(['ffprobe', '-v', 'error', '-select_streams', stream, '-show_entries', 'stream=duration', '-of', 'csv=p=0', path], capture_output=True, text=True)
    try:
        return float(r.stdout.strip().split('\n')[0])
    except ValueError:
        return None


def load(path, sr):
    raw = subprocess.run(['ffmpeg', '-v', 'error', '-i', path, '-ac', '1', '-ar', str(sr), '-f', 'f32le', '-'], check=True, capture_output=True).stdout
    return np.frombuffer(raw, np.float32).copy()


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--mp4', required=True); ap.add_argument('--timeline', required=True); ap.add_argument('--voice', required=True)
    ap.add_argument('--format', default='v', choices=['h', 'v']); ap.add_argument('--out', required=True)
    ap.add_argument('--min', type=float); ap.add_argument('--max', type=float); ap.add_argument('--tope', type=float)
    a = ap.parse_args()
    os.makedirs(a.out, exist_ok=True)
    tl = json.load(open(a.timeline, encoding='utf-8'))
    rep = {'mp4': a.mp4, 'fails': [], 'warnings': []}
    vd, ad = probe(a.mp4, 'v:0'), probe(a.mp4, 'a:0')
    rep['video_dur'], rep['audio_dur'] = vd, ad
    if vd is None or ad is None or abs(vd - ad) >= 0.1:
        rep['fails'].append(f'duración de video {vd} y audio {ad} difieren 0.1 s o más')
    lo, hi, cap = RANGES[a.format]
    lo, hi = a.min or lo, a.max or hi; cap = a.tope or max(cap, hi); floor = min(FLOORS[a.format], lo)
    if vd and vd > cap:
        rep['fails'].append(f'dura {vd:.1f} s: pasa el tope de {cap} s')
    elif vd and vd < floor:
        rep['fails'].append(f'dura {vd:.1f} s: no llega al piso de {floor} s')
    elif vd and not (lo <= vd <= hi):
        rep['warnings'].append(f'dura {vd:.1f} s; la meta es {lo}-{hi} s')
    rep['size_mb'] = round(os.path.getsize(a.mp4) / 1e6, 2)
    # sonoridad
    r = subprocess.run(['ffmpeg', '-hide_banner', '-nostats', '-i', a.mp4, '-af', 'ebur128=peak=true', '-f', 'null', '-'], capture_output=True, text=True).stderr
    tail = r[r.rfind('Summary:'):]
    I = float(tail.split('I:')[1].split('LUFS')[0]); tp = float(tail.split('Peak:')[1].split('dBFS')[0])
    rep['lufs'], rep['true_peak'] = I, tp
    if abs(I + 16) > 0.5 or tp > -1.0:
        rep['fails'].append(f'sonoridad {I} LUFS / pico {tp} dBTP fuera de −16±0.5 y ≤ −1')
    # cuadro 0
    f0 = os.path.join(a.out, 'cuadro0.png')
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', a.mp4, '-frames:v', '1', f0], check=True)
    from PIL import Image
    g = np.asarray(Image.open(f0).convert('L'), dtype=float)
    rep['frame0_std'] = round(float(g.std()), 1); rep['frame0_dark_pct'] = round(float((g < 110).mean() * 100), 2)
    if g.std() <= 20 or (g < 110).mean() < 0.01:
        rep['fails'].append('cuadro 0 casi en blanco: debe verse la portada con el título')
    # sincronía al inicio de cada frase
    sr = 16000
    voice = load(a.voice, sr); mix = load(a.mp4, sr)
    lags, cors = [], []
    W, M = int(0.25 * sr), int(0.06 * sr)
    for s in tl['sentences']:
        c = int(s['t'] * sr)
        ref = voice[c:c + W]
        if len(ref) < W or np.std(ref) < 1e-4:
            continue
        best = (-2, 0)
        for lag in range(-M, M + 1, 8):
            seg = mix[c + lag:c + lag + W]
            if len(seg) < W or c + lag < 0:
                continue
            cc = float(np.corrcoef(ref, seg)[0, 1])
            if cc > best[0]:
                best = (cc, lag)
        # afinar a la muestra
        cc0, l0 = best
        for lag in range(l0 - 8, l0 + 9):
            seg = mix[c + lag:c + lag + W]
            if len(seg) == W and c + lag >= 0:
                cc = float(np.corrcoef(ref, seg)[0, 1])
                if cc > best[0]:
                    best = (cc, lag)
        cors.append(best[0]); lags.append(abs(best[1]) / sr * 1000)
    rep['sync_sentences'] = len(cors)
    rep['sync_max_lag_ms'] = round(max(lags), 1) if lags else None
    rep['sync_min_corr'] = round(min(cors), 3) if cors else None
    if not cors or max(lags) >= 40 or min(cors) < 0.9:
        rep['fails'].append(f'sincronía: desfase máx {rep["sync_max_lag_ms"]} ms, correlación mín {rep["sync_min_corr"]}')
    # cuadros para revisar con Read: tarjeta de cierre y uno por fase
    last = tl['words'][-1]['e']
    for name, t in [('cierre', min(vd - 0.2, last + 3.3))] + [(f'frase_{i:02d}', s['t'] + 0.8) for i, s in enumerate(tl['sentences'][::max(1, len(tl['sentences']) // 6)])]:
        subprocess.run(['ffmpeg', '-v', 'error', '-y', '-ss', f'{t:.2f}', '-i', a.mp4, '-frames:v', '1', os.path.join(a.out, f'{name}.jpg')], check=True)
    rep['ok'] = not rep['fails']
    json.dump(rep, open(os.path.join(a.out, 'verify.json'), 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
    print(json.dumps(rep, ensure_ascii=False, indent=1))
    sys.exit(0 if rep['ok'] else 7)


if __name__ == '__main__':
    main()
