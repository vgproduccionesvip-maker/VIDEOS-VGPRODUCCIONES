# Motor «mundo animado»

Código fijo que dibuja, sincroniza, mezcla y verifica los videos. **No se reescribe en cada video**: por video solo se
escriben `data/script_src.txt` (guion), `data/mundo.json` (historia animada) y `auditoria.md`. El flujo completo y las
reglas de contenido están en `INSTRUCCION_videos_mundo_animado.md`; aquí solo está la referencia técnica.

Requisitos: Python 3 con `pip install --break-system-packages -r requisitos.txt`, ffmpeg y Node con Playwright y Chromium.

## Carpetas
```
<trabajo>/canal.json                    lo que no cambia: canal, voz, presentador (modelo: motor_mundo/canal.ejemplo.json)
<trabajo>/motor_mundo/
<trabajo>/videos/<fecha>_<tema>/data/script_src.txt
                               /data/mundo.json
                               /auditoria.md
                               /audio/f1.mp3, words_f1.json …   (uno por fase)
                               /trabajo/     lo intermedio (hojas de contacto, reportes)
                               /entrega/     MP4 y miniatura
```

## Comandos
```bash
python3 motor_mundo/producir.py simular --video videos/<carpeta>   # sin voz ni créditos: anclas, reglas y hojas de contacto
python3 motor_mundo/producir.py final   --video videos/<carpeta>   # con la voz: MP4, miniatura y verificación (≈ 1-2 min)
```
`final` no corre si `auditoria.md` no termina en «Auditoría: APROBADA». Duración: meta 75-95 s, tope 100 s; con un guion
cerrado más largo o más corto, `--min`, `--max` y `--tope`. Para ver un instante exacto:
`node motor_mundo/render_mundo.js stills --plan videos/<carpeta>/trabajo/plan.json --out /tmp/cuadros --times 12.5,40`.

## script_src.txt
```
#V|1|Gancho
p01|Texto del párrafo, tal como lo dirá la voz.
#V|2|Mapa
p02|…
```
Una fase (`#V|N|nombre`) = un MP3 (`fN.mp3`). Cada ronda es un párrafo propio dentro de la fase de rondas.

## canal.json
`channel` {`name`, `tagline`, `handle`, `logo` (ruta relativa a canal.json, o null: usa la inicial)}, `voice` {`voice_id`,
`voice_name`, `model_id`, `tempo`}, `presenter` {`skin`, `hair`, `hair_style`: `corto`, `bob` o `chongo`, `jacket`, `tie`,
`glasses`, `pants`}, `second` {`skin`, `shirt`, `holds`: `billetes` o `nada`}, `coin` (símbolo de las monedas, un carácter).

## mundo.json
| Campo | Qué lleva |
|---|---|
| `brand` | píldora de marca: «NOMBRE DEL CANAL · TEMA» |
| `tiles` | 6 a 12 fichas (lo normal, 8), de una palabra o dos cortas; **todas** se encienden |
| `counters.left` | `label` y `value` inicial; cambia con eventos `counter` |
| `counters.right` | `label`; cuenta solo las fichas encendidas (con `"auto": false` se maneja con eventos) |
| `ticker` | cinta: datos cortos ya auditados, separados por «  ·  » y con el separador también al final |
| `disclaimer` | exactamente 2 líneas: aviso y fuentes con fecha |
| `world.home` | edificio de la izquierda: `type`, `label` (y `icon`, `color`) |
| `world.lots` | 3 a 6 lotes «?», uno por ronda: `type`, `label`, `step` («PASO 1»), `icon`, `color` |
| `world.goal` | texto de la bandera de meta (hasta ~10 letras) |
| `screen` | lo que se dice con palabras y se ve en cifras: `[["diez mil pesos", "$10,000"]]` («por ciento» → % ya está) |
| `thumb` | `title` (2 líneas, `*dorado*`), `sub`, `chip`, `badge` (opcional), `second` (true para mostrar al 2.º personaje) |
| `cover.until` | segundos que dura la portada sobre el gancho (1.4) |
| `doc` | texto del documento que sostiene el presentador: `title`, `symbol`, `stamp` |
| `events` | la animación (tabla de abajo) |

**Edificios** (`type`): `casa`, `tienda`, `restaurante`, `fabrica`, `escuela`, `hospital`, `banco`, `gobierno`, `columnas`,
`archivo`, `almacen`, `torre` y **`panel`**, que sirve para cualquier idea: un edificio del `color` que quieras con un ícono
gigante. **Íconos** (`icon`): `moneda`, `foco`, `libro`, `corazon`, `reloj`, `candado`, `grafica`, `telefono`, `documento`,
`personas`, `estrella`, `engrane`, `mundo`, `carrito`, `alerta`, `paloma`, `casa`, `cohete`. Si falta uno, se agrega en
`makeBuilding` o `drawIcon` de `mundo.js`, nunca con logotipos reales.

### Eventos
Cada evento lleva `at` (cuándo) y `do` (qué). `at` se ancla a una frase del guion: `p03:frase tal como está escrita` (sin
importar acentos ni mayúsculas), `p03:^` inicio del párrafo, `p03:$` final, `p03:frase$` final de la frase, `a|b` alternativas.
`dt` suma o resta segundos. Los que duran llevan `until` (otra ancla) y `dt1`.

| do | Qué hace |
|---|---|
| `camera` | `target`: `home`, `map`, `goal` o número de lote; `zoom`, `dx`, `dur` |
| `round` | una ronda: cámara y presentador van al lote `lot`, el edificio sube, ficha grande `sigla`, festejo y palomita |
| `tile` | enciende la ficha `i` (empieza en 0); una moneda vuela hasta ella |
| `counter` | `side` y `value`: la cifra rueda |
| `label` | etiqueta de contexto: `text`, `style` `blue` (información) o `gold` (logro) |
| `actor` | `who`: `presenter`, `second` o `crowd`; `show`, `x`, `pose` |
| `pose` | `who: presenter`, `pose`: `idle`, `point`, `thumb`, `celebrate`, `finger`, `wave`, `present`, `bill`, `receipt` |
| `pop` | píldora suelta: `text`, `sx`, `sy` (y entre 620 y 700); se va en el siguiente movimiento de cámara |
| `card` | tarjeta grande: `lines` (2, con `*dorado*`), `until` |
| `seal` | sello con rayos: `text` (hasta 11 letras), `sub`, `until` |
| `check` | palomita del lote `lot` (la última ronda la necesita) |
| `badge` | chapita verde sobre el edificio de inicio: `text` |
| `stamp` | sello sobre el documento del presentador |
| `coins`, `bills`, `bokeh`, `goal` | monedas, billetes del 2.º personaje, brillo del cierre, bandera de meta |
| `board` | `show: false` apaga el tablero en el llamado |
| `bubble` | globo de comentarios: `lines` (2), `sub`, `until` |
| `follow` | tarjeta del canal: «+ SEGUIR» → «SIGUIENDO» |

Sin evento de pose, el presentador cambia solo cada ~1.4 s y abre la boca cuando la voz habla.

### Qué detiene la producción
Ancla que no existe, evento o edificio desconocido, menos de 6 o más de 12 fichas, fichas que nunca se encienden, lotes sin
ronda, falta de `seal` o `follow`, aviso que no sea de 2 líneas, voz que no coincide con el guion, y cualquier falla de
`verify.py` (duración, −16 LUFS ± 0.5, pico ≤ −1 dBTP, cuadro 0 con portada, sincronía < 40 ms).

Ejemplo completo: `ejemplos/cuentas-seguras/data/` (muestra de formato; su contenido no está auditado para publicarse).

Fuente Plus Jakarta Sans, licencia OFL (`fuentes/plus-jakarta-sans-OFL.txt`). La música y los efectos se generan por código.
