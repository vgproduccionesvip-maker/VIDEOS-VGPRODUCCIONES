#!/usr/bin/env python3
"""Produce un video «mundo animado» de principio a fin.

python3 producir.py simular --video <carpeta>    sin voz ni créditos: tiempos simulados, revisión y hojas de contacto
python3 producir.py final   --video <carpeta>    con la voz de ElevenLabs: MP4, miniatura y verificación

<carpeta>/data/script_src.txt   guion por fases (#V|1|Gancho … p01|texto)
<carpeta>/data/mundo.json       la historia animada
<carpeta>/auditoria.md          debe terminar en «Auditoría: APROBADA» (final no corre sin ella)
<carpeta>/audio/f1.mp3 …        un MP3 por fase, y words_f1.json … con sus palabras (solo final)
--canal ruta/canal.json         por omisión: el canal.json junto a la carpeta motor_mundo
"""
import argparse, json, os, re, subprocess, sys, unicodedata

M = os.path.dirname(os.path.abspath(__file__))


def run(*cmd, ok=(0,)):
    print('→', os.path.basename(cmd[1]), *[c for c in cmd[2:4]], flush=True)
    r = subprocess.run(list(cmd))
    if r.returncode not in ok:
        sys.exit(f'Se detuvo en {os.path.basename(cmd[1])} (código {r.returncode}). Corrige y vuelve a correr: no se gastó voz.')


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('modo', choices=['simular', 'final'])
    ap.add_argument('--video', required=True)
    ap.add_argument('--canal', default=os.path.join(os.path.dirname(M), 'canal.json'))
    ap.add_argument('--jobs', default='3')
    ap.add_argument('--min', default='75'); ap.add_argument('--max', default='95'); ap.add_argument('--tope', default='100')
    a = ap.parse_args()
    V = os.path.abspath(a.video); D = os.path.join(V, 'data'); W = os.path.join(V, 'trabajo'); O = os.path.join(V, 'entrega')
    os.makedirs(W, exist_ok=True); os.makedirs(O, exist_ok=True)
    canal = json.load(open(a.canal, encoding='utf-8')) if os.path.exists(a.canal) else sys.exit(f'Falta {a.canal}')
    name = re.sub(r'[^A-Za-z0-9_-]+', '-', unicodedata.normalize('NFKD', os.path.basename(V)).encode('ascii', 'ignore').decode()).strip('-')
    script, story, py = f'{D}/script_src.txt', f'{D}/mundo.json', sys.executable
    sim = a.modo == 'simular'
    if not sim and canal.get('channel', {}).get('name', '') in ('', 'NOMBRE DEL CANAL'):
        sys.exit('Falta el nombre del canal en canal.json → channel.name.')
    if sim:
        tl, plan = f'{W}/timeline_sim.json', f'{W}/plan_sim.json'
        run(py, f'{M}/fake_timeline.py', '--script', script, '--format', 'v', '--out', tl)
    else:
        aud = f'{V}/auditoria.md'
        last = [l for l in open(aud, encoding='utf-8').read().strip().splitlines() if l.strip()][-1] if os.path.exists(aud) else ''
        if last.strip(' *_') != 'Auditoría: APROBADA':
            sys.exit('Falta auditoria.md con la última línea «Auditoría: APROBADA».')
        tl, plan = f'{W}/timeline.json', f'{W}/plan.json'
        run(py, f'{M}/master.py', '--script', script, '--format', 'v', '--audio', f'{V}/audio', '--out', W, '--tempo', str(canal.get('voice', {}).get('tempo', 1.25)))
        rep = json.load(open(f'{W}/master_report.json'))
        bad = [p for p in rep['phases'] if p['scribe'] and p['match'] < 0.9]
        if bad or not rep['monotonic']:
            sys.exit(f'La voz no coincide con el guion en: {bad}. Compara words_fN.json con el texto de esa fase.')
        if any(not p['scribe'] for p in rep['phases']):
            print('AVISO: hay fases sin words_fN.json; la sincronía por palabra será aproximada.')
    run(py, f'{M}/build_mundo.py', '--timeline', tl, '--story', story, '--canal', a.canal, '--out', plan)
    run('node', f'{M}/render_mundo.js', 'hoja', '--plan', plan, '--out', f'{W}/{"sim" if sim else "final"}_hoja.jpg')
    run('node', f'{M}/render_mundo.js', 'thumb', '--plan', plan, '--out', f'{W}/miniatura_sim.jpg' if sim else f'{O}/{name}_miniatura.jpg')
    if sim:
        return print(f'Listo. Mira {W}/sim_hoja_*.jpg y {W}/miniatura_sim.jpg antes de pedir la voz.')
    mp4 = f'{O}/{name}_vertical.mp4'
    run('node', f'{M}/render_mundo.js', 'video', '--plan', plan, '--out', f'{W}/sin_audio.mp4', '--jobs', a.jobs)
    run(py, f'{M}/mix.py', '--voice', f'{W}/voz.wav', '--events', f'{W}/plan.events.json', '--video', f'{W}/sin_audio.mp4', '--out', mp4)
    os.replace(mp4 + '.mix.json', f'{W}/mezcla.json')
    run(py, f'{M}/verify.py', '--mp4', mp4, '--timeline', tl, '--voice', f'{W}/voz.wav', '--out', f'{W}/verificacion', '--min', a.min, '--max', a.max, '--tope', a.tope)
    print(f'Listo: {mp4}')


if __name__ == '__main__':
    main()
