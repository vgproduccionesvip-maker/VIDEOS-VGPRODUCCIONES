#!/usr/bin/env python3
"""Línea de tiempo simulada (sin voz) para revisar escenas, anclas y diseño ANTES de gastar créditos.
python3 tools/fake_timeline.py --script data/script_src.txt --format v --out vertical/timeline_fake.json [--wps 3.3]"""
import argparse, json, os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from elfoco_script import parse
from master import PAUSES

ap = argparse.ArgumentParser()
ap.add_argument('--script', required=True); ap.add_argument('--format', required=True, choices=['h', 'v'])
ap.add_argument('--out', required=True); ap.add_argument('--wps', type=float, default=3.3)
a = ap.parse_args()
pz = PAUSES[a.format]
t = pz['start']; words, sents, paras = [], [], []
phases = parse(a.script, a.format)
for pi, ph in enumerate(phases):
    for qi, p in enumerate(ph['paragraphs']):
        pt = t
        for si, s in enumerate(p['sentences']):
            sid = len(sents); st = t
            for w in s.split():
                d = max(0.18, len(w) / 14 / (a.wps / 3.3))
                words.append({'w': w, 't': round(t, 3), 'e': round(t + d, 3), 'pid': p['pid'], 'sid': sid}); t += d
            sents.append({'sid': sid, 'pid': p['pid'], 't': round(st, 3), 'e': round(t, 3), 'text': s})
            last_s = si == len(p['sentences']) - 1
            t += pz['phrase'] if not last_s else 0
        paras.append({'pid': p['pid'], 't': round(pt, 3), 'e': round(t, 3)})
        if qi < len(ph['paragraphs']) - 1: t += pz['para']
    if pi < len(phases) - 1: t += pz['phase']
t += pz['end']
json.dump({'format': a.format, 'fake': True, 'voice_dur': round(t, 3), 'words': words, 'sentences': sents, 'paragraphs': paras}, open(a.out, 'w', encoding='utf-8'), ensure_ascii=False, indent=0)
print(f'{a.out}: {len(words)} palabras, {t:.1f} s de voz simulada')
