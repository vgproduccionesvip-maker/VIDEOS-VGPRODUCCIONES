# Formato «mundo animado» vertical (21 dic 2026)

Motor del formato que pidió el dueño el 21 dic 2026: un solo mundo ilustrado (calle nocturna) que la cámara recorre
sin cortes, un tablero arriba que se llena con la narración (barra de avance, marca, 8-12 fichas, dos contadores,
etiqueta de contexto, cinta de cotizaciones y ficha grande) y subtítulos de 1 a 3 palabras sincronizados con la voz.
Lienzo 1080×1920 a 30 fps; nada de texto debajo de y 1600. Paleta azul noche y dorado; fuente Plus Jakarta Sans
(OFL, en `tools/vendor/fonts`). La presentadora de El Foco (bob castaño, lentes redondos dorados, saco verde azulado,
mascada dorada) es propia: no copia el personaje ni la marca de la cuenta de referencia. Sin logotipos reales.

Encaja en temas con una secuencia de 3 a 5 pasos que se acumulan (explicadores). En una noticia sin secuencia el
tablero queda vacío: usa el motor normal (`tools/build.py`).

## Flujo
```bash
T=<repo>/tools; D=<carpeta del día>
# 1. Voz: un MP3 por fase (f1.mp3…) y words_fN.json, como siempre; voz maestra a 1.25x
python3 $T/master.py --script $D/data/script_src.txt --format v --audio $D/audio --out $D/vertical
# 2. Plan: resuelve las anclas de la historia y arma los subtítulos
python3 $T/mundo/build_mundo.py --timeline $D/vertical/timeline.json --story $D/data/mundo.json --out $D/vertical/mundo_plan.json
# 3. Revisar cuadros sueltos (Read) antes del render completo
node $T/mundo/render_mundo.js stills --plan $D/vertical/mundo_plan.json --out $D/vertical/logs/stills --times 0,5,20,40,70,90
# 4. Video (≈ 1 min con 3 procesos en 4 CPU), mezcla con música y efectos, y miniatura (= portada del cuadro 0)
node $T/mundo/render_mundo.js video --plan $D/vertical/mundo_plan.json --out $D/vertical/out/v_noaudio.mp4 --jobs 3
python3 $T/mix.py --voice $D/vertical/voz.wav --events $D/vertical/mundo_plan.events.json --video $D/vertical/out/v_noaudio.mp4 --out $D/vertical/out/<nombre>_vertical.mp4
node $T/mundo/render_mundo.js thumb --plan $D/vertical/mundo_plan.json --out $D/out/<nombre>_miniatura_vertical.jpg
```

## mundo.json (la historia)
Campos fijos: `brand` (píldora), `tiles` (8-12 fichas), `counters.left/right` (`label`, `value` inicial; el derecho
cuenta solo las fichas encendidas), `ticker`, `disclaimer` (2 líneas, siempre en pantalla), `world.home`
(edificio de la izquierda), `world.lots` (lotes «?» que se revelan, uno por ronda: `type`, `label`, `step`),
`world.goal` (bandera de meta), `thumb` (`title` con `*dorado*`, `sub`, `chip`) y `cover.until` (segundos de la
portada «golpe» sobre el gancho; el tablero entra después).

Tipos de edificio: `comedor`, `notaria`, `registro`, `gobierno`, `sat`. Para otro tema se agrega uno en `makeBuilding`
de `mundo.js` (forma reconocible sin leer, nombre en la píldora, nunca logotipos).

`events`: cada uno con `at` (ancla `pNN:frase`, `pNN:^` inicio, `pNN:$` fin del párrafo; alternativas con `|`),
`dt` opcional y, si dura, `until`/`dt1`:
| do | qué hace |
|---|---|
| `camera` | `target`: `home`, `map` o índice de lote; `zoom`, `dx`, `dur` (paneo o alejamiento suave) |
| `round` | una ronda: la cámara y la presentadora van al lote `lot`, el edificio sale del suelo, ficha grande `sigla`, festejo al final y palomita verde |
| `tile` | enciende la ficha `i` (una moneda vuela hasta ella) |
| `label` | etiqueta de contexto `text`, `style` `blue` (informativa) o `gold` (logro) |
| `counter` | cambia el contador `side` a `value` (la cifra rueda) |
| `actor` | `who`: `presenter`, `beto` o `crowd`; `show`, `x`, `pose` (+ `until`) |
| `pose` | pose de la presentadora: `idle`, `point`, `thumb`, `celebrate`, `finger`, `wave`, `present`, `bill`, `receipt` |
| `stamp` | sello «¿NO?» en el recibo del gancho |
| `pop` | píldora pequeña en pantalla (`sx`, `sy`) |
| `card` | tarjeta grande de 2 líneas (`lines`, con `*dorado*`) |
| `seal` | sello con rayos (`text`, `sub`) |
| `check`, `badge`, `coins`, `bills`, `goal`, `bokeh`, `board`, `bubble`, `follow` | palomita de un lote, insignia «DONATARIA AUTORIZADA», lluvia de monedas, billetes, bandera de meta, bokeh del cierre, apagar el tablero, globo de comentarios y tarjeta «+ SEGUIR» → «SIGUIENDO» |

Sin evento de pose, la presentadora cambia de pose cada ~1.4 s y abre la boca cuando la voz habla.
Ejemplo completo: `examples/donatarias/` (video del 21 dic 2026, «¿Tu donativo es deducible?»).
