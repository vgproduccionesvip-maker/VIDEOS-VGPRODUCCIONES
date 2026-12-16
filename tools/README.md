# Motor de El Foco (estilo cuaderno)

Código fijo que usa la tarea diaria. **No se reescribe cada día**: cada ejecución solo escribe el guion
(`script_src.txt`) y las escenas (`scenes.json`). Si algo del motor falla, se corrige aquí con un commit aparte.

Requisitos: Python 3 con numpy, scipy, pillow, soundfile y pyloudnorm
(`pip install --break-system-packages scipy soundfile pyloudnorm`), Node 18+ con Playwright
(`require('playwright')`; si no está: `npm i -g playwright-core`), Chromium o Google Chrome, ffmpeg.
Las fuentes (Crimson Pro, Nunito), rough.js, el logo y los íconos de redes ya están en `tools/vendor` y `tools/brand`.

## Flujo por formato (`v` vertical, `h` horizontal)

```bash
T=<repo>/tools; D=<carpeta del día>
# 0. Antes de gastar voz: revisar escenas y anclas con una voz simulada
python3 $T/fake_timeline.py --script $D/data/script_src.txt --format v --out $D/vertical/timeline_fake.json
python3 $T/build.py video --scenes $D/data/scenes.json --timeline $D/vertical/timeline_fake.json --format v --art $D/art --out $D/vertical/v_fake.html
node $T/render.js verify --html $D/vertical/v_fake.html --out $D/vertical/logs/fake     # hoja de contacto → Read
# 1. Voz maestra (f1.mp3… de ElevenLabs y, si hay, words_f1.json… de Scribe en vertical/audio/)
python3 $T/master.py --script $D/data/script_src.txt --format v --audio $D/vertical/audio --out $D/vertical
# 2. HTML con los tiempos reales + verificación del motor (código 0 = sin problemas)
python3 $T/build.py video --scenes $D/data/scenes.json --timeline $D/vertical/timeline.json --format v --art $D/art --out $D/vertical/v.html
node $T/render.js verify --html $D/vertical/v.html --out $D/vertical/logs
# 3. Render (bloques de 60 s, se pueden retomar), mezcla y verificación final
node $T/render.js video --html $D/vertical/v.html --out $D/vertical/out/v_noaudio.mp4 --jobs 2
python3 $T/mix.py --voice $D/vertical/voz.wav --events $D/vertical/v.html.events.json --video $D/vertical/out/v_noaudio.mp4 --out $D/vertical/out/El_Foco_<fecha>_<tema>_vertical.mp4
python3 $T/verify.py --mp4 $D/vertical/out/El_Foco_<fecha>_<tema>_vertical.mp4 --timeline $D/vertical/timeline.json --voice $D/vertical/voz.wav --format v --out $D/vertical/logs/verify
# 4. Miniaturas
python3 $T/build.py thumb --scenes $D/data/scenes.json --format thumb_v --art $D/art --out $D/thumbs/thumb_v.html
node $T/render.js thumb --html $D/thumbs/thumb_v.html --out $D/out/El_Foco_<fecha>_<tema>_miniatura_vertical.jpg
```

Tiempos medidos (4 CPU): un vertical de 2:15 se renderiza en 1 minuto con `--jobs 3`.

## Novedades v10 (9 dic 2026, encargo v10)

- **Una sola narración de ≤ 90 s para los dos formatos.** Las secciones `#V` y `#H` de `script_src.txt` llevan el mismo
  texto; la voz se genera una vez y los mismos `fN.mp3` y `words_fN.json` se copian a `vertical/audio` y `horizontal/audio`.
  `verify.py` exige 80-89 s (tope duro 90 s) en los dos formatos. La voz arranca en el cuadro 0 (pausa inicial 0.05 s).
- **Palabras sin Scribe:** `creative_get_flow_run_status` ya devuelve `words` (text, start, end) por fase; se guardan tal cual
  como `words_fN.json` (`{"words": [...]}`).
- **Portada «golpe»:** `"cover": {"hook": true, …}` pinta desde el cuadro 0 hasta el fin de la primera frase (máx. 3 s) la
  tarjeta de alto contraste de la miniatura del formato (`thumb.v` o `thumb.h`), con un acercamiento leve y sin subtítulos.
  También acepta un objeto propio: `"hook": {"text", "big", "sub", "picto", "theme"}`.
- **Cierre corto:** si la última frase es «Síguenos en El Foco.», la tarjeta entra con esa frase y dura 1.6 s después de la
  última palabra (antes, 4.5 s tras la voz). Sin subtítulos encima de la tarjeta.
- **Subtítulos más grandes** (60 px, bloques de hasta 4 palabras) y visual del vertical hasta y = 1220.
- **Ritmo:** `verify` marca huecos sin cambio visual de más de 4.5 s (vertical) o 5.5 s (horizontal).
- **Líneas de caja con ancla propia:** en `boxes`, `lines` acepta `{"text": "…", "at": "frase"}`.
- Ejemplo completo: `tools/examples/salario-minimo-v10/`.

## Novedades v11 · animado (14 dic 2026)

Más movimiento, al estilo de las cuentas que explican finanzas con dibujos que se arman frente al espectador:

- **Titulares palabra por palabra:** cada titular (y cada `headline_states`) entra palabra por palabra en ~0.3 s.
  El chip entra con un pequeño rebote. `"animated": false` en el proyecto lo apaga.
- **Cámara lenta:** los visuales se acercan 3 % a lo largo de la escena, para que nada se quede quieto.
- **Varias capas por escena:** `visual` puede ser una lista. Cada capa lleva su `at` y, si se quiere, `area: [desde, hasta]`
  (fracción de alto del área visual, p. ej. `[0, 0.46]` y `[0.5, 1]`). Sin `area`, se reparten en partes iguales.
- **Trazos que se dibujan solos:** contornos, ejes, líneas y palomas se trazan de inicio a fin; las cifras entran como «sello».
- **Tipos nuevos de `visual`:**
  - `line`: `{points: [{x, y, label?, below?}], min, max, ticks, prefix, unit, decimals, refs: [{y, label, style, at}], draw_at, dur, end_label, color}`
    gráfica con ejes; la serie se dibuja en `dur` s (1.8 por defecto) desde `draw_at`; el último punto lleva su cifra.
  - `cells`: `{items: [{label, value, style, at}], cols, step, ratio}` casillas que aparecen una por una y reciben su cifra
    (valores con «−» en carmesí). Sirve para días seguidos, meses, votos o una fecha clave.
  - `seesaw`: `{left: {label, value, style}, right: {…}, states: [{at, tilt}]}` balanza; `tilt` en grados (negativo = baja la izquierda), con rebote.
  - `jars`: `{items: [{label, n, value, style, at}], max, step}` frascos que se llenan de monedas que caen.
  - `gauge`: `{value 0-1, from, needle_at, display, label, min_label, max_label, zones: [{from, to, style}]}` medidor con aguja.
  - `split`: `{total, prefix, unit, items: [{label, value, style, at}]}` «de cada 100»: un bloque que se parte en pedazos proporcionales.
  - `checklist`: `{items: [{text, sub?, at}]}` casillas vacías; la paloma se traza cuando la voz lo dice.
  - `delta`: `{from, to, decimals, prefix, suffix, from_label, to_label, to_at, good, delta_label}` la cifra de antes se
    tacha, baja una flecha y la nueva cuenta hasta su valor (carmesí, o verde azulado con `good`), con chip de diferencia.
- `verify` cuenta como cambio visual el dibujo de una línea, la caída de monedas y el conteo de `delta`.
- Ejemplo completo: `tools/examples/fed-peso-v11/` (la voz del video del 11 dic con escenas nuevas).

## Novedades v12 · monetización (15 dic 2026)

- **Fases compartidas y propias:** el mismo número de fase en `#V` y `#H` usa el mismo MP3 (`fN.mp3`), así que una sola tanda
  de voz da dos videos distintos. Cada bloque lista sus fases en orden; las propias de un formato solo aparecen en su bloque:
  ```
  #V|1|Gancho        #V|2|Qué pasó   #V|3|Cómo te afecta   #V|4|Las dos caras   #V|5|Gancho abierto
  #H|1|Gancho        #H|2|Qué pasó   #H|3|Cómo te afecta   #H|4|Las dos caras   #H|6|A fondo   #H|7|Lo que te llevas
  ```
  Las fases 1-4 llevan el mismo texto e ids en los dos bloques. Las escenas de un solo formato llevan `"only": "v"` o `"only": "h"`
  (las de párrafos que no están en el formato se omiten solas).
- **Velocidad por formato:** `master.py` usa 1.25x en `v` y 1.15x en `h` sin pasar `--tempo` (`TEMPOS`).
- **Duraciones (`verify.py`):** vertical meta 75-95 s, tope 100, piso 62 (TikTok paga los de más de 1 minuto); horizontal
  meta 150-240 s, tope 300, piso 90.
- **Variantes de miniatura:** `scenes.json` → `"thumb_alt": [{"h": {...}, "v": {...}}, {...}]`; `build.py thumb … --variant 2`
  (o 3) usa esas tarjetas; `--variant 1` (por omisión) usa `thumb`.
- **Distintivo por tipo:** cada tarjeta de `thumb`/`thumb_alt` acepta `"kind": "noticia" | "explicador" | "empresa" | "historia"`.
  El motor pone el sello (LA NOTICIA, EXPLICADO, HISTORIA DE EMPRESA, HISTORIA DEL DINERO), el tema por omisión (`ink`, `teal`,
  `paper`, `sepia`) y, en las historias, un marco de archivo. `"badge"` cambia el texto del sello (máx. ~22 caracteres).
  Como la portada «golpe» usa la misma tarjeta, el sello se ve desde el cuadro 0. Nuevo tema `sepia`.
- **Carrusel 4:5:** `build.py video … --subtitles off --out v_carrusel.html` y después
  `python3 tools/carousel.py --html v_carrusel.html --times 0,t1,t2,t3 --out carrusel/` (portada + el final de cada escena de
  dato). Sale `01.jpg…` de 1080×1350 sobre el color del papel.

## script_src.txt

```
#V|1|Gancho
p01|Texto de la narración del párrafo, frases cortas. ¿Pregunta final?
#V|2|Qué pasó
p03|…
#H|1|Gancho
p01|…
```
Un audio de ElevenLabs por fase (`fN.mp3`, N = número de fase). Los ids se comparten entre formatos cuando el
párrafo cuenta lo mismo; así una sola escena sirve a los dos videos.

## scenes.json

```json
{
 "cover": {"title": "Aranceles: México y EE. UU. *negocian*", "line": "Aranceles · México y EE. UU. · corte 7 dic 2026, 05:40", "picto": "car", "image": null},
 "close": {"line": "Negociar no es *tener* un acuerdo.", "sources": "Fuentes: Reuters (3 dic 2026), …", "disclaimer": true},
 "scenes": [
  {"pid": "p09", "at": "^", "headline": "Un arancel es un *impuesto*", "headline_v": "versión corta opcional",
   "headline_states": [{"at": "según reuters", "text": "Hoy: *25 %* y *50 %*"}],
   "chip": "14 dic: fecha posible", "chip_at": "catorce de diciembre",
   "note": "Fuente: Reuters, diciembre de 2026.",
   "visual": {"type": "bars", "at": "según reuters", "values": [
      {"label": "Autos", "value": 25, "display": "25 %", "style": "amber", "at": "veinticinco"},
      {"label": "Acero y aluminio", "value": 50, "display": "50 %", "style": "ref", "at": "cincuenta"}]}}
 ],
 "thumb": {
  "h": {"text": "Aranceles: aún se *negocia*", "big": "14 dic", "sub": "México · EE. UU.", "picto": "car", "theme": "ink"},
  "v": {"text": "Aún sin *acuerdo*", "big": "14 dic", "sub": "México · EE. UU.", "picto": "car", "theme": "ink"}
 }
}
```

- `*palabra*` = itálica carmesí. Usa espacio duro (` `) dentro de una cifra para que no se parta.
- **Anclas** (`at`): frase corta tal como está en la narración (sin importar acentos ni mayúsculas), dentro del
  párrafo de la escena; `p12:frase` para otro párrafo; `^` inicio y `$` final del párrafo; alternativas con `|`;
  prefijo `?` = opcional (si no aparece en ese formato, el elemento no se muestra); un número = segundos desde el
  inicio del párrafo. Una escena empieza en su `at` (por defecto, el inicio del párrafo). Las escenas de párrafos
  que no existen en un formato se omiten solas. `"only": "h"` o `"v"` limita una escena a un formato.
- **Cada escena lleva un `visual`** (la verificación falla si no). Las escenas con datos (`bars`, `counter`,
  `stat`, `dots`, `timeline`) llevan `note` con fuente y fecha.
- Tipos de `visual`:
  - `bars`: `values[{label, value, display, style, at}]`; style `amber` (protagonista), `ref` (referencia o «antes»), `crimson`, `teal`, `grey`. Valores negativos van hacia abajo.
  - `counter`: `{value, from, decimals, prefix, suffix, label, color}` (cuenta en 0.7 s y termina exacto en el valor).
  - `stat`: `{text, label}` cifra o frase grande con subrayado ámbar.
  - `timeline`: `points[{label, sub, at}]` (columna en el vertical, fila en el horizontal).
  - `boxes`: `items[{title, lines[], style, at}]`, `mode` `compare` (2 cajas) o `flow` (3 pasos con flechas).
  - `list`: `items[{text, at}]` numerada (lecciones, etapas).
  - `picto`: `{name, label, scale}`; nombres: car, factory, coins, bill, calendar, document, cart, house, globe,
    scale, up, down, bank, ship, handshake, question, phone, oil, people, plane, chip, percent, coffee.
  - `image`: `{src}` archivo de `art/` (ilustración a lápiz preparada con `prep_art.py`).
  - `dots`: `{n, total, label}` matriz de 100 puntos con n en carmesí.
- Miniaturas: `theme` `ink` (fondo tinta, por defecto), `crimson` (pérdidas, alertas), `teal` (crecimiento),
  `amber`, `paper` (cuaderno claro). `text` de 2 a 4 palabras, `big` una cifra o fecha corta, `picto` o `image`.

## Reglas que el motor ya cumple (no hay que programarlas)

- Cuadro 0 = portada completa con título, etiqueta «El Foco» y línea gris; dura hasta 3 s o el final de la primera frase.
- Transiciones sin encimar: la escena que sale se va en 0.15 s y la nueva entra después.
- Vertical: titular arriba, visual a lo ancho hasta y ≈ 1260, nota de fuente y **subtítulos por frase**
  (palabra activa en carmesí) en la banda y 1370-1500; nada debajo de y = 1500.
- Titulares, cajas y etiquetas se achican solos para caber; si aun así no caben, `verify` lo reporta.
- Cierre «Síguenos en El Foco» con logo, anillo ámbar y los íconos de YouTube, TikTok, Instagram y Facebook.
- Sonido: lápiz en barras, cajas y trazos; seis tics en contadores; música marimba a 96 BPM que baja 7 dB con voz;
  mezcla a −16 LUFS y pico ≤ −1 dBTP.

## Verificaciones

- `render.js verify`: anclas, huecos sin cambio visual (> 5.5 s vertical, > 6.5 s horizontal), escenas sin visual,
  datos sin nota, textos desbordados, zonas seguras, fuentes cargadas. Deja `cuadro0.png` y hojas de contacto.
- `verify.py`: duración audio/video, rango de duración del encargo, sonoridad, cuadro 0 no blanco, sincronía al
  inicio de cada frase (< 40 ms, correlación ≥ 0.9) y cuadros de la tarjeta de cierre para revisar con Read.
