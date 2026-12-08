#!/usr/bin/env python3
"""Prepara una ilustración a lápiz para el motor: recorta al contenido, blanquea el papel y comprueba que no esté vacía.
python3 tools/prep_art.py entrada.png art/salida.png    (sale con código 8 si la imagen está en blanco)"""
import sys
import numpy as np
from PIL import Image

src, dst = sys.argv[1], sys.argv[2]
im = Image.open(src).convert('RGB')
a = np.asarray(im).astype(np.float32)
g = a.mean(axis=2)
if g.mean() >= 250:
    print('imagen en blanco: sustitúyela por un pictograma (visual picto)'); sys.exit(8)
a[g > 238] = 255
mask = g < 238
ys, xs = np.where(mask)
pad = 20
y0, y1 = max(0, ys.min() - pad), min(a.shape[0], ys.max() + pad)
x0, x1 = max(0, xs.min() - pad), min(a.shape[1], xs.max() + pad)
Image.fromarray(a[y0:y1, x0:x1].astype(np.uint8)).save(dst)
print(dst, x1 - x0, 'x', y1 - y0)
