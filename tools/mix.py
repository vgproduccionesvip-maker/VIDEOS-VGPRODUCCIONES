#!/usr/bin/env python3
"""El Foco · música por código, efectos de cuaderno, mezcla a −16 LUFS y unión con el video.

python3 tools/mix.py --voice vertical/voz.wav --events vertical/v.html.events.json --video vertical/out/v_noaudio.mp4 \
    --out vertical/out/El_Foco_<fecha>_<tema>_vertical.mp4
La duración sale del video. Escribe también <out>.mix.json con la sonoridad medida.
"""
import argparse, json, os, subprocess, sys
import numpy as np

SR = 48000
BPM = 96
# ciclo de 8 acordes (raíz MIDI, tipo): Lam · Fa · Do · Sol · Rem · Lam · Mim · Lam
CHORDS = [(57, 'm'), (53, 'M'), (48, 'M'), (55, 'M'), (50, 'm'), (57, 'm'), (52, 'm'), (57, 'm')]


def hz(m):
    return 440.0 * 2 ** ((m - 69) / 12)


def note(f, dur, decay, harm=((1, 1.0), (4, 0.25)), sr=SR):
    t = np.arange(int(sr * dur)) / sr
    env = np.exp(-t / decay) * np.minimum(1, t / 0.004)
    return sum(a * np.sin(2 * np.pi * f * k * t) for k, a in harm) * env


def music(dur):
    n = int(SR * dur) + SR
    y = np.zeros(n, np.float32)
    beat = 60 / BPM
    bar = beat * 4
    rng = np.random.default_rng(7)
    t = 0.0
    i = 0
    while t < dur:
        root, kind = CHORDS[i % len(CHORDS)]
        third = 3 if kind == 'm' else 4
        tones = [root + 12, root + 12 + third, root + 19, root + 24]
        # marimba en corcheas
        for k in range(8):
            m = tones[[0, 1, 2, 1, 3, 2, 1, 2][k]]
            s = note(hz(m), 0.6, 0.22)
            a = int(SR * (t + k * beat / 2))
            y[a:a + len(s)] += 0.16 * s[:max(0, n - a)]
        # bajo en 1 y 3
        for k in (0, 2):
            s = note(hz(root - 12), 1.0, 0.45, harm=((1, 1.0), (2, 0.3)))
            a = int(SR * (t + k * beat))
            y[a:a + len(s)] += 0.22 * s[:max(0, n - a)]
        # pad suave
        tt = np.arange(int(SR * bar)) / SR
        pad = sum(np.sin(2 * np.pi * hz(m) * tt) for m in (root, root + third, root + 7)) / 3
        pad *= np.minimum(1, tt / 0.4) * np.minimum(1, (bar - tt) / 0.4)
        a = int(SR * t)
        y[a:a + len(pad)] += 0.05 * pad[:max(0, n - a)]
        # pulso ligero en 1 y 3
        for k in (0, 2):
            cl = rng.standard_normal(int(SR * 0.03)) * np.exp(-np.arange(int(SR * 0.03)) / (SR * 0.006))
            a = int(SR * (t + k * beat))
            y[a:a + len(cl)] += 0.02 * cl[:max(0, n - a)]
        t += bar
        i += 1
    y = y[:int(SR * dur)]
    fi, fo = int(SR * 1.0), int(SR * 2.5)
    y[:fi] *= np.linspace(0, 1, fi)
    y[-fo:] *= np.linspace(1, 0, fo)
    return y


def bandnoise(dur, lo, hi, seed):
    from scipy.signal import butter, sosfilt
    rng = np.random.default_rng(seed)
    x = rng.standard_normal(int(SR * dur))
    sos = butter(4, [lo, hi], btype='band', fs=SR, output='sos')
    return sosfilt(sos, x)


def sfx(events, dur):
    y = np.zeros(int(SR * dur), np.float32)
    for k, e in enumerate(events):
        a = int(SR * e['t'])
        if a >= len(y):
            continue
        if e['sfx'] == 'pencil':
            s = bandnoise(0.32, 2500, 7000, k)
            tt = np.arange(len(s)) / SR
            s *= np.sin(np.pi * tt / 0.32) ** 2 * (0.7 + 0.3 * np.sin(2 * np.pi * 11 * tt))
            s *= 0.05
        else:   # tic
            s = note(3000, 0.03, 0.006, harm=((1, 1.0),)) * 0.10
        y[a:a + len(s)] += s[:len(y) - a]
    return y


def load(path, sr=SR):
    raw = subprocess.run(['ffmpeg', '-v', 'error', '-i', path, '-ac', '1', '-ar', str(sr), '-f', 'f32le', '-'], check=True, capture_output=True).stdout
    return np.frombuffer(raw, np.float32).copy()


def ebur(path):
    r = subprocess.run(['ffmpeg', '-hide_banner', '-nostats', '-i', path, '-af', 'ebur128=peak=true', '-f', 'null', '-'], capture_output=True, text=True).stderr
    tail = r[r.rfind('Summary:'):]
    I = float(tail.split('I:')[1].split('LUFS')[0])
    tp = float(tail.split('Peak:')[1].split('dBFS')[0])
    return I, tp


def duration(path):
    return float(subprocess.run(['ffprobe', '-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', path], capture_output=True, text=True, check=True).stdout)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--voice', required=True)
    ap.add_argument('--events', required=True)
    ap.add_argument('--video', required=True)
    ap.add_argument('--out', required=True)
    a = ap.parse_args()
    import pyloudnorm as pyln
    from scipy.ndimage import maximum_filter1d, uniform_filter1d
    dur = duration(a.video)
    v = load(a.voice)
    v = np.concatenate([v, np.zeros(max(0, int(SR * dur) - len(v)), np.float32)])[:int(SR * dur)]
    meter = pyln.Meter(SR)
    lv = meter.integrated_loudness(v.astype(np.float64))
    m = music(dur)
    lm = meter.integrated_loudness(m.astype(np.float64))
    m *= 10 ** (((lv - 22 + 7) - lm) / 20)          # sin voz: 15 dB abajo; con voz: 22 dB abajo
    # detección de voz → mantener abajo en pausas de hasta 1.6 s, ataque 0.15 s, liberación 0.8 s
    hop = int(SR * 0.01)
    rms = np.sqrt(uniform_filter1d(v.astype(np.float64) ** 2, hop)[::hop] + 1e-12)
    db = 20 * np.log10(rms)
    act = (db > np.percentile(db, 95) - 35).astype(float)
    act = maximum_filter1d(act, int(1.6 / 0.01))
    g = np.zeros_like(act)
    for i in range(1, len(act)):
        coef = 0.01 / 0.15 if act[i] > g[i - 1] else 0.01 / 0.8
        g[i] = g[i - 1] + (act[i] - g[i - 1]) * min(1, coef)
    duck = 10 ** (-7 * np.repeat(g, hop)[:len(m)] / 20)
    m[:len(duck)] *= duck
    ev = json.load(open(a.events))
    mix = v + m + sfx(ev, dur)
    tmp = a.out + '.tmp.wav'
    import soundfile as sf
    gain_adj = 0.0
    for attempt in range(4):
        L = meter.integrated_loudness(mix.astype(np.float64))
        gain = -16 - L + gain_adj
        sf.write(tmp + '.raw.wav', (mix * 10 ** (gain / 20)).astype(np.float32), SR, subtype='FLOAT')
        subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', tmp + '.raw.wav', '-af', 'alimiter=limit=0.78:level=disabled', '-ar', str(SR), '-c:a', 'pcm_s16le', tmp], check=True)
        subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', a.video, '-i', tmp, '-map', '0:v', '-map', '1:a', '-c:v', 'copy', '-c:a', 'aac', '-b:a', '192k',
                        '-ar', str(SR), '-t', f'{dur:.3f}', '-movflags', '+faststart', a.out], check=True)
        I, tp = ebur(a.out)
        if abs(I + 16) <= 0.5 and tp <= -1.0:
            break
        gain_adj += (-16 - I) if abs(I + 16) > 0.5 else 0
        if tp > -1.0:
            gain_adj -= (tp + 1.1)
    for f in (tmp, tmp + '.raw.wav'):
        if os.path.exists(f):
            os.remove(f)
    rep = {'out': a.out, 'dur': round(dur, 3), 'lufs': I, 'true_peak': tp, 'ok': abs(I + 16) <= 0.5 and tp <= -1.0, 'attempts': attempt + 1}
    json.dump(rep, open(a.out + '.mix.json', 'w'), indent=1)
    print(json.dumps(rep))
    sys.exit(0 if rep['ok'] else 6)


if __name__ == '__main__':
    main()
