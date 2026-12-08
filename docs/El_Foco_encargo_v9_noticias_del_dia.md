# Encargo v9 · El Foco · la noticia del día en video vertical y horizontal

Versión vigente desde el 8 de diciembre de 2026. Sustituye a los encargos v8, v7, v6 y v4: **no hace falta leer ninguno de ellos**. Todo lo necesario está aquí y en `tools/README.md` del repositorio.

Qué es: cada día, a las 5:00 (hora de la Ciudad de México), sin nadie atento, se elige la noticia económica o de negocios más relevante del día anterior para México, se escribe un guion vertical (≈ 1:55) y uno horizontal (≈ 5:45), se generan la voz, los dos videos y las dos miniaturas con el motor fijo del repositorio, y se dejan programadas cinco publicaciones: YouTube (video largo y Short) por Metricool; Instagram, TikTok y Facebook por Buffer.

## 1. Parámetros y datos fijos

```
TEMA: vacío = la noticia principal de ayer (horario CDMX). Si el mensaje de la tarea trae tema, úsalo con las mismas reglas.
FORMATO: ambos (vertical | horizontal)
MODO_PUBLICACION: programar (borrador | paquete). Publicar directo si pasa la puerta (sección 8.2).
DECLARAR_IA_EN_PLATAFORMAS: sí
REPO_MEDIOS: vgproduccionesvip-maker/videos-vgproducciones (público). Medios en media/<yyyy-mm-dd>/. Motor en tools/. Registro de temas en registro/temas.md.
METRICOOL: marca «elfocodeldinero», blogId 8460813, zona America/Mexico_City (−06:00), plan Starter. Solo YouTube; respaldo de las otras tres redes.
BUFFER: organización 6b17643d2704a5736ef9bbc2, zona America/Mexico_City, plan gratis (cola máx. 10 por canal).
  Instagram el_.foco 6b1765a45ead0a865d509249 · TikTok elfocodeldinero 6b1766225ead0a865d509b44 · Facebook «El Foco» 6b17660d5ead0a865d5099c6
ELEVENLABS: voz Bella premade hpp4J3VqNfWAUOO0d1Us (NO la de biblioteca dsigZNN9uZvzbZVKvb6a), modelo eleven_v4, sin voice_settings, generations_count 1.
CARPETAS: proyecto /mnt/project-files/ (guiones en knowledge/claude/, marca en brand/). Trabajo del día en una carpeta propia fuera del repositorio, p. ej. ~/elfoco/<yyyy-mm-dd>/ con data/, art/, vertical/{audio,logs,out}, horizontal/{audio,logs,out}, thumbs/ y out/.
```

## 2. Decisiones del dueño (no se cuestionan)

1. **Precisión sobre la etapa real de la noticia** (7 dic 2026): ningún título, portada, miniatura, gancho, titular en pantalla ni texto de redes sugiere una etapa más avanzada que la real (sección 4.3).
2. **Público no experto** (7 dic 2026): contexto antes que hechos, términos explicados, menos datos y mejor explicados (sección 4.5).
3. **Una noticia por día**: un vertical y un horizontal. Sin Shorts extra.
4. **Voz a 1.25x, fija** (4 dic 2026): se acelera con ffmpeg atempo dentro de `master.py`. Ni más ni menos.
5. **Duración** (7 dic 2026): vertical 1:50-1:57, nunca más de 2:00. Horizontal 5:40-5:55, nunca más de 6:00. El tiempo sobrante se usa para explicar, no para meter más datos.
6. **Diseño cuaderno** con el motor fijo de `tools/` (papel rayado claro, titulares serif con palabra clave en itálica carmesí, gráficas a mano con rough.js, acento ámbar). Etiqueta fija «El Foco» arriba a la izquierda. Sin marca de «Generado con IA» dentro del video.
7. **Cuadro 0 con la portada y el título** (7 dic 2026): lo hace el motor; se verifica.
8. **Subtítulos por frase en el vertical** (8 dic 2026; antes estaban prohibidos): bloques de hasta 5 palabras con la palabra activa en carmesí, en la banda inferior segura. El horizontal no lleva subtítulos.
9. **Cierre «Síguenos en El Foco»** (7 dic 2026): la narración termina con «Síguenos en El Foco» (nunca «suscríbete» ni «like»); la tarjeta final lleva logo, «El Foco», «Síguenos en El Foco» y los íconos de YouTube, TikTok, Instagram y Facebook. Lo hace el motor.
10. **Miniaturas de alto contraste** (8 dic 2026): fondo de color por tema (tinta por defecto), 2 a 4 palabras enormes, una cifra o fecha en chip ámbar y un pictograma o ilustración (sección 6.4).
11. **Reparto de publicación** (7 dic 2026): YouTube por Metricool; Instagram, TikTok y Facebook por Buffer, con Metricool como respaldo automático red por red. Nunca la misma red por las dos herramientas.
12. **Declaración de IA** en cada plataforma (sección 8).
13. **Temas con debate**: equilibrio obligatorio; el video explica, no toma partido ni recomienda comprar, vender o votar.

Si hay conflicto: esta sección, después la sección 8 (publicación), después la 7 (voz y render), después la 6 (escenas), al final los textos del guion.

## 3. Orden de ejecución

0. **Hora y entorno.** `TZ=America/Mexico_City date` para la fecha real. Si el repositorio REPO_MEDIOS ya está clonado en el directorio de trabajo, úsalo; si no, clónalo (con add_repo si hace falta). Lee `tools/README.md`. Instala lo que falte: `pip install --break-system-packages scipy soundfile pyloudnorm`; si `node -e "require('playwright')"` falla, `npm i -g playwright-core`. Carga con ToolSearch las herramientas de ElevenLabs (creative_list_voices, creative_create_flow, creative_generate_speech, creative_get_flow_run_status, creative_transcribe_audio, creative_generate_image, account_get_usage), Metricool y Buffer (sección 8.1).
1. **Pre-vuelo de publicación** (sección 8.1). Nada se publica todavía.
2. **Créditos.** `account_get_usage`: disponible = character_limit − character_count. Si no alcanza para los dos guiones (≈ 9,200 caracteres × 1.2), haz solo el vertical. Si no alcanza ni para el vertical (≈ 2,300 × 1.2), no generes voz: entrega el guion y avisa. Dilo en el resumen.
3. **Noticia y guiones** (sección 4), incluida la verificación previa (4.6), ANTES de cualquier voz.
4. **Escenas** (sección 6): escribe `data/scenes.json` y revísalo con la voz simulada (`fake_timeline.py` → `build.py` → `render.js verify`, mira la hoja de contacto con Read). Corrige hasta que `verify` salga sin problemas, salvo huecos que dependan de los tiempos reales.
5. **Voz** (sección 7.1): un audio por fase, en paralelo, una sola toma. Descarga directa del MP3.
6. **Voz maestra**: `master.py` por formato. Revisa `master_report.json`.
7. **HTML real y verificación del motor**: `build.py` + `render.js verify`. Cero anclas faltantes, cero problemas, cero huecos. Revisa con Read `cuadro0.png` y las hojas de contacto.
8. **Render, mezcla y verificación final**: primero el vertical (es el que más se publica), después el horizontal. `render.js video` → `mix.py` → `verify.py`. Revisa con Read el cuadro 0, dos cuadros de frases y el cierre de cada video.
9. **Miniaturas** (sección 6.4).
10. **Puerta, alojamiento y registro** (secciones 8.2 y 8.3).
11. **Programación** (sección 8.4) y **verificación** (8.5).
12. **Cierre** (sección 9).

Si una herramienta imprescindible falta (ElevenLabs o búsqueda web), avisa qué falta y termina. Si falta Metricool, YouTube va en modo paquete. Si falta Buffer, Instagram, TikTok y Facebook salen por Metricool. Si no hay forma de alojar los archivos, modo paquete. Nunca dejes un render corriendo en segundo plano al cerrar.

## 4. Noticia y guiones

### 4.1 Registro de temas (regla dura)
Lee `registro/temas.md` del repositorio (fuente única) y contrasta con getScheduledPosts (Metricool) y list_posts (Buffer) de hoy −14 a +14 días y con los guiones del proyecto de los últimos 14 días (`knowledge/claude/*-noticias-<fecha>.md`). Temas vetados = todos los de los últimos 14 días, aunque traigan otro ángulo o un dato nuevo. Anota en el guion los vetados y las candidatas descartadas.

### 4.2 Elegir la noticia
- Búsquedas en paralelo con la fecha real: economía de México, empresas, mercados, política económica, comercio exterior e internacional con efecto en México. Fuentes de partida: Reuters, Bloomberg Línea, El Economista, El Financiero, Expansión, Banxico, INEGI, SHCP, DOF, Conasami, SEC, comunicados de empresas.
- **Vigencia**: del día anterior (horario CDMX) o de las últimas 24 h; 48 h si sigue en desarrollo. El buscador mezcla años: abre cada nota y confirma día, mes Y año en la página. Descarta páginas sin fecha o de otro año.
- Terna de 6 a 10 candidatas de al menos cuatro medios, calificadas de 1 a 5 en: vigencia, ángulo económico, relevancia para México, datos verificables, dos posturas serias y explicable en 2 minutos. Gana la de mayor puntaje; en empate, la que tenga documento primario.
- Descarta: delitos, tragedias, acusaciones contra personas, rumores, notas de una sola fuente, deportes, encuestas electorales, salud y el precio del dólar o la bolsa «del día» como tema central.
- Rigor: dos fuentes independientes como mínimo, una primaria u oficial leída completa. Cada cifra, fecha y nombre con fuente; si no se confirma, no se usa. Si dos fuentes discrepan, usa una, atribúyela y anota la otra.

### 4.3 Etapa real de la noticia (regla dura)
Escala: 1 rumor o reporte de un medio · 2 conversaciones o negociación · 3 propuesta formal · 4 acuerdo anunciado oficialmente por las partes · 5 firmado · 6 publicado oficialmente (DOF, gaceta) · 7 en vigor. La fija la fuente oficial, no el titular de un medio.
Vocabulario por etapa (títulos, miniatura, portada, gancho, titulares, descripciones, textos de redes):
- 1-3: «negociación», «posible acuerdo», «propuesta», «lo que se pide», «lo que se reporta». PROHIBIDO «el acuerdo», «acuerdo provisional/interino» como si existiera, «anuncio», «se anunció», «ya hay», «qué falta para el acuerdo». Lo de un solo medio, atribuido y «sin confirmación oficial».
- 4: «se anunció un acuerdo»; nunca «entró en vigor». 5-6: «se firmó» / «se publicó». 7: «ya aplica desde…».
Error que no se repite (7 dic 2026, etapa 2): portada «El acuerdo de aranceles que aún es anuncio» y miniatura «¿ACUERDO O ANUNCIO?». Correcto: «Aranceles: México y EE. UU. negocian, aún sin acuerdo» y «AÚN SIN ACUERDO».

### 4.4 Equilibrio y marcas
- Cada afirmación lleva en la ficha una marca: oficial, reportado (con medio), declaración (por cargo), estimación (banco o analista; nunca cifra oficial) u opinión (columna). En la narración se nota: «según el gobierno…», «el diario X reportó, sin confirmación oficial…», «un banco estima…».
- Las dos posturas más fuertes con la misma extensión (±1 frase) y el mismo tono, atribuidas. Separa lo que se sabe, lo que se discute y lo que no se sabe. Sin veredicto, ironía ni adjetivos cargados. Personas solo por cargo y solo por lo que dijeron o decidieron.

### 4.5 Para un público no experto
- Menos datos, mejor explicados: máximo 4-5 cifras en el horizontal y 2-3 en el vertical.
- Contexto antes que hechos: la fase 2 empieza con «lo que necesitas saber» (qué es el asunto y por qué se discute).
- Cada término técnico se explica la primera vez con palabras cotidianas; máximo 3-4 por video. Siglas completas la primera vez.
- Una frase de «por qué te importa» (empleo, precios, salario, crédito), solo si una fuente lo respalda.
- Un ejemplo en pesos («un ejemplo simplificado, con números redondos») y, si existe con fuente, una referencia real reconocible.
- Frases de 20 palabras como máximo, una idea por frase.

### 4.6 Verificación previa (obligatoria antes de la voz; va al archivo de guion)
a. Tabla de afirmaciones: frase → fuente (medio, fecha, URL) → marca. Relee la fuente de cada cifra y fecha.
b. Chequeo de etapa: etapa y prueba; revisa uno por uno títulos, texto de miniatura, portada, gancho, titulares, descripciones y textos de redes («ok» o corrección).
c. Chequeo de jerga: términos usados, frase que explica cada uno y párrafo.
d. Lectura de no experto: ¿qué pasó?, ¿en qué etapa está?, ¿por qué me importa?, ¿qué significa el término clave?, ¿qué no se sabe?, ¿qué sigue y cuándo? Lo que falte se agrega.
e. Regenerar voz cuesta créditos: corrige todo antes.

### 4.7 Estructura (los dos guiones, 5 fases)
- **Fase 1 · Gancho** (vertical 10-15 s; horizontal 25-35 s): la noticia en una frase con su cifra o decisión, su fecha y el verbo de su etapa. La primera frase se entiende sola en 3 segundos. «Por qué te importa». Cierra con la pregunta que el video responde, sin presuponer el desenlace.
- **Fase 2 · Qué pasó** (≈ 22 %): contexto, hechos en orden con 2-3 datos, cada actor presentado. Termina con la etapa real.
- **Fase 3 · Cómo funciona** (≈ 25 %): UN concepto explicado con una comparación cotidiana y el ejemplo en pesos.
- **Fase 4 · Dos posturas y qué sigue** (≈ 30 %): a favor y en contra con el mismo peso y la fecha concreta de lo siguiente si viene de una fuente. Responde el gancho.
- **Fase 5 · Lo que te llevas** (≈ 15 %): tres ideas de una frase, la primera siempre la idea principal con la etapa real, y el cierre «Síguenos en El Foco».

### 4.8 Presupuesto de palabras
Recalibra cada día con la ejecución anterior (en su guion: palabras y duración real de la voz). Sin dato: vertical 3.23 palabras/s y horizontal 3.14 palabras/s (medido el 7 dic 2026 a 1.25x con pausas).
- Vertical: voz 108-112 s + ≈ 4.8 s de cierre → 345-365 palabras, 28-34 frases, 10-13 párrafos.
- Horizontal: voz 335-345 s → 1,040-1,090 palabras, 75-85 frases, 26-32 párrafos. Cada fase menos de 3,000 caracteres; si pasa, divídela en dos fases.
- Tras la voz: si el vertical pasa de 1:58, recorta una frase y regenera SOLO esa fase; si queda corto, anótalo (no regeneres para alargar).

### 4.9 Texto para ElevenLabs
Español neutro con naturalidad mexicana, tono analítico y ágil. Sin paréntesis, acotaciones, emojis ni abreviaturas. Cifras grandes y decimales en palabras («diecisiete pesos con cincuenta centavos»); los años pueden ir en número. «Billón» = millón de millones. Las frases que disparan un elemento visual contienen la palabra que lo nombra (será el ancla).

### 4.10 Archivos del guion
- `data/script_src.txt` con el formato de `tools/README.md` (secciones `#V|N|Fase` y `#H|N|Fase`, párrafos `pNN|texto`; el vertical reutiliza el id del horizontal cuando cuenta lo mismo).
- `El_Foco_<fecha>_<tema>_guion.md`, en este orden: terna con puntajes y etapa real de la elegida; tres títulos (≤ 60 caracteres) y texto de miniatura; guion vertical; guion horizontal; ficha de datos (cifra, fuente, fecha y hora de publicación, marca); verificación previa; qué podría cambiar antes de publicar; recuento (palabras, frases, caracteres de voz por formato) y suposiciones; al final, después de la voz, «Duración de la voz maestra» y palabras por segundo reales.

## 5. Ilustraciones
Opcionales: el motor trae pictogramas a mano (lista en `tools/README.md`). Genera como máximo UNA ilustración nueva al día y solo si aporta algo que un pictograma no da (≈ 185 créditos cada una): creative_generate_image con gpt-image-2, generations_count 1, prompt «Loose graphite pencil sketch on plain white paper, light hatching, <sujeto>, single object colored warm amber #F2A20E, everything else grey pencil, no text, no logos, no real people.» Prepárala con `python3 tools/prep_art.py entrada.png art/<nombre>.png` (si sale en blanco, usa un pictograma).

## 6. Escenas (scenes.json)

El esquema completo está en `tools/README.md`. Reglas de contenido:
1. **Una escena por párrafo** (dos si el párrafo es largo, separadas con `at`). Cambio visual cada 3-6 s en el vertical y cada 4-7 s en el horizontal: usa `headline_states`, elementos con su propia ancla (`values[].at`, `items[].at`, `points[].at`) y `chip`.
2. **Cada escena tiene un visual** que explique la frase: `bars` para comparar cifras, `counter` o `stat` para la cifra protagonista, `timeline` para fechas, `boxes` (`flow`) para mecanismos de dinero, `boxes` (`compare`) para dos posturas o «hay / no hay», `list` para lecciones y etapas, `picto` cuando no hay dato. Nunca un titular solo.
3. El visual entra pronto: su `at` en la primera frase de la escena, no al final.
4. Titulares de máximo 6 palabras con la palabra clave entre asteriscos; `headline_v` si en el vertical no cabe en 3 líneas.
5. Solo cifras que se dicen en la narración de ESE formato. Escenas con datos con `note` (fuente y fecha, máximo 2 líneas).
6. Portada: `cover.title` de 3 a 7 palabras con el vocabulario de la etapa real; `cover.line` «Tema · actores · corte <día mes año, hh:mm>»; `cover.picto` o `cover.image`.
7. Cierre: `close.line` con la idea principal (con su etapa) y `close.sources` con medios y fechas.
8. Sin personas reales identificables, logotipos de empresas ni marcas.

### 6.4 Miniaturas
En `scenes.json` → `thumb.h` y `thumb.v`: `text` de 2 a 4 palabras (vocabulario de la etapa real), `big` la cifra o fecha central (máximo 8 caracteres), `sub` «tema · actores», `picto` (o `image`) y `theme`: `ink` por defecto, `crimson` para pérdidas o alertas, `teal` para crecimiento, `amber` o `paper` para variar si el día anterior usó el mismo. No repitas el mismo `theme` y `picto` dos días seguidos. Genera con `build.py thumb` + `render.js thumb` (JPG menor de 2 MB) y revisa cada una con Read reducida a 320 px de ancho: el texto principal debe leerse.

## 7. Voz, render y verificación

### 7.1 Voz (ElevenLabs)
- Confirma con creative_list_voices (search «Bella») el voice_id premade hpp4J3VqNfWAUOO0d1Us.
- Un lienzo por formato (creative_create_flow «El Foco - <tema> - vertical» / «- horizontal»). Un audio por fase con el texto de esa fase (párrafos separados por línea en blanco), eleven_v4, sin voice_settings, generations_count 1. Lanza las fases en paralelo. Nunca repitas una llamada para reintentar.
- Lee el estado con creative_get_flow_run_status y descarga cada MP3 directo con `curl -sSfL -o <formato>/audio/fN.mp3 "<enlace firmado>"`; comprueba código 200, tamaño > 0 y duración con ffprobe. Si la descarga responde 403 o el host está bloqueado, no generes más voz: entrega el guion y el paquete, y avisa que hay que activar «Allow network egress» en Settings > Capabilities.
- Palabras: creative_transcribe_audio con connect_from al nodo de cada fase (sin costo); descarga las palabras a `<formato>/audio/words_fN.json`. Si Scribe falla, `master.py` funciona sin ellas (cortes por silencios y palabras repartidas por longitud); anótalo.
- Guarda los ids en `data/elevenlabs_ids.json`.

### 7.2 Voz maestra, render y mezcla
Sigue los comandos de `tools/README.md` en este orden por formato: `master.py` → `build.py` → `render.js verify` → `render.js video` → `mix.py` → `verify.py`. Pausas, velocidad, música, efectos y sonoridad ya están fijados en el código.

### 7.3 Qué debe pasar antes de entregar
- `master_report.json`: `monotonic` true; coincidencia de Scribe ≥ 0.9 por fase (si es menor, revisa el texto de esa fase).
- `render.js verify`: `ok` true (sin anclas faltantes, sin escenas vacías, sin desbordes, sin huecos).
- `verify.py`: `ok` true (duración, sonoridad −16 LUFS ±0.5 y pico ≤ −1 dBTP, cuadro 0, sincronía < 40 ms con correlación ≥ 0.9).
- Revisión con Read: cuadro 0 (título legible), un cuadro de cada fase y la tarjeta de cierre («Síguenos en El Foco» con la í correcta, logo redondo, cuatro íconos).
- Si algo falla, corrige `scenes.json` y vuelve a renderizar (los bloques ya hechos de un HTML distinto se borran antes). Si el problema está en el motor, corrígelo en `tools/`, súbelo en un commit aparte con un mensaje claro y dilo en el resumen.
- No afirmes que el audio está bien sin estas comprobaciones; di que no puedes escucharlo.

## 8. Publicación

| Publicación | Herramienta | Video |
|---|---|---|
| A YouTube video largo | Metricool, marca 8460813 | horizontal + miniatura horizontal |
| B YouTube Short | Metricool, marca 8460813 | vertical |
| C TikTok | Buffer, canal 6b1766225ead0a865d509b44 | vertical |
| D Instagram Reel | Buffer, canal 6b1765a45ead0a865d509249 | vertical |
| E Facebook | Buffer, canal 6b17660d5ead0a865d5099c6 | vertical |

### 8.1 Pre-vuelo
- Metricool (ToolSearch: getBrandSettings, getBestTimeToPostByNetwork, getScheduledPosts, createScheduledPost, updateScheduledPost): getBrandSettings debe mostrar la marca 8460813 con YouTube. getScheduledPosts de hoy −14 a +14 días.
- Buffer (ToolSearch: get_account, list_channels, list_posts, get_post, create_post, edit_post, delete_post): get_account confirma la organización y su currentTime. list_channels confirma los tres canales sin error (nunca adivines un channelId). list_posts: cuenta la cola por canal (máx. 10) y revisa lo de los últimos y próximos 14 días.
- Revisión del día anterior: list_posts con status sent y error de las últimas 48 h; anota en el resumen si las publicaciones de Buffer de ayer salieron.

### 8.2 Puerta de publicación (todas deben cumplirse)
a. Las verificaciones de la sección 7.3 pasaron en el video que se publica.
b. Dos fuentes independientes (una primaria), cero datos sin confirmar, cada fecha con año confirmado, posturas equilibradas y la verificación previa completa, sin vocabulario de una etapa más avanzada que la real.
c. Rechequeo de vigencia: una búsqueda nueva sobre la noticia en los 60 minutos previos a programar. Si hay un cambio material (cifra oficial nueva, desmentido, reversión): borrador en las dos herramientas y explicación en el resumen.
d. URL de medios válida (8.3).
e. Hora al menos 90 minutos en el futuro y entre las 07:00 y las 21:59 locales.
Si falla a o b: no crees nada y entrega el paquete con el motivo. c: borrador (Metricool draft true; Buffer saveToDraft true). d: modo paquete. e: siguiente mejor hora.
Excepción: si la fuente primaria no abre por un error del sitio oficial, solo el dueño puede autorizar por mensaje usar la secundaria; sin esa autorización, paquete.

### 8.3 Alojamiento y registro
1. Copia a `media/<yyyy-mm-dd>/` del repositorio los MP4 del día (`El_Foco_<fecha>_<tema>_vertical.mp4`, `_horizontal.mp4`) y las dos miniaturas; cada archivo < 100 MB.
2. Agrega a `registro/temas.md` la línea del día: `fecha | tema corto | la noticia en una frase | palabras clave | títulos publicados (YouTube video / Short / TikTok)`.
3. Un solo commit con medios y registro, y push a `main`. Si el entorno solo permite empujar a una rama `claude/…`, empuja ahí y usa esa rama en las URL (raw.githubusercontent.com sirve cualquier rama); dilo en el resumen.
4. URL: `https://raw.githubusercontent.com/vgproduccionesvip-maker/videos-vgproducciones/<rama>/media/<fecha>/<archivo>`. Compruébala sin credenciales con `curl -sIL`: código 200 y content-length igual al tamaño del archivo.
5. Limpieza: borra del repositorio (git rm) las carpetas `media/` de más de 14 días que ya no tengan publicaciones pendientes en Metricool ni en Buffer.
6. Si el repositorio no responde, el push falla o la URL no da 200: modo paquete. No subas los videos a otro servicio.

### 8.4 Programación
- Horas: getBestTimeToPostByNetwork (Metricool) para youtube, tiktok, instagram y facebook, de ahora a +48 h. Elige la mejor hora que cumpla la puerta (e), de hoy o de mañana antes de las 12:00. Horizontal en la mejor hora de YouTube; Short en la mejor hora de TikTok; C, D y E en la mejor hora de su red. Regla de 90 minutos: nunca dos publicaciones de la misma red a menos de 90 minutos (mira Metricool y Buffer). Redes distintas sí pueden coincidir.
- Una llamada por publicación. NUNCA repitas una llamada con el mismo contenido: antes de reintentar, confirma con getScheduledPosts o list_posts que no se creó.
- **A y B (Metricool)**, campo info (ejemplo del horizontal):
  `{"autoPublish":true,"descendants":[],"draft":false,"firstCommentText":"","hasNotReadNotes":false,"media":["<URL del MP4>"],"videoThumbnailUrl":"<URL de la miniatura horizontal>","mediaAltText":[],"providers":[{"network":"youtube"}],"publicationDate":{"dateTime":"2026-12-09T16:00:00","timezone":"America/Mexico_City"},"shortener":false,"smartLinkData":{"ids":[]},"text":"<descripción>","youtubeData":{"title":"<≤ 60 caracteres>","type":"video","privacy":"public","tags":["5 a 8 etiquetas"],"category":"NEWS_POLITICS","madeForKids":false,"isAiGeneratedContent":true}}`
  A: type «video» con descripción completa (sección 8.6). Si la miniatura da error, programa UNA vez sin ella y avisa que hay que subirla en YouTube Studio. B: type «short», sin videoThumbnailUrl, descripción breve con #Shorts.
- **C, D y E (Buffer)**, forma común: `{"channelId":"<de list_channels>","schedulingType":"automatic","mode":"customScheduled","dueAt":"2026-12-09T12:00:00-06:00","text":"<texto>","assets":[{"video":{"url":"<URL del MP4 vertical>","metadata":{"thumbnailOffset":1000}}}],"metadata":{…}}`. dueAt con desfase −06:00 y posterior a currentTime. Nunca addToQueue, shareNext ni shareNow.
  - C TikTok: texto ≤ 300 caracteres (gancho, una frase, 4-5 hashtags); metadata `{"tiktok":{"title":"<título corto>","isAiGenerated":true}}`; thumbnailOffset 1000.
  - D Instagram: metadata `{"instagram":{"type":"reel","shouldShareToFeed":true,"isAiGenerated":true}}`; thumbnailOffset 1000; texto con gancho, cifra o decisión, fuentes con fecha, «No es asesoría financiera.» y «Narración e ilustraciones generadas con IA», 3-5 hashtags.
  - E Facebook: metadata `{"facebook":{"type":"post"}}` (type «reel» solo si el vertical dura 90 s o menos); mismo texto que Instagram.
  - Antes de programar, extrae el cuadro de t = 1 s del vertical y revísalo con Read; si no se lee el título, usa thumbnailOffset 0.
- **Respaldo por Metricool** (C, D o E, red por red) cuando: Buffer no está disponible, el canal falta o está desconectado, la cola tiene 10, create_post da error (confirma antes con list_posts que no se creó) o get_post muestra status «error» o sin video (bórralo con delete_post primero). createScheduledPost en la marca 8460813, misma hora y texto, con: TikTok `providers [{"network":"tiktok"}]`, `tiktokData {"disableComment":false,"disableDuet":false,"disableStitch":false,"privacyOption":"PUBLIC_TO_EVERYONE","commercialContentThirdParty":false,"commercialContentOwnBrand":false,"title":"<corto>","autoAddMusic":false,"isAigc":true}`; Instagram `instagramData {"type":"REEL","showReelOnFeed":true,"isAiGenerated":true}`; Facebook `facebookData {"type":"POST","title":"<corto>"}`. Si el respaldo falla, esa red va en paquete.
- MODO_PUBLICACION borrador: Metricool draft true y autoPublish false; Buffer saveToDraft true. Modo paquete: no se llama a ninguna herramienta de publicación.

### 8.5 Verificación de lo programado
- Metricool: getScheduledPosts en el rango de A y B (red, tipo, hora local, medio y estado). Guarda id, uuid y plannerUrl en `data/metricool.json`. Para corregir: updateScheduledPost con id y uuid y el contenido completo.
- Buffer: get_post de cada post: status «scheduled» (o «draft»), dueAt correcto (Buffer lo devuelve en UTC: 18:00Z = 12:00 CDMX), metadata, video con durationMs, thumbnailOffset en TikTok e Instagram y error null. Guarda id, channelId, status y dueAt en `data/buffer.json`. Para corregir: edit_post solo con los campos que cambian.

### 8.6 Títulos y descripciones
- Título recomendado (≤ 60 caracteres) y dos alternativas, con el vocabulario de la etapa real.
- Descripción de YouTube (horizontal): dos o tres frases con el gancho y la cifra central; un párrafo con lo que aprende quien lo ve; capítulos con los inicios reales de fase de `horizontal/timeline.json` (00:00 obligatorio, mínimo 3 de 10 s o más); fuentes principales con fecha y fecha de cierre de la investigación; aviso de ejemplos simplificados y «No es asesoría financiera»; «Síguenos en El Foco» (YouTube, Instagram, TikTok y Facebook) y 4-6 hashtags.
- Short: título, descripción breve con el gancho, fuentes principales con fecha y #Shorts.
- Sin adjetivos cargados, sin personas como responsables, sin recomendaciones de inversión.

## 9. Cierre y entrega
1. Guarda en el proyecto `/mnt/project-files/knowledge/claude/<tema>-noticias-<yyyy-mm-dd>.md` (guion completo con ficha, verificación previa, duración real de la voz y palabras por segundo) y copia los MP4 y las miniaturas a `/mnt/project-files/El_Foco/<yyyy-mm-dd>/`.
2. Envía el mensaje final con la herramienta de mensajes disponible (post_message, o SendUserMessage si es la que hay), adjuntando el guion, los dos MP4 y las dos miniaturas (attached_outputs con las rutas de `/mnt/project-files/`, o SendUserFile). Contenido, breve:
   - Título del día, etapa real de la noticia y por qué se eligió (una línea).
   - Duración y peso de cada video; resultado de `verify.py` (sincronía, sonoridad, cuadro 0).
   - Tabla de las cinco publicaciones: red, herramienta, tipo, fecha y hora local, estado y plannerUrl o id de Buffer; qué red salió por el respaldo y por qué. Se pueden cancelar o editar antes de la hora en Metricool (YouTube) o Buffer (las otras tres).
   - Si las publicaciones de Buffer de ayer salieron.
   - Créditos de ElevenLabs usados hoy y restantes, y para cuántos días completos alcanzan.
   - Temas vetados descartados, lo que no se pudo verificar, suposiciones, cualquier cambio al motor, y si alguna palabra suena rara a 1.25x (sin cambiar la velocidad).
3. Si Google Drive está disponible, guarda ahí como texto el paquete de publicación del día (título `El_Foco_<yyyy-mm-dd>_paquete`); si falla, sigue sin él.
