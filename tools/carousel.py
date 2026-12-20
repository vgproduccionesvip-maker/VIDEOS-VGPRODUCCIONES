#!/usr/bin/env python3
"""El Foco · carrusel de foto de Instagram y Facebook (v13): diseño propio 4:5, no cuadros del video.

python3 tools/carousel.py --scenes data/scenes.json --art art/ --out carrusel/

Lee `carousel` de scenes.json (esquema en tools/README.md, «Novedades v13»): de 4 a 8 láminas en este orden:
portada (quién es, el conflicto en una frase y la promesa), contexto («¿Qué es…?»), 3 o 4 pasos con dato en frase
completa, «qué significa para ti» (o la lista para revisar en explicadores) y la final (pregunta, «Guárdalo» y
«Síguenos en El Foco»). Todas a 1080 × 1350 sobre el papel del cuaderno, con la serif y el ámbar de la marca.

Salida en --out:
  01.jpg … NN.jpg   una por lámina, menos de 1.5 MB cada una
  caption.txt       pie de foto (gancho con «desliza», quién es, datos, pregunta, versión completa, fuentes, etiquetas)
  alt.json          texto alternativo de cada imagen, en orden
  carousel.json     reporte: errores y avisos de las reglas del encargo y desbordes del dibujo
Sale con código 2 si hay errores (reglas o texto que no cabe): no se publica así.
"""
import argparse, glob, json, os, subprocess, sys, tempfile

HERE = os.path.dirname(os.path.abspath(__file__))


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--scenes', required=True)
    ap.add_argument('--art', default='art')
    ap.add_argument('--out', required=True)
    a = ap.parse_args()
    os.makedirs(a.out, exist_ok=True)
    for old in glob.glob(os.path.join(a.out, '[0-9][0-9].jpg')):
        os.remove(old)
    html = os.path.join(a.out, 'carrusel.html')
    b = subprocess.run([sys.executable, os.path.join(HERE, 'build.py'), 'carousel', '--scenes', a.scenes, '--art', a.art,
                        '--out', html], capture_output=True, text=True)
    sys.stderr.write(b.stderr)
    if not os.path.exists(html + '.build.json'):
        sys.exit(b.returncode or 2)
    report = json.load(open(html + '.build.json', encoding='utf-8'))
    with tempfile.TemporaryDirectory() as tmp:
        r = subprocess.run(['node', os.path.join(HERE, 'render.js'), 'carousel', '--html', html, '--out', tmp],
                           capture_output=True, text=True)
        sys.stderr.write(r.stderr)
        if r.returncode != 0:
            sys.exit(r.returncode)
        rep = json.loads(r.stdout)
        report['draw_issues'] = [i['msg'] for i in rep.get('issues', [])]
        for i, f in enumerate(sorted(glob.glob(os.path.join(tmp, 's_*.png'))), 1):
            dst = os.path.join(a.out, f'{i:02d}.jpg')
            q = 2
            while True:
                subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', f, '-q:v', str(q), dst], check=True)
                if os.path.getsize(dst) < 1.5e6 or q >= 10:
                    break
                q += 1
    report['files'] = sorted(os.path.basename(p) for p in glob.glob(os.path.join(a.out, '[0-9][0-9].jpg')))
    report['ok'] = not report['errors'] and not report['draw_issues']
    json.dump(report, open(os.path.join(a.out, 'carousel.json'), 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
    print(json.dumps(report, ensure_ascii=False, indent=1))
    sys.exit(0 if report['ok'] else 2)


if __name__ == '__main__':
    main()
