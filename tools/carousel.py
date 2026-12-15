#!/usr/bin/env python3
"""El Foco · carrusel de Instagram y Facebook (v12): portada + los 3 datos del día, sacados del video vertical.

python3 tools/build.py video --scenes data/scenes.json --timeline vertical/timeline.json --format v \
    --subtitles off --out vertical/out/v_carrusel.html          (sin subtítulos: el texto lo da la escena)
python3 tools/carousel.py --html vertical/out/v_carrusel.html --times 0,21.4,43.0,61.8 --out carrusel/
  --times   segundos del video vertical: el primero es la portada (0) y los demás, el final de cada escena
            de dato (la escena ya armada, antes de que entre la siguiente). Máximo 10.
Salida: carrusel/01.jpg … NN.jpg de 1080×1350 (4:5): el cuadro vertical a 1350 px de alto, centrado sobre el
color del papel. Cada imagen pesa menos de 1.5 MB.
"""
import argparse, glob, os, subprocess, sys, tempfile

HERE = os.path.dirname(os.path.abspath(__file__))
PAPER = '0xF7FCFB'   # papel del cuaderno (C.paper del motor)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--html', required=True)
    ap.add_argument('--times', required=True)
    ap.add_argument('--out', required=True)
    ap.add_argument('--paper', default=PAPER)
    a = ap.parse_args()
    times = [float(t) for t in a.times.split(',') if t.strip()]
    if not 2 <= len(times) <= 10:
        sys.exit('El carrusel lleva de 2 a 10 imágenes')
    os.makedirs(a.out, exist_ok=True)
    with tempfile.TemporaryDirectory() as tmp:
        subprocess.run(['node', os.path.join(HERE, 'render.js'), 'frames', '--html', a.html,
                        '--times', ','.join(f'{t:g}' for t in times), '--out', tmp], check=True)
        frames = sorted(glob.glob(os.path.join(tmp, 'f_*.png')), key=lambda p: float(os.path.basename(p)[2:-4]))
        for i, f in enumerate(frames, 1):
            dst = os.path.join(a.out, f'{i:02d}.jpg')
            q = 2
            while True:
                subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', f, '-vf',
                                f'scale=-2:1350,pad=1080:1350:(ow-iw)/2:0:color={a.paper}', '-q:v', str(q), dst], check=True)
                if os.path.getsize(dst) < 1.5e6 or q >= 10:
                    break
                q += 1
            print(dst, os.path.getsize(dst), 'bytes')


if __name__ == '__main__':
    main()
