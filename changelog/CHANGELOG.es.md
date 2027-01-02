# Registro de cambios (español)

Traducción de las notas de versión de [CHANGELOG.md](../CHANGELOG.md), mostrada en la ventana «Novedades de Whispmind»
tras una actualización. Una versión que falta aquí se muestra en inglés.

## [6.8.0] - 2027-01-02

Whispmind 6.8.0 incluye la mayor parte de la versión 6.5.0 de Nootion y de lo que vino después, escrita de nuevo; las
pestañas de vista que muestran otra base de datos aún no están. Los ajustes tienen mucho menos texto. La primera entrada
de «Corregido» es un motivo para actualizar pronto. El número es propio de Whispmind, para novedades más grandes. Las
[notas de Nootion](https://github.com/btronquo/Nootion/blob/6428fa7afa28561627e6922c6a541e66449b1ab8/CHANGELOG.md#650---2027-01-01)
cuentan más sobre su versión.

Qué saber antes de actualizar: haz una copia de seguridad de la carpeta de datos y actualiza primero el servidor y
después las aplicaciones de escritorio. En el primer arranque se ejecutan cuatro pequeñas migraciones. En cuanto un
espacio contiene una referencia a un bloque, las aplicaciones de escritorio anteriores a la 6.8.0 dejan de sincronizar
ese espacio hasta que se actualicen, y las pestañas que sigan abiertas piden que las recargues en la página que contiene
la referencia. Puedes volver a la 6.7.1 con la misma carpeta de datos: no se pierde nada, y recuperas las novedades con
la siguiente actualización. Hasta entonces vuelven también los fallos que aquí se corrigen.

### Added

- Bloques: **Mover a…**, en su menú, los lleva a otra página, y sus enlaces los siguen. Pegado en un texto, un enlace
  así se convierte en una referencia que muestra el texto del bloque.
- Editor: un cuarto nivel de título, **Convertir en** para varios bloques a la vez y **Convertir en tabla simple** para
  una base de datos.
- Bases de datos: **Aplicar una plantilla** da una plantilla a filas que ya existen, hasta 100 a la vez, y solo rellena
  las celdas vacías. Una columna de archivos puede dar a cada fila su portada.
- Bases de datos: ordena las pestañas de las vistas, dales un icono propio y oculta los filtros con un clic en
  **Filtrar**. Hay 27 monedas, y eliges la tuya predeterminada en **Mi cuenta › Idioma**.
- Busca palabras exactas entre comillas y elige tus propios atajos en **Mi cuenta › Atajos de teclado**.

### Changed

- Los ajustes y los plugins muestran un nombre y como máximo una línea corta; lo demás está detrás del **ⓘ** o en
  **Más**. Lo que sale del servidor, cuesta o no se puede deshacer sigue a la vista (docs/PLUGINS.md,
  [#123](https://github.com/mxmahmoud/whispmind/issues/123)).
- En el móvil, las opciones, las fechas y los archivos se abren desde abajo, y las filas como páginas. Las secciones de
  la barra lateral se pliegan.
- Los diagramas tienen un aspecto nuevo (Mermaid 13). Desaparecen el estilo dibujado a mano y casi todo el HTML en las
  etiquetas.
- Los agentes de IA colocan una fila nueva en su sitio en un solo paso, y un hilo de comentarios que ha resuelto uno de
  ellos lo indica.

### Fixed

- Un enlace a una página web maliciosa podía bloquear todo el servidor, igual que un calendario o un archivo hecho a
  propósito. La 6.7.1 también tiene este fallo: actualiza pronto.
- Al mover bloques a otra página ya no se pierde lo que otros escriben en ellos en ese momento, ni las vistas de una
  base de datos enlazada. Las vistas que se añaden a una base de datos enlazada en la aplicación de escritorio ya no se
  convierten en pestañas de la propia base de datos.
- Las fechas escritas con palabras se conservan cuando una columna pasa a ser de fechas, y también en los archivos CSV.
  Antes de un cambio de tipo ves cuántos valores borraría.
- Agentes de IA: reescribir una sección ya no borra la siguiente cuando bajo el título de esta hay bloques con sangría.

## [6.7.1] - 2027-01-02

Antes de actualizar, haz como siempre una copia de seguridad de la carpeta de datos; después, recarga todas las pestañas
abiertas.

### Fixed

- Chat de voz: cuando apagas el micrófono justo después de hablar, lo que has dicho recibe respuesta
  ([#119](https://github.com/mxmahmoud/whispmind/issues/119)).

## [6.7.0] - 2027-01-01

Whispmind 6.7.0 trata de un chat de voz que responde antes y que puedes interrumpir hablando, y de los agentes de IA
que conectas por MCP. Con un servicio de voz oyes la respuesta alrededor de un segundo antes. Los agentes reciben una
lista de herramientas de menos de la mitad de largo, y tú eliges qué grupos de herramientas. Cambian muchas filas en un
solo paso y pueden deshacerlo, importan y exportan archivos CSV, repiten plantillas según un calendario y activan los
subelementos. Donde tu cliente lo permite, la página la eliges tú, y antes de algo que no se puede deshacer, Whispmind
te pregunta a ti y no al modelo. El servidor habla la versión actual del protocolo, 2026-07-28, y las anteriores como
hasta ahora. Tres fallos que también tiene la 6.6.0 están corregidos y son un motivo para actualizar pronto: están los
primeros en «Corregido». El número 6.7.0 es propio de Whispmind, para una versión con novedades más grandes: la última
versión de Nootion que incluye sigue siendo la 6.4.0.

Qué saber antes de actualizar: haz una copia de seguridad de la carpeta de datos, como antes de cada actualización.
Tres pequeñas migraciones, de la 0097 a la 0099, tardan un momento. Añaden columnas a los tokens de API y a las
direcciones de descarga, y no cambian nada en los tokens que ya hay. Nadie tiene que volver a iniciar sesión, y las
aplicaciones conectadas siguen conectadas, conservan todas sus herramientas y reciben las nuevas. Después de
actualizar, recarga todas las pestañas abiertas. Las aplicaciones de la 6.6.0 siguen funcionando con el servidor nuevo.
En el chat de voz con un servicio de voz, lo que has dicho se envía tras 0,7 segundos de silencio, antes que hasta
ahora; si sigues hablando, al final se envía todo otra vez, y eso es una solicitud más. El primer modelo de lectura en
voz alta decide cuándo oyes algo: docs/AI_ASSISTANT.md tiene los tiempos. Una aplicación que conectes a partir de
ahora, y un nuevo token de API que pueda escribir, empiezan con las herramientas de **Páginas y filas**: marca lo que
el agente necesite además. Mientras alguien conecta una aplicación que se identifica con una dirección, el servidor
carga de allí un pequeño archivo; los administradores pueden desactivarlo en **Administración › Seguridad**.

Si usas scripts o agentes de IA: por MCP, `search` responde `{ "results": [...] }` en lugar de una simple lista, y
todas las respuestas son JSON en una sola línea. `read_page` da como máximo 100 000 caracteres a la vez, salvo que
`maxChars` pida más, y `list_pages` responde por partes si un espacio tiene más de 1000 páginas. `search` sin palabras
y sin filtros da lo último que ha cambiado, cuando antes no encontraba nada. Un rechazo ya no empieza por «MCP error
-32602», y un mensaje mal formado recibe otros códigos de error. La lista de herramientas solo nombra los ajustes
grandes; `describe_format` los da enteros. En el Markdown de una página, una fecha se lee
`[2027-01-08 09:00](date:2027-01-08T09:00)`, también por la API; lo que escribas con esa forma se convierte en una
fecha, y los textos leídos antes se siguen reconociendo. Antes de algo que no se puede deshacer, un cliente de la
versión 2026-07-28 del protocolo que pueda mostrar preguntas consulta ahora a la persona, cuando antes bastaba
`confirm`. Lo que se ejecuta sin que nadie mire se rechaza ahí: activa **Trabaja sin mí** para su conexión, en **Mi
cuenta › Tokens de API › Cambiar las herramientas**. Tres cosas que antes pasaban sin `confirm: true` ahora lo
necesitan: recuperar una columna convertida cuando se han cambiado filas desde entonces (también por la API), eliminar
una columna que una conversión dejó vacía y eliminar una columna o una opción que solo conservan filas de la papelera.
Los clientes con una lista de páginas para elegir cargan, nada más conectarse, los títulos de las últimas modificadas
(docs/MCP.md).

También para scripts: en el archivo CSV de una base de datos, un texto que parece una fórmula lleva delante un `'`, que
un script tiene que quitar; en JSON no lo hay. Con un token, la importación de un archivo CSV solo encuentra personas
en los espacios a los que llega el token. Deja fuera un día que no existe, y responde `400 too_many_options` cuando una
columna recibiría más de 5000 opciones nuevas. `POST /api/databases/:id/rows/match` devuelve los valores de `patch` con
los nombres con los que se enviaron (docs/API.md).

Se puede volver a la 6.6.0, y no necesitas esa copia para ello. Los agentes pierden allí las herramientas nuevas, y una
conexión con solo algunos grupos de herramientas los tiene todos. No se pregunta a nadie antes de lo que no se puede
deshacer, las fechas en Markdown vuelven a ser texto normal, y también vuelven los tres fallos que están los primeros
en «Corregido». Recarga entonces todas las pestañas abiertas.

### Added

- Chat de voz: interrumpe al asistente hablando. Activa **Interrumpir hablando** en la parte inferior de la ventana de
  voz y empieza a hablar sin más: se calla y te escucha. Después de un ruido, una tos o un «vale», sigue leyendo desde
  el principio de la frase. **Probar** dice si tu dispositivo te oye mientras él habla, y qué hacer si no. Al principio
  está desactivado, se ajusta en cada dispositivo y necesita un servicio de voz que escuche; con el reconocimiento de
  voz de un navegador o de un teléfono, se interrumpe con un toque (docs/AI_ASSISTANT.md,
  [#81](https://github.com/mxmahmoud/whispmind/issues/81)).
- Administración › Plugins › Asistente de IA: **Probar el servicio de voz** dice cuándo llegaron las primeras palabras,
  y no solo cuándo llegó todo, para que puedas poner primero el modelo más rápido (docs/AI_ASSISTANT.md).
- MCP: antes de algo que no se puede deshacer, Whispmind te pregunta a ti y no al modelo, si tu cliente puede mostrar
  una pregunta: «¿Eliminar la columna «Teléfono» de «Huéspedes» con 312 valores? No se puede deshacer.» Lo mismo vale
  para opciones que usan las filas, los vínculos de los subelementos, vistas, rutinas, archivos adjuntos, una página
  que pasa a otro espacio y una reescritura que haría perder gráficos o archivos. Solo tu sí lo pone en marcha. Para lo
  que se ejecuta sin que nadie mire está **Trabaja sin mí**, en **Mi cuenta › Tokens de API › Cambiar las
  herramientas**. Es una ayuda y no un bloqueo: lo que te protege son los espacios que eliges y **Solo lectura**
  (docs/MCP.md, [#109](https://github.com/mxmahmoud/whispmind/issues/109)).
- MCP: eliges qué grupos de herramientas recibe un agente, al permitir una aplicación y con un nuevo token de API:
  **Páginas y filas**, **Crear bases de datos**, **Paneles**, **Rutinas**, **Operaciones en bloque e intercambio**. Con
  menos herramientas, un agente es más rápido y se equivoca menos. Las conexiones nuevas que pueden escribir empiezan
  con el primer grupo, y las que ya hay los conservan todos. Puedes cambiarlo cuando quieras en **Mi cuenta › Tokens de
  API**. Tampoco esto es un bloqueo: a través de la API, un token puede hacer todo lo que permiten sus espacios y su
  acceso (docs/MCP.md, [#101](https://github.com/mxmahmoud/whispmind/issues/101)).
- MCP: «quita los 60 pedidos cancelados» y «pon estas 40 como hechas» son un solo paso cada una. `trash_page` y
  `restore_from_trash` aceptan hasta 100 páginas o filas, y `add_database_rows` y `update_database_rows` hasta 100
  filas sin más preparación. Más de diez no van a la papelera hasta que se confirma, y la respuesta las nombra
  (docs/MCP.md, [#102](https://github.com/mxmahmoud/whispmind/issues/102)).
- MCP: al cambiar celdas, la respuesta dice lo que contenían antes, así que «deshaz eso» funciona. Lo que alguien haya
  cambiado desde entonces se deja como está (docs/MCP.md, [#102](https://github.com/mxmahmoud/whispmind/issues/102)).
- MCP: `import_database` añade también las filas de un archivo CSV, como un extracto bancario, a una base de datos que
  ya existe. Se puede probar antes, pasa por alto las líneas que hay encima de los encabezados, dice qué se dejó fuera,
  y solo añade columnas y opciones si se le pide. `create_database_export` da una base de datos, o una de sus vistas,
  también como CSV o JSON, con las fórmulas calculadas: por ejemplo, las facturas abiertas para una hoja de cálculo
  (docs/MCP.md, [#104](https://github.com/mxmahmoud/whispmind/issues/104)).
- MCP: una fecha se puede escribir en Markdown, `[vie 8 ene](date:2027-01-08)`. Una tarea con ella queda prevista para
  ese día y aparece en **Tareas**. Las personas nombradas en Markdown siguen siendo texto normal y no reciben ningún
  aviso (docs/MCP.md, [#103](https://github.com/mxmahmoud/whispmind/issues/103)).
- MCP: `set_template_schedule` crea una y otra vez una página o una fila a partir de una plantilla, por ejemplo cada
  lunes a las 8, y dice cuándo será la próxima. Cuando sustituye una programación o le pone fin, la respuesta da la
  anterior en `previous`. A quien revoca un token se le dice que las rutinas y las plantillas que se repiten
  configuradas con él siguen en marcha (docs/MCP.md, [#105](https://github.com/mxmahmoud/whispmind/issues/105)).
- MCP: `set_database_structure` activa y desactiva los subelementos y las dependencias de una base de datos. Al
  desactivarlos se borran sus vínculos, lo que hay que confirmar (docs/MCP.md,
  [#106](https://github.com/mxmahmoud/whispmind/issues/106)).
- MCP: la página la eliges tú, con `@` en Claude Code: una de las últimas modificadas, o cualquier otra por las
  palabras de su título. Y hay cuatro comandos para lo que se pide a menudo: planificar mi día, repasar mi semana,
  ordenar mi bandeja de entrada, hacer una tabla con esto. No cambian nada antes de que estés de acuerdo, y el agente
  responde en el idioma de tu cuenta (docs/MCP.md, [#107](https://github.com/mxmahmoud/whispmind/issues/107)).
- MCP: los agentes leen las páginas largas por partes: solo los títulos, lo que hay debajo de uno de ellos o una
  cantidad de caracteres cada vez. Listan lo que hay debajo de una página, como las notas de tu bandeja de entrada, y
  siguen más allá de 50 resultados de búsqueda (docs/MCP.md, [#94](https://github.com/mxmahmoud/whispmind/issues/94)).
- MCP: `describe_format` le dice a un agente todo lo que se puede ajustar en vistas, widgets, columnas y rutinas, y
  cómo escribir los bloques que Markdown no sabe expresar: columnas, una cuenta atrás, un seguimiento de hábitos, un
  botón con formulario (docs/MCP.md, [#93](https://github.com/mxmahmoud/whispmind/issues/93)).
- MCP: la investigación profunda y el conocimiento de empresa de ChatGPT encuentran las dos herramientas que exigen,
  `search` y `fetch`. Doce herramientas dan también sus respuestas como objetos y dicen qué contienen, para programas y
  agentes propios (docs/MCP.md, [#108](https://github.com/mxmahmoud/whispmind/issues/108)).
- MCP: el servidor habla la versión actual del protocolo, 2026-07-28. Los clientes de versiones anteriores se atienden
  en la misma dirección, como hasta ahora (docs/MCP.md, [#100](https://github.com/mxmahmoud/whispmind/issues/100)).
- MCP: una aplicación puede identificarse con una dirección en lugar de registrarse. Una conexión así no se puede
  olvidar: tras una larga pausa, la aplicación vuelve a preguntar, sin que tengas que quitarla y añadirla de nuevo. La
  página donde la permites muestra el host de esa dirección y te avisa cuando el acceso va a un programa de tu propio
  ordenador. El host aparece también junto al nombre de la aplicación en **Mi cuenta › Tokens de API**. El servidor
  solo carga el pequeño archivo de esa dirección para personas que han iniciado sesión, nunca desde una dirección
  privada, y no envía nada sobre ti ni sobre tus páginas. El interruptor está en Administración › Seguridad, activado
  de forma predeterminada: **Permitir que las aplicaciones y los agentes se identifiquen con una dirección**.
  Desactivado, las aplicaciones se registran como antes (docs/MCP.md,
  [#110](https://github.com/mxmahmoud/whispmind/issues/110)).
- **Mi cuenta › Agentes de IA (MCP)** tiene los pasos para Claude, ChatGPT, Gemini, Claude Code, Codex, Gemini CLI, VS
  Code y Cursor, con lo que hay que escribir listo para copiar. La guía dice qué necesita cada uno y qué no funciona, y
  qué no puede hacer un agente y por qué (docs/MCP.md, [#99](https://github.com/mxmahmoud/whispmind/issues/99)).
- API: `section` y `headings` para `GET /api/pages/:id/content`, `dates=true` para `GET /api/workspaces/:id/pages`,
  `offset` para `GET /api/search`, `previous=true` y `expectedRevision` al cambiar una fila, las programaciones de
  todas las plantillas en `GET /api/pages/recurrences`, y más para importar y exportar archivos CSV (docs/API.md,
  [#94](https://github.com/mxmahmoud/whispmind/issues/94), [#102](https://github.com/mxmahmoud/whispmind/issues/102),
  [#104](https://github.com/mxmahmoud/whispmind/issues/104),
  [#105](https://github.com/mxmahmoud/whispmind/issues/105)).
- API: con `?guard=removal`, eliminar una vista, una rutina o un archivo adjunto, combinar opciones y mover una página
  a otro espacio responden `409`, con nombres y cifras, hasta que se añade `&confirm=true` (docs/API.md,
  [#109](https://github.com/mxmahmoud/whispmind/issues/109)).
- Para plugins: `reuse` en `net.request` conserva la conexión durante un minuto para la siguiente solicitud al mismo
  lugar (docs/PLUGINS.md).

### Changed

- Chat de voz: con un servicio de voz, la respuesta se oye alrededor de un segundo antes. Lo que has dicho se entiende
  ya durante tu pausa, y el sonido se reproduce mientras llega (docs/AI_ASSISTANT.md).
- Chat de voz: con el reconocimiento de voz del navegador, la respuesta llega hasta medio segundo antes: la pausa
  cuenta desde tu última palabra.
- Chat de voz: las frases cortas que se repiten una y otra vez, como «Hecho. Di «deshacer» para dar marcha atrás.», se
  piden al servicio de voz una sola vez cada diez minutos y se oyen antes (docs/AI_ASSISTANT.md).
- Chat de voz: cuando el servicio de voz llega a su límite por minuto, la ventana dice en pocas palabras que mientras
  tanto lee una voz del dispositivo.
- Asistente de IA: el servidor conserva durante un minuto sus conexiones con el servicio de IA y los servicios de voz,
  así que una pregunta que sigue a otra se responde un poco antes.
- MCP: lo que un agente recibe antes de tu primera palabra ocupa menos de la mitad que antes, y alrededor de una quinta
  parte en una conexión nueva. Ayuda sobre todo donde un cliente carga la lista entera de herramientas, como los
  editores y los modelos locales (docs/MCP.md, [#93](https://github.com/mxmahmoud/whispmind/issues/93),
  [#101](https://github.com/mxmahmoud/whispmind/issues/101)).
- MCP: en Claude Code, nueve herramientas de cada día se cargan desde el principio. Para evitarlo, pon
  `"alwaysLoad": false` para este servidor en su configuración (docs/MCP.md,
  [#93](https://github.com/mxmahmoud/whispmind/issues/93)).
- MCP: `search` responde `{ "results": [...] }` en lugar de una simple lista, y con `nextOffset` mientras pueda haber
  más. Todas las respuestas son JSON en una sola línea (docs/MCP.md,
  [#94](https://github.com/mxmahmoud/whispmind/issues/94), [#108](https://github.com/mxmahmoud/whispmind/issues/108)).
- MCP: `search` sin palabras y sin filtros da lo último que ha cambiado. Hasta ahora no encontraba nada.
- MCP: `read_page` da como máximo 100 000 caracteres a la vez, salvo que `maxChars` pida más, y dice por dónde seguir.
  `list_pages` responde por partes si un espacio tiene más de 1000 páginas (docs/MCP.md,
  [#94](https://github.com/mxmahmoud/whispmind/issues/94)).
- MCP: `read_page` nombra en `inTrash` las páginas enlazadas que están en la papelera, así que una bandeja de entrada
  ya ordenada no parece que siga llena. Por la API sirve `trash=true` en `GET /api/pages/:id/content` (docs/API.md).
- MCP: «adjunta este PDF y dime qué pone» funciona de una vez. `read_attachment` espera hasta 8 segundos a un archivo
  que el servidor está leyendo en ese momento.
- MCP y API: una fecha en el Markdown de una página se lee `[2027-01-08 09:00](date:2027-01-08T09:00)`, donde antes era
  texto normal. En los archivos que exportas lo sigue siendo (docs/MCP.md, docs/API.md,
  [#103](https://github.com/mxmahmoud/whispmind/issues/103)).
- MCP: un cliente de la nueva versión del protocolo puede guardar la lista de herramientas durante cinco minutos. Un
  mensaje mal formado recibe otros códigos de error que antes, el texto de un rechazo ya no empieza por «MCP error
  -32602», y la entrada `execution` ha desaparecido de la lista de herramientas, pues solo decía lo que se da por
  sentado (docs/MCP.md, [#100](https://github.com/mxmahmoud/whispmind/issues/100)).
- Bases de datos: la importación de un archivo CSV solo encuentra personas entre las que conoces. Los importes pueden
  estar escritos como 1.234,56 y los días como 31.12.26 ([#104](https://github.com/mxmahmoud/whispmind/issues/104)).
- Para scripts: `POST /api/databases/:id/rows/match` devuelve los valores de `patch` con los nombres con los que se
  enviaron (docs/API.md, [#102](https://github.com/mxmahmoud/whispmind/issues/102)).

### Fixed

- Bases de datos: un texto que empieza como una fórmula quedaba tal cual en un archivo CSV exportado, también al
  exportar una página o un espacio. Una hoja de cálculo calcula ese texto al abrir el archivo, aunque lo haya escrito
  un desconocido como respuesta a un formulario público, y podría enviar a otra persona lo que contiene el archivo.
  Ahora lleva delante un `'`, que una importación vuelve a quitar; los números y los teléfonos quedan como están. La
  6.6.0 y las versiones anteriores tienen este fallo: hasta que actualices, revisa un archivo así como texto antes de
  abrirlo en una hoja de cálculo ([#104](https://github.com/mxmahmoud/whispmind/issues/104)).
- Importación: un archivo CSV hecho a propósito, con una serie larguísima de espacios en una columna de fechas, podía
  tener ocupado el servidor durante horas, de modo que nadie podía trabajar con él. Podía hacerlo cualquiera que pueda
  importar un archivo. La 6.6.0 y las versiones anteriores también tienen este fallo
  ([#104](https://github.com/mxmahmoud/whispmind/issues/104)).
- Importación: un archivo CSV con cientos de miles de opciones distintas podía tumbar un servidor pequeño. Podía
  hacerlo cualquiera que pueda importar un archivo. Ahora una columna recibe de un mismo archivo 5000 opciones nuevas
  como máximo, y un archivo con más se rechaza. La 6.6.0 y las versiones anteriores también tienen este fallo
  ([#104](https://github.com/mxmahmoud/whispmind/issues/104)).
- Asistente: cuando una columna da a las filas nuevas el día en que se añaden, las filas que añade el asistente reciben
  el día del lugar donde estás, y no el del servidor. Los agentes pueden indicar el día
  ([#116](https://github.com/mxmahmoud/whispmind/issues/116)).
- Asistente: cuando decía en árabe que había apuntado algo, o en cualquier idioma que había cambiado una fecha, y no se
  había cambiado nada, la aplicación no se daba cuenta. Ahora se le pide el cambio una vez más, o la aplicación dice lo
  que es cierto ([#75](https://github.com/mxmahmoud/whispmind/issues/75)).
- Asistente: cuando preguntabas en un chat largo si se había apuntado algo de mucho antes, la aplicación ponía en duda
  un «sí» que era correcto. Ahora revisa todos los cambios del chat
  ([#75](https://github.com/mxmahmoud/whispmind/issues/75)).
- Chat de voz: una pulsación ya no descarta lo que estás diciendo mientras la conversación está ocupada en otra
  ventana.
- Chat de voz y comando de voz: «[Música]» y cosas parecidas, que un servicio de voz puede escribir ante una canción o
  un ruido, ya no cuentan como palabras tuyas.
- Chat de voz: con el idioma en **Automático**, las frases de la aplicación, como «No se ha cambiado nada», se dicen en
  el idioma en que hablas ([#82](https://github.com/mxmahmoud/whispmind/issues/82)).
- Chat de voz y comando de voz: después de un silencio ya no se corta a veces el principio de la primera palabra.
- Bases de datos: un día que no existe, como el 31.02.2027, se guardaba como fecha al importar un archivo CSV o al
  convertir una columna de texto en una de fechas. Ahora se deja fuera
  ([#104](https://github.com/mxmahmoud/whispmind/issues/104)).
- Bases de datos: un archivo CSV de Excel en Windows o de un banco conserva sus acentos y diéresis al importarlo en la
  aplicación. Hasta ahora, cada una de esas letras se convertía para siempre en un �
  ([#104](https://github.com/mxmahmoud/whispmind/issues/104)).
- Bases de datos: en un archivo CSV con puntos y comas, solo los números reciben una coma. Un texto como el número de
  versión 1.10 salía como 1,10 ([#104](https://github.com/mxmahmoud/whispmind/issues/104)).
- Bases de datos: las filas de la papelera conservaban una opción que se había combinado con otra, y volvían con una
  celda vacía. Ahora reciben la otra opción.
- MCP: al recuperar una columna convertida se perdía lo que alguien había cambiado en ella desde entonces, también por
  la API, y al eliminar una que la conversión había dejado vacía se perdía lo que aún se podía recuperar. No se avisaba
  de ninguna de las dos cosas. Ahora un agente sabe cuántas filas pierden algo, y tiene que confirmarlo (docs/MCP.md,
  [#109](https://github.com/mxmahmoud/whispmind/issues/109)).
- MCP: antes de que una columna o sus opciones desaparezcan para siempre, cuentan también los valores de las filas de
  la papelera, pues esas filas pueden volver. Hasta ahora se perdían sin avisar (docs/MCP.md,
  [#109](https://github.com/mxmahmoud/whispmind/issues/109)).
- MCP: cuando un agente se equivoca en un ajuste, el rechazo lo nombra. También nombra los atributos que un bloque no
  tiene; antes se aceptaban sin decir nada ([#93](https://github.com/mxmahmoud/whispmind/issues/93)).
- MCP: un título que contiene una fecha se puede leer y reescribir por su texto
  ([#94](https://github.com/mxmahmoud/whispmind/issues/94)).
- MCP: los rechazos sobre programaciones, zonas horarias e importaciones están en inglés como todos los demás, y no en
  el idioma de la persona ([#105](https://github.com/mxmahmoud/whispmind/issues/105)).
- MCP: una dirección de descarga pedida por un agente no llega más allá que su conexión, y termina con ella
  ([#104](https://github.com/mxmahmoud/whispmind/issues/104)).
- MCP: una importación que solo se probó ya no aparece en la lista de lo que cambiaron las aplicaciones y los agentes
  ([#104](https://github.com/mxmahmoud/whispmind/issues/104)).
- Plantillas: la programación de una plantilla solo nombra la página en la que se crean las nuevas a las personas y
  conexiones que pueden leer esa página ([#105](https://github.com/mxmahmoud/whispmind/issues/105)).
- Aplicaciones que inician sesión: el nombre que una aplicación se da a sí misma se muestra sin signos invisibles ni
  signos que invierten el sentido del texto ([#110](https://github.com/mxmahmoud/whispmind/issues/110)).
- Aplicaciones que inician sesión: cuando no se puede permitir una aplicación, la página dice por qué, si hay algo más
  que decir que la solicitud no es válida ([#110](https://github.com/mxmahmoud/whispmind/issues/110)).
- El registro del servidor ya no contiene las palabras que alguien busca.
- Dependencias: zbus 6.12.0 y 5.19.3 en la aplicación de escritorio para Linux, por RUSTSEC-2026-0752. El propio código
  de la aplicación no hace lo que ese fallo necesita.

## [6.6.0] - 2027-01-01

Whispmind 6.6.0 trata de un asistente que recuerda adónde van tus notas y dice solo lo que es cierto. Las notas que das
una tras otra van a la misma página, con la forma que tiene, y ninguna se escribe dos veces. «Hecho» significa hecho,
una sugerencia corregida ocupa el lugar de la anterior, y para lo que solo añade algo basta con decir «Aplicar». Las
aplicaciones y los agentes de IA que conectas por MCP te ayudan en el día a día: marcan tareas, leen archivos adjuntos,
responden a comentarios, te recuerdan cosas y encargan una tarea a alguien por su nombre. El chat de voz puede
consultar varios modelos de voz uno tras otro y reconocer por sí solo qué idioma hablas. Las explicaciones más largas
están detrás de un pequeño ⓘ, y el botón de la barra lateral está siempre a la vista. El número 6.6.0 es propio de
Whispmind, para una versión con novedades más grandes: la última versión de Nootion que incluye sigue siendo la 6.4.0.

Qué saber antes de actualizar: haz una copia de seguridad de la carpeta de datos, como antes de cada actualización.
Tres pequeñas migraciones, de la 0094 a la 0096, tardan un momento. Nadie tiene que volver a iniciar sesión, y las
aplicaciones conectadas siguen conectadas. Después de actualizar, recarga todas las pestañas abiertas. Las aplicaciones
de la 6.5.0 siguen funcionando con el servidor nuevo; la aplicación de Android transmite los nombres y las palabras
para el reconocimiento de voz a partir de la versión 6.6.0 de la aplicación. Un servicio de voz con un solo modelo
sigue funcionando tal como está configurado. Lo nuevo: mientras el servicio no responde, lo sustituye el reconocimiento
de voz del navegador o del dispositivo, si **Usar el reconocimiento de voz del navegador o del dispositivo** está
activado. Su fabricante puede procesar entonces lo que se dice; a cada persona se le avisa antes del primer uso. Con un
servicio como OpenRouter, lo que se dice y las respuestas que se leen en voz alta van a ese servicio, y de ahí al
proveedor del modelo. Los ajustes del asistente de IA están en otro orden, bajo títulos. El asistente recibe más que
antes de una conversación larga, así que cada pregunta envía allí hasta un tercio más al servicio de IA. Las
aplicaciones y los agentes que ya están conectados reciben las herramientas nuevas con la actualización, dentro de los
espacios que les diste: también los que solo pueden leer ven allí tus tareas, tus recordatorios y el texto de los
archivos adjuntos. **Mi cuenta › Tokens de API** muestra lo que cambia cada uno, y es donde puedes desconectarlos.

Si usas scripts o agentes de IA: una herramienta del servidor MCP rechaza un argumento que no conoce, cuando antes lo
pasaba por alto, así que un cliente que envía argumentos de más tiene que dejar de hacerlo. `search` rechaza un espacio
o una base de datos que no existe o que está fuera de su alcance, donde antes no encontraba nada. Un filtro que no se
puede aplicar lo rechazan `query_database`, `aggregate_database` y `POST /api/databases/:id/query`, cuando antes
volvían todas las filas. `download_attachment` da 64 KiB de una vez en lugar de 256 cuando no se indica `length`. Hay
más herramientas marcadas porque sobrescriben algo, y puede que tu cliente te pregunte más a menudo. Una aplicación que
conectes a partir de ahora empieza con **Solo lectura**: elige **Lectura y escritura** al permitirla si tiene que
escribir. Un token escribe o cambia como máximo 20 comentarios por minuto, respuestas incluidas, y una dirección de
subida termina cuando se revoca su token. En los plugins, una respuesta de `ai.quick` puede contener 30 cambios en
lugar de 10 (docs/MCP.md, docs/API.md, docs/PLUGINS.md).

Se puede volver a la 6.5.0, y no necesitas esa copia para ello. Los agentes pierden allí las herramientas nuevas, los
comentarios ya no dicen qué aplicación los escribió, y la lista «Cambios hechos por aplicaciones» nombra los nuevos
tipos de cambios con un código, como `activity.task.check`. Si para entonces hay configurados varios modelos de voz,
deja solo uno en cada campo antes de volver: la 6.5.0 los toma por un único nombre. Recarga entonces todas las pestañas
abiertas.

### Added

- Asistente: las notas van a la página a la que fueron las anteriores de la conversación, también cuando no la vuelves
  a nombrar y pidas lo que pidas entretanto. Toman la forma de la página: un elemento en una lista de viñetas, una
  casilla entre otras casillas, el número siguiente, y ningún título que no hayas pedido (docs/AI_ASSISTANT.md,
  [#73](https://github.com/mxmahmoud/whispmind/issues/73)).
- Asistente: una línea que ya está en la lista del final de la página, o que ha añadido esta conversación, no se añade
  por segunda vez. La respuesta la nombra, también en el chat de voz; «añádela de todos modos» la añade. Lo que está
  marcado como hecho, o está bajo otro día, se añade de nuevo
  ([#73](https://github.com/mxmahmoud/whispmind/issues/73)).
- Asistente: di o escribe «Aplicar», y lo que espera bajo la última respuesta se hace enseguida, sin preguntar al
  modelo. Tiene que ser el mensaje entero, en cualquiera de los idiomas de la aplicación. Basta para lo que solo añade
  algo, no lo pueden leer otras personas y no se basa en nada de fuera. Para todo lo demás, la aplicación dice por qué
  hace falta que pulses el botón (docs/AI_ASSISTANT.md, [#80](https://github.com/mxmahmoud/whispmind/issues/80)).
- Asistente: cuando has aplicado con una palabra la última sugerencia y siguen pendientes otras de antes, la aplicación
  dice cuántas: «Se ha hecho un cambio. Quedan otros 3 cambios pendientes.» La voz pregunta si los hace también, y
  basta con un «sí»; en el campo de texto, escribe «Aplicar» otra vez. Cuando una respuesta solo dice que algo ya
  espera más arriba, «Aplicar» se refiere a eso, si la respuesta ha nombrado todo lo que hay en la tarjeta. «Deshazlo»
  deshace lo que has aplicado así, y nada más (docs/AI_ASSISTANT.md,
  [#80](https://github.com/mxmahmoud/whispmind/issues/80)).
- Chat de voz: cuando espera un cambio sugerido y basta con una palabra, la voz pregunta «¿Lo hago así?», y un «sí» lo
  hace. Si hay varios, dice cada vez cuántos son. «Deshacer» da marcha atrás
  ([#80](https://github.com/mxmahmoud/whispmind/issues/80)).
- Asistente: una sugerencia más reciente cierra la pendiente a la que sustituye, que entonces dice «Sustituido por una
  sugerencia más reciente». Lo que se hace enseguida de una lista que espera sale de esa lista, y también las celdas de
  una fila que escribe una sugerencia más reciente: una pulsación posterior no trae de vuelta ningún valor anterior.
  Una sugerencia para la que se ha leído algo de fuera no cierra ninguna que se base solo en tus propias palabras;
  entonces quedan las dos ([#74](https://github.com/mxmahmoud/whispmind/issues/74)).
- Asistente: una respuesta admite hasta 30 cambios en lugar de 10. El chat muestra cuántos lleva escritos, y la línea
  de debajo dice por separado cuántos sobraban y cuántos no se podían utilizar
  ([#76](https://github.com/mxmahmoud/whispmind/issues/76)).
- Asistente: cuando una respuesta se interrumpe, los cambios que llegaron enteros se conservan y esperan tu
  confirmación, y la respuesta dice que pueden faltar otros. «Y el resto» trae solo esos, y un único «Aplicar» o «sí»
  vale entonces para las dos partes ([#76](https://github.com/mxmahmoud/whispmind/issues/76)).
- Chat de voz: el asistente sabe que tus palabras se han oído y no se han escrito. Si una palabra no tiene sentido, la
  toma por el nombre que suena parecido, y dice cómo ha entendido uno poco común
  ([#79](https://github.com/mxmahmoud/whispmind/issues/79)).
- Administración › Plugins › Asistente de IA: nombres y palabras que el reconocimiento de voz debe conocer. Van con
  cada grabación al servicio de voz y, en la aplicación de Android, al reconocimiento del dispositivo, a partir de
  Android 13 (docs/AI_ASSISTANT.md, [#79](https://github.com/mxmahmoud/whispmind/issues/79)).
- Administración › Plugins › Asistente de IA: varios modelos de voz, uno tras otro. «Servicio de voz: modelo que
  entiende el habla» y «Lectura en voz alta: modelo» admiten hasta cinco nombres, separados por comas, y se consulta el
  modelo siguiente cuando el anterior falla o tarda demasiado. «Mostrar los modelos del servicio» los enumera, en
  OpenRouter primero los gratuitos, y debajo del campo se indica cuál ha fallado y por qué (docs/AI_ASSISTANT.md,
  [#82](https://github.com/mxmahmoud/whispmind/issues/82)).
- Chat de voz y comando de voz: «Automático» en «Escucha en:», donde escucha un servicio de voz. Habla alternando
  alemán, árabe o turco, y la voz te sigue; un «sí» cuenta en el idioma que se ha oído (docs/AI_ASSISTANT.md,
  [#82](https://github.com/mxmahmoud/whispmind/issues/82)).
- MCP: las aplicaciones y los agentes pueden decir qué queda por hacer y marcarlo. `list_todos` tiene las tareas de
  todas las páginas y tus recordatorios, por fecha; `check_todo` marca varias a la vez y deja el resto de sus listas
  como está. Una que se repite recibe su próximo día, como en la aplicación (docs/MCP.md,
  [#90](https://github.com/mxmahmoud/whispmind/issues/90)).
- MCP: pueden leer archivos adjuntos. `read_attachment` da el texto de un PDF, de un documento escaneado o de un
  archivo de texto por partes, y muestra al modelo una imagen de hasta 700 KiB (docs/MCP.md,
  [#91](https://github.com/mxmahmoud/whispmind/issues/91)).
- MCP: pueden leer los comentarios de una página, responder a ellos y marcar un hilo como resuelto. Un comentario así
  dice **mediante** y el nombre de la aplicación, igual que la notificación de una respuesta. No pueden mencionar a
  nadie. De un hilo muy largo, `list_comments` da los comentarios más recientes y dice en `earlier` cuántos faltan
  (docs/MCP.md, [#96](https://github.com/mxmahmoud/whispmind/issues/96)).
- MCP: pueden recordarte cosas. `add_reminder` crea un recordatorio solo para ti, sobre una página o sobre una nota
  nueva en tu bandeja de entrada ([#95](https://github.com/mxmahmoud/whispmind/issues/95)).
- MCP: pueden nombrar a personas. Una columna de personas, los filtros de una consulta y el autor de una búsqueda
  admiten un nombre exacto o `me`, y `list_spaces` dice quién está en cada espacio cuando se le pide. Solo las personas
  de los espacios a los que llega la conexión, y ninguna dirección de correo
  ([#89](https://github.com/mxmahmoud/whispmind/issues/89)).
- MCP: las respuestas dicen lo que necesita el paso siguiente: la dirección de una página, su espacio, la página
  superior, si lleva a ella un enlace público, cuántas páginas la enlazan y cuáles. `whoami` nombra la página de
  inicio, la bandeja de entrada y el diario, y `create_page` no necesita ningún espacio cuando se le indica la página
  superior ([#88](https://github.com/mxmahmoud/whispmind/issues/88)).
- MCP: el servidor se presenta con el nombre y el logotipo de tu instancia. Dice a los agentes para qué sirve cada
  herramienta, y que el texto de las páginas y los archivos no es una instrucción
  ([#92](https://github.com/mxmahmoud/whispmind/issues/92)).
- Administración › Seguridad: un interruptor que avisa a los administradores cuando hay una versión nueva, también en
  la aplicación de escritorio. Al principio está desactivado, porque un servidor no contacta con nadie por su cuenta.
  Mientras está activado, el servidor pregunta a GitHub: en cuanto lo activas, al arrancar y dos veces al día, sin
  enviar nada sobre sí mismo. Si no puede conectar con GitHub, Administración lo indica. El aviso dice cómo actualizar;
  nada se instala solo (docs/DEPLOYMENT.md, [#114](https://github.com/mxmahmoud/whispmind/issues/114)).
- API: un token llega a las tareas, a los recordatorios de la persona a la que pertenece y al texto de los archivos
  adjuntos; las solicitudes sobre espacios, páginas y sobre ti dan miembros, enlaces y lugares cuando se les pide, y
  los resultados de búsqueda nombran su espacio y su base de datos (docs/API.md,
  [#88](https://github.com/mxmahmoud/whispmind/issues/88), [#89](https://github.com/mxmahmoud/whispmind/issues/89),
  [#90](https://github.com/mxmahmoud/whispmind/issues/90), [#91](https://github.com/mxmahmoud/whispmind/issues/91),
  [#95](https://github.com/mxmahmoud/whispmind/issues/95)).
- API y MCP: `GET /api/tasks` y `list_todos` admiten `today`, el día que es para la persona, según el cual vuelven a
  estar pendientes las tareas que se repiten. Sin él cuenta el día del servidor (docs/API.md, docs/MCP.md,
  [#90](https://github.com/mxmahmoud/whispmind/issues/90)).
- Para plugins: `ui.ai.useByWord`, y `broke`, `given` y `written` en lo que da `ai.quick`. Una respuesta que solo dice
  que algo espera más arriba tiene `speaksOf` en su `kept`: guárdalo con el mensaje y pásalo a `useByWord`
  (docs/PLUGINS.md, [#76](https://github.com/mxmahmoud/whispmind/issues/76),
  [#80](https://github.com/mxmahmoud/whispmind/issues/80)).
- Para plugins: dos campos nuevos de un ajuste. `notice` contiene lo que queda siempre a la vista; con él, de una
  `help` larga solo se muestra la primera frase, y el resto está detrás del signo de ayuda. Sin él, `help` se muestra
  entera, como antes. `section` es un título encima de ese ajuste y de los siguientes (docs/PLUGINS.md,
  [#83](https://github.com/mxmahmoud/whispmind/issues/83)).

### Changed

- Asistente: solo dice «hecho» cuando lo está. Sabe de antemano si un cambio esperará tu confirmación. Cuando afirma un
  cambio que no ha escrito, se le pide una vez más, o la aplicación dice lo que es cierto: que sigue pendiente o que no
  se ha cambiado nada. Cuando insiste en que ha apuntado algo que no está entre los cambios de la conversación, la
  aplicación también lo dice. En el chat de voz, una afirmación falsa se omite, y solo se dice lo que es cierto
  ([#75](https://github.com/mxmahmoud/whispmind/issues/75)).
- Asistente: conoce todos los cambios de la conversación, los que esperan y los que están hechos, también las páginas
  nuevas, los textos añadidos y las eliminaciones ([#73](https://github.com/mxmahmoud/whispmind/issues/73),
  [#74](https://github.com/mxmahmoud/whispmind/issues/74)).
- Asistente: con una pregunta van las últimas 20 preguntas y sus respuestas en lugar de 4, 12 000 caracteres como
  máximo, igual que antes, y menos donde hay definida una ventana de contexto. De una página abierta larga recibe el
  principio y el final ([#73](https://github.com/mxmahmoud/whispmind/issues/73)).
- Asistente: una pregunta que se quedó sin respuesta permanece en la conversación, así que basta con «inténtalo otra
  vez» ([#75](https://github.com/mxmahmoud/whispmind/issues/75)).
- Asistente: una página de notas que cuenta como contenido externo recibe más notas también cuando no está abierta, y
  sin que se lea ([#73](https://github.com/mxmahmoud/whispmind/issues/73)).
- Asistente: una nota solo cuenta como referida a una página o fila de fuera, con un título de tres palabras como
  máximo, cuando las contiene todas. Antes bastaban dos palabras en común con un titular que había traído una rutina
  para que esperara tu confirmación ([#80](https://github.com/mxmahmoud/whispmind/issues/80)).
- Asistente: una lista de cambios dice por qué no hay nada marcado en ella, también mientras se te pregunta antes de
  cada cambio, y te ofrece confiar en el espacio.
- Chat de voz: las frases que esperan el final de una respuesta aparecen una debajo de otra.
- Chat de voz y comando de voz: cuando el servicio de voz necesita una breve pausa, lo que has dicho se guarda y se
  envía otra vez automáticamente. Si sigue más tiempo sin responder, escucha el reconocimiento de voz del navegador o
  del dispositivo, donde los administradores lo permiten, y lee una voz del dispositivo. También es así con un solo
  modelo (docs/AI_ASSISTANT.md, [#82](https://github.com/mxmahmoud/whispmind/issues/82)).
- MCP: una herramienta rechaza un argumento que no conoce y dice cuáles conoce, también dentro de listas y ajustes: las
  opciones de una columna, los filtros de una vista, las horas de una rutina. `search` admite `spaceId`, `databaseId`,
  `authorId` y `editedSince` como las demás herramientas; sus nombres anteriores siguen funcionando
  ([#85](https://github.com/mxmahmoud/whispmind/issues/85)).
- MCP: un rechazo dice qué sería lo correcto: las columnas que hay, las opciones de una columna, la forma de un valor.
  En las llamadas para muchas filas, cada motivo aparece una vez explicado con palabras. Los códigos de los rechazos
  siguen siendo los mismos. `search` rechaza un espacio o una base de datos que no existe o que está fuera de su
  alcance ([#86](https://github.com/mxmahmoud/whispmind/issues/86)).
- MCP y API: un filtro enviado con una consulta se rechaza cuando no se puede aplicar, y el rechazo dice qué sería lo
  correcto: un operador que la columna no tiene, un valor con otra forma («this week» en lugar de `this:week`), ningún
  valor o una opción que no existe. Antes se pasaba por alto, y volvían todas las filas, o ninguna. Los filtros de las
  vistas siguen como estaban (docs/MCP.md, docs/API.md, [#86](https://github.com/mxmahmoud/whispmind/issues/86)).
- MCP: `create_database` toma una columna de texto que se llama como el título por el título mismo, cuando antes creaba
  otra a su lado ([#86](https://github.com/mxmahmoud/whispmind/issues/86)).
- MCP: en los fragmentos de `search`, `**` rodea las palabras encontradas, en lugar de caracteres de control
  ([#88](https://github.com/mxmahmoud/whispmind/issues/88)).
- MCP: las herramientas que sobrescriben o quitan algo están marcadas como tales, incluido el cambio de las celdas de
  una fila. Puede que tu cliente te pregunte más a menudo; la mayoría permite autorizar una herramienta para siempre
  ([#87](https://github.com/mxmahmoud/whispmind/issues/87)).
- MCP: a una aplicación que conectas se le ofrece primero la lectura, y tú eliges **Lectura y escritura** si tiene que
  escribir. Las conexiones que ya hay siguen como están ([#98](https://github.com/mxmahmoud/whispmind/issues/98)).
- MCP: una conexión puede enviar 300 solicitudes por minuto al propio `/mcp` (`API_RATE_LIMIT`), contadas aparte de las
  que hacen sus herramientas ([#98](https://github.com/mxmahmoud/whispmind/issues/98)).
- MCP: `download_attachment` da 64 KiB de una vez, salvo que `length` pida más; eran 256 KiB
  ([#91](https://github.com/mxmahmoud/whispmind/issues/91)).
- Tokens de API: como máximo 20 comentarios por minuto con un mismo token, incluidas las respuestas y los cambios en
  los comentarios ([#96](https://github.com/mxmahmoud/whispmind/issues/96)).
- API y MCP: los recordatorios nuevos en fechas que un token escribe en una página o una fila como JSON del editor
  cuentan junto con los de `add_reminder`: 30 por minuto y 500 pendientes. Más allá de eso no se escribe nada
  (docs/API.md, docs/MCP.md, [#95](https://github.com/mxmahmoud/whispmind/issues/95)).
- Menciones en páginas: una persona recibe como máximo 120 notificaciones por hora por menciones de un mismo autor,
  además del límite de 30 cada vez que se guarda. Todas las menciones quedan en sus Notificaciones.
- Mi cuenta › Tokens de API: la lista muestra los últimos 1000 cambios hechos por aplicaciones; antes mostraba 100
  ([#97](https://github.com/mxmahmoud/whispmind/issues/97)).
- Las explicaciones más largas están detrás de un pequeño **ⓘ** después del nombre: en Administración, en Mi cuenta, en
  las importaciones, en las rutinas y sus pasos, en los ajustes de los plugins, en el grafo y en la página de una base
  de datos. Se abre cuando el ratón se detiene en él, cuando llegas con el teclado y cuando lo tocas. Lo que va a otro
  servicio, quién puede ver algo, lo que no se puede deshacer y los errores siguen a la vista. Que un paso de IA de una
  rutina envía lo que lee al servicio de IA también está ahora a la vista
  ([#83](https://github.com/mxmahmoud/whispmind/issues/83)).
- Administración › Plugins › Asistente de IA: los ajustes están ordenados bajo títulos, primero el servicio y su
  modelo. Una línea dice qué es cada uno. Qué va a qué servicio, qué cuenta como solicitud o cuesta dinero y qué hay
  que escribir exactamente sigue a la vista; el resto está detrás del ⓘ. Así es también en Administración › IA y en la
  parte de IA de Mi cuenta ([#83](https://github.com/mxmahmoud/whispmind/issues/83)).
- Plugins: el botón que guarda los ajustes queda a la vista en el borde de la ventana mientras haya algo que guardar, y
  ahí se indica después que se ha guardado. En un formulario largo estaba al final del todo
  ([#83](https://github.com/mxmahmoud/whispmind/issues/83)).
- Barra lateral: el botón que la cierra (**«**) está siempre a la vista en la parte superior de la barra, también en
  una tableta, y es lo bastante grande para el dedo. Después, **☰**, en la esquina de la ventana, la trae de vuelta,
  también con las pestañas de las páginas abiertas activadas; `Ctrl+\` (`⌘\` en un Mac) hace ambas cosas
  (docs/EDITOR.md, [#115](https://github.com/mxmahmoud/whispmind/issues/115)).

### Fixed

- Asistente: hasta las 5 de la madrugada, «mañana» es el día que está por empezar. La respuesta dice el día de la
  semana y la fecha ([#77](https://github.com/mxmahmoud/whispmind/issues/77)).
- Asistente: nombra los ajustes, los botones y los menús en el idioma de tu interfaz
  ([#78](https://github.com/mxmahmoud/whispmind/issues/78)).
- Asistente: una respuesta que solo decía «primero lo miro» lo daba todo por terminado, y también una conexión que se
  cortaba antes de la primera palabra. El servidor vuelve a preguntar una vez por su cuenta, y eso puede contar como
  una solicitud más del día ([#75](https://github.com/mxmahmoud/whispmind/issues/75)).
- Asistente: «¿Lo has apuntado?», preguntado en voz alta o sin signos de interrogación, se tomaba por una nota, y una
  nota en árabe que empieza por «ما زال» («todavía»), por una pregunta.
- Asistente: en turco y en árabe encuentra una página por su nombre también cuando lleva pegado «mi» o «a», como en
  «notlarıma» ([#73](https://github.com/mxmahmoud/whispmind/issues/73)).
- Asistente: una respuesta que habías detenido contaba como basada en algo de fuera, y el cambio que pedías después
  esperaba tu confirmación.
- Asistente: el título de un elemento que había añadido la conversación se seguía enviando al servicio de IA después de
  que el elemento fuera a la papelera.
- Asistente: de dos páginas que iban a la papelera, una dentro de la otra, la inferior aparecía como desaparecida
  cuando solo se había movido la superior. Ahora cuenta como hecha, y dice que se fue con ella.
- Chat de voz: una fecha en alemán como «Freitag, 1. Januar» se lee de un tirón. Antes se cortaba en el punto.
- Chat de voz: el sonido de los modelos de HeyGen no se podía reproducir, y las marcas que escribe un modelo, como
  `<|speaker:0|>`, aparecían en lo que habías dicho ([#82](https://github.com/mxmahmoud/whispmind/issues/82)).
- Páginas: las notas que el asistente añade una tras otra no quedan más separadas que los elementos de una lista.
- Barra lateral: con las pestañas de las páginas abiertas activadas, un clic en **☰** abría **Mi cuenta** en lugar de
  la barra lateral. En pantallas anchas, la página de inicio de un invitado no tenía **☰**. Y la barra reaparecía un
  instante mientras se cerraba ([#115](https://github.com/mxmahmoud/whispmind/issues/115)).
- Tareas: una tarea que se repite vuelve a estar ahí el día que toca, con su fecha nueva, en Tareas, en los widgets de
  la aplicación de Android y para los agentes. Antes alguien tenía que abrir primero su página
  ([#90](https://github.com/mxmahmoud/whispmind/issues/90)).
- MCP: las notas enviadas a la bandeja de entrada, los cambios en rutinas, los archivos enviados a una dirección de
  subida y los cambios en los propios comentarios están en la lista «Cambios hechos por aplicaciones». Una dirección de
  subida no llega más lejos que su token, y termina con él ([#97](https://github.com/mxmahmoud/whispmind/issues/97)).
- MCP: una aplicación de tu propio ordenador que vuelve por otro puerto, como hacen los agentes de línea de comandos,
  ya no se rechaza cuando inicia sesión por segunda vez ([#98](https://github.com/mxmahmoud/whispmind/issues/98)).
- MCP: cuando deniegas una aplicación, o su solicitud no es correcta, se le dice de qué servidor viene la respuesta
  ([#98](https://github.com/mxmahmoud/whispmind/issues/98)).
- MCP: a los agentes se les dice que los días de una rutina se cuentan desde 0 para el domingo, y cómo indicar el final
  de una fecha ([#86](https://github.com/mxmahmoud/whispmind/issues/86)).
- MCP: los agentes pueden poner iconos que se han subido, y una fila nueva puede empezar con el día que es para la
  persona y no para el servidor. Una versión anterior de una página tiene los mismos enlaces que la página
  ([#85](https://github.com/mxmahmoud/whispmind/issues/85), [#88](https://github.com/mxmahmoud/whispmind/issues/88)).
- Tareas: marcar una que se repite los días laborables mantenía ocupado al servidor durante segundos cuando su fecha
  era el último día del año 9999. `POST /api/tasks/check` rechaza un día que no existe en el calendario
  ([#90](https://github.com/mxmahmoud/whispmind/issues/90)).
- Docker Compose: `UPDATE_CHECK_URL` y `UPDATE_CHECK` en `.env` no tenían efecto, porque `docker-compose.yml` no los
  transmitía. El de esta versión sí lo hace. Si conservas uno anterior, copia las dos líneas del nuevo o usa el
  interruptor en **Administración › Seguridad** (docs/DEPLOYMENT.md,
  [#114](https://github.com/mxmahmoud/whispmind/issues/114)).

## [6.5.0] - 2026-12-31

Whispmind 6.5.0 trata de hablar con el asistente. Un comando de voz espera mientras piensas: una pausa ya no lo
termina, y puede durar un cuarto de hora. En un chat de voz puedes interrumpir en cualquier momento mientras el trabajo
sigue, apagar el micrófono y elegir la velocidad de la voz. Cuando el asistente sugiere varios cambios, una sola
pulsación los hace todos, y tus notas ya no esperan tu confirmación solo porque alguna tabla contenga filas de la web.
La papelera dice lo que hay: un enlace a una página que está en ella lo indica y tiene **Restaurar** al lado, donde
antes ponía que no tenías acceso. El número 6.5.0 es propio de Whispmind, para una versión con novedades más grandes:
la última versión de Nootion que incluye sigue siendo la 6.4.0.

Qué saber antes de actualizar: haz una copia de seguridad de la carpeta de datos, como antes de cada actualización. No
hay migraciones y nadie tiene que volver a iniciar sesión. Después de actualizar, recarga todas las pestañas abiertas.
Las aplicaciones de la 6.4.3 siguen funcionando con el servidor nuevo; la voz propia de la aplicación de Android sigue
la velocidad que elijas a partir de la versión 6.5.0 de la aplicación. Una página que ya estaba marcada como contenido
externo antes de actualizar conserva la marca, y los cambios que se basan en ella siguen esperando tu confirmación: si
el texto es tuyo, quita la marca con **No tratar como externo…** en el menú **⋯** de la página. En las conversaciones
de antes de actualizar, las preguntas habladas se responden con el esfuerzo de razonamiento «Rápido» hasta que vuelvas
a elegir otro allí. Una pregunta al asistente que no nombra ninguna tabla ni ningún día puede necesitar una consulta
más de tus páginas, que cuenta como una solicitud.

Si escribes scripts o plugins: una pregunta al asistente de más de 8000 caracteres, o de más de 2000 cuando trata de un
pasaje seleccionado, se rechaza (400 `too_long`); antes se cortaba el final. Una pregunta hablada se responde con el
esfuerzo «Rápido», salvo que `effortChosen: true` acompañe a su `effort` o esté guardado con la conversación.
`POST /api/ai/runs/:id/apply` y `/dismiss` deciden sobre varios cambios sugeridos a la vez, para la persona que ha
iniciado sesión y no con un token de API (docs/AI_ASSISTANT.md).

Se puede volver a la 6.4.3, y no necesitas esa copia para ello. Los enlaces a páginas de la papelera vuelven a mostrar
allí «Sin acceso a esta página». Recarga entonces todas las pestañas abiertas.

### Added

- Comando de voz: espera mientras piensas. Con una pulsación, escucha hasta que pulsas la marca de verificación o hasta
  que pasa medio minuto sin una palabra; los últimos diez segundos se cuentan atrás encima del campo. Las palabras
  aparecen en el campo mientras hablas, durante 15 minutos como máximo, y una cruz las descarta. Con un servicio de
  voz, una grabación larga se envía por partes, y aparece «…» donde una no se ha podido entender (docs/AI_ASSISTANT.md,
  [#84](https://github.com/mxmahmoud/whispmind/issues/84)).
- Chat de voz: puedes interrumpirlo en cualquier momento, y el trabajo sigue. Si pulsas el botón grande, o en cualquier
  parte de la ventana, la voz se calla y te escucha enseguida. Lo que dices mientras se prepara una respuesta se
  atiende justo después de ella. Solo «Cancelar», pulsado o dicho sin nada más, termina el trabajo
  (docs/AI_ASSISTANT.md, [#66](https://github.com/mxmahmoud/whispmind/issues/66)).
- Chat de voz: un botón apaga el micrófono, y la tecla M también. No se oye ni se envía nada hasta que lo vuelves a
  encender, y el asistente sigue leyendo y trabajando. Una frase a medias se queda en la ventana, para enviarla o
  descartarla; con un servicio de voz no se puede conservar, y la ventana dice que no se ha enviado
  ([#67](https://github.com/mxmahmoud/whispmind/issues/67)).
- Chat de voz: elige la velocidad de la voz, de 0,75 a 1,75 veces la normal. Se guarda en el dispositivo, y allí vale
  para cualquier voz ([#68](https://github.com/mxmahmoud/whispmind/issues/68)).
- Chat de voz: la ventana muestra cuánto tiempo se lleva trabajando en una respuesta, qué está a la espera y el
  esfuerzo de razonamiento ([#66](https://github.com/mxmahmoud/whispmind/issues/66),
  [#69](https://github.com/mxmahmoud/whispmind/issues/69)).
- Asistente: varios cambios a la espera aparecen en una sola lista, y una pulsación los hace: **Aplicar todos (10)**, o
  **Aplicar 9 de 10** si desmarcas alguno. Lo que solo añade algo está marcado al principio. Lo que sustituye un valor,
  va a la papelera o se basa en contenido externo lo marcas tú. Cuando solo pides eliminar, está todo marcado, y el
  botón dice cuántos elementos se van (docs/AI_ASSISTANT.md, [#65](https://github.com/mxmahmoud/whispmind/issues/65)).
- Asistente: un cambio que mueve una página a la papelera dice cuántas subpáginas se van con ella, y también lo dice el
  botón para varios. Si están marcadas una página y otra que está dentro de ella, se van las dos, y **Deshacer todo**
  devuelve cada una a su sitio (docs/AI_ASSISTANT.md, [#65](https://github.com/mxmahmoud/whispmind/issues/65)).
- Asistente: una línea encima de los cambios dice si están hechos o si esperan tu confirmación, diga lo que diga la
  respuesta ([#65](https://github.com/mxmahmoud/whispmind/issues/65)).
- Asistente: cada cambio que espera dice por qué, y nombra el contenido externo que se ha leído. Una vez aplicado,
  puedes decir allí mismo que un texto de esos es tuyo ([#64](https://github.com/mxmahmoud/whispmind/issues/64)).
- Papelera: marca varios elementos, o todos los de un espacio, y restáuralos o elimínalos definitivamente juntos. Al
  eliminar se pregunta una sola vez, con el número. Lo que no se ha podido hacer sigue marcado, con el motivo
  (docs/EDITOR.md, [#71](https://github.com/mxmahmoud/whispmind/issues/71)).
- Papelera: en una página, tres o más líneas seguidas que llevan a páginas de la papelera se muestran como una sola,
  «10 páginas en la papelera». Se puede desplegar, y tiene **Restaurar todo** y **Quitar las líneas** (docs/EDITOR.md,
  [#72](https://github.com/mxmahmoud/whispmind/issues/72)).

### Changed

- Asistente: lee los textos de fuera solo cuando preguntas por ellos. Las filas que una rutina ha traído de la web, un
  calendario que sigues, las respuestas a un formulario y las páginas importadas le llegan cuando tu mensaje nombra su
  tabla o su título, pregunta por un día o por lo que está por venir, o trata de la página abierta. Si no, solo sabe
  cuántas se han dejado fuera, y las consulta cuando las necesita (docs/AI_ASSISTANT.md,
  [#64](https://github.com/mxmahmoud/whispmind/issues/64)).
- Asistente: cada conversación nueva empieza con el esfuerzo de razonamiento «Estándar», y una pregunta hablada se
  responde con «Rápido», salvo que hayas elegido otro esfuerzo en esa misma conversación. Antes, «Máximo», elegido una
  vez, hacía lentas desde entonces todas las respuestas habladas
  ([#69](https://github.com/mxmahmoud/whispmind/issues/69)).
- Asistente: **Sí, automáticamente** hace también los cambios bajo los que aparece. Cuando activas ese ajuste al lado
  de una conversación, dice cuántas sugerencias siguen pendientes, con un botón que aplica las marcadas
  ([#65](https://github.com/mxmahmoud/whispmind/issues/65)).
- Chat de voz: durante un trabajo largo, la voz dice una vez lo que está haciendo y, a los 20 segundos, que tarda un
  poco más y que puedes seguir hablando. Después escucha. Cuando una respuesta no tiene texto propio, la voz nombra
  hasta tres de los cambios sugeridos ([#66](https://github.com/mxmahmoud/whispmind/issues/66)).
- Comando de voz: mientras hablas, el campo tiene una línea para él solo, y **Enviar** espera a que termine el comando.
  Si el campo estaba vacío, el botón **Chat de voz**, en gris, conserva su sitio hasta entonces, para que ningún botón
  se mueva bajo tu dedo ([#84](https://github.com/mxmahmoud/whispmind/issues/84)).
- Papelera: un enlace a una página que está en ella muestra su nombre tachado y **Restaurar**, en lugar de «Sin acceso
  a esta página». Lo mismo hacen las bases de datos, las vistas enlazadas, los bloques sincronizados, los gráficos, los
  calendarios y los demás widgets, y la propia página en su dirección. El texto de tus páginas no cambia: cuando se
  restaura una página, todos los enlaces a ella vuelven a funcionar, en todas las pestañas abiertas (docs/EDITOR.md,
  [#72](https://github.com/mxmahmoud/whispmind/issues/72)).
- Papelera: quien no puede restaurar una página ni escribir en la que la enlaza no ve esas líneas. Las páginas
  públicas, las exportaciones y el papel también las omiten, y conservan el nombre dentro de una frase. Una página
  pública nunca nombra una página que ya estaba en la papelera cuando se creó su enlace
  ([#72](https://github.com/mxmahmoud/whispmind/issues/72)).
- Los enlaces a una página que no se comparte contigo, o que se ha eliminado, dicen «Eliminado o no compartido contigo»
  ([#72](https://github.com/mxmahmoud/whispmind/issues/72)).
- Proyecto: los pipelines de GitHub ya no guardan registros de la construcción de las imágenes, y conservan los
  instaladores una semana en lugar de 90 días ([#112](https://github.com/mxmahmoud/whispmind/issues/112)).
- Dependencias: glob 15.0.14, por GHSA-ph72-6qx5-m2gq y GHSA-w4g8-mp59-hhc3.
  Aquí no le llegaba nada de fuera.

### Fixed

- Asistente: con **Aplicar automáticamente los cambios del asistente**, las notas esperaban tu confirmación en cuanto
  alguna tabla contenía filas de la web, y la página a la que iban contaba desde entonces como contenido externo. Una
  página que ya está marcada recibe las notas al momento mientras está abierta
  ([#64](https://github.com/mxmahmoud/whispmind/issues/64)).
- Asistente: una nota ya no espera porque una de sus palabras sea el título de una página importada, como «Calefacción»
  en «La calefacción de la sala de desayunos está fría», ni porque solo empiece como una pregunta: «Cuando lleguen los
  huéspedes, añade toallas a la lista» ([#64](https://github.com/mxmahmoud/whispmind/issues/64)).
- Asistente: un enlace a una página de la papelera, o a una eliminada definitivamente, hacía esperar todos los cambios
  de una respuesta. El asistente ya no recibe su título ([#64](https://github.com/mxmahmoud/whispmind/issues/64)).
- Asistente: «Apúntalo», después de una respuesta sobre algo de fuera, se llevaba a cabo sin que supiera a qué se
  refería. Ahora lo sabe, y el cambio espera tu confirmación ([#64](https://github.com/mxmahmoud/whispmind/issues/64)).
- Asistente: una respuesta vacía del servicio de IA ya no lo da todo por terminado. El servidor vuelve a preguntar una
  vez por su cuenta, y eso cuenta como una solicitud más del día
  ([#70](https://github.com/mxmahmoud/whispmind/issues/70)).
- Asistente: una nota se perdía sin decir nada cuando el modelo de IA solo decía que la estaba apuntando. Ahora se le
  pregunta una vez más y, si no llega nada, la respuesta dice que no se ha cambiado nada. Cuando dice que ya ha escrito
  algo, eso todavía no se comprueba ([#75](https://github.com/mxmahmoud/whispmind/issues/75)).
- Asistente: cuando dices «adelante» mientras hay páginas nuevas, un texto para una página o eliminaciones que esperan
  tu confirmación, ya no se sugieren exactamente los mismos cambios por segunda vez. La respuesta dice que ya están a
  la espera. Antes, una página podía crearse dos veces.
- Asistente: una nota añadida a una página abierta que termina con una lista queda justo debajo del último elemento.
  Antes quedaba una línea vacía entre las notas.
- Asistente: un cambio que deshiciste hace más de 30 días se sigue mostrando como deshecho, y el asistente ya no lo da
  por hecho ([#65](https://github.com/mxmahmoud/whispmind/issues/65)).
- Asistente: cuando aplicabas un cambio de una respuesta anterior, su página se marcaba como contenido externo si algo
  que se había leído para la respuesta se había marcado desde entonces. Ahora solo cuenta lo que recibió la propia
  respuesta ([#64](https://github.com/mxmahmoud/whispmind/issues/64)).
- Asistente: la tarjeta de un cambio ya no enlaza a una página que está en la papelera o que ya no se comparte contigo.
- Asistente: cuando no se podía deshacer algo, la respuesta nombraba la página. Si ese título venía de fuera, el
  asistente lo recibía con el mensaje siguiente como si fueran palabras tuyas. Una respuesta así cuenta ahora como
  contenido externo.
- Asistente: un cambio sugerido que se estaba aplicando justo cuando se detenía el servidor, por ejemplo para una
  actualización, acababa como fallido con «Error interno del servidor». Ahora sigue pendiente, y la aplicación muestra
  lo que se ha hecho en cuanto vuelve el servidor.
- Asistente: una pregunta de más de 8000 caracteres perdía el final sin decir nada. Ya no se envía: se queda en el
  campo, y el chat dice por qué. Una pregunta sobre un pasaje seleccionado se cortaba del mismo modo a los 2000
  caracteres. Ahora se rechaza, con el motivo ([#84](https://github.com/mxmahmoud/whispmind/issues/84)).
- Asistente: si pulsabas **Detener** mientras todavía se estaba creando una conversación nueva, no pasaba nada, y la
  pregunta se respondía de todos modos.
- Chat de voz: una respuesta que fallaba sin decir nada terminaba la escucha. Ahora la voz lo dice, y vuelve a escuchar
  ([#66](https://github.com/mxmahmoud/whispmind/issues/66)).
- Chat de voz: un «sí» dicho antes de que el asistente pregunte si puede buscar algo en la web nunca se toma por la
  respuesta a eso ([#66](https://github.com/mxmahmoud/whispmind/issues/66)).
- Chat de voz: **Reintentar**, debajo de una pregunta hablada, la vuelve a hacer como hablada, y la respuesta se lee en
  voz alta, también cuando la anterior ya había cambiado algo.
- Chat de voz: el final de la conversación sigue a la vista cuando crece la ventana del chat de voz.
- Comando de voz: lo que habías dicho se perdía cuando la pestaña pasaba a segundo plano mientras un servicio de voz
  aún tenía que entenderlo ([#84](https://github.com/mxmahmoud/whispmind/issues/84)).
- Papelera: cuando algo no se puede restaurar o eliminar, dice por qué; antes no pasaba nada
  ([#71](https://github.com/mxmahmoud/whispmind/issues/71)).
- Papelera: una subpágina que se elimina definitivamente se lleva su línea de la página en la que estaba
  ([#72](https://github.com/mxmahmoud/whispmind/issues/72)).
- Invitados: las pestañas abiertas de los invitados, y de otras personas con las que solo se comparten algunas páginas
  de un espacio, recibían los identificadores, nunca los títulos, de otras páginas de ese espacio cuando cambiaban de
  nombre. Ahora solo se enteran de lo que se comparte con ellos.
- Páginas: al mover una subpágina cuyo enlace se creó con **/page**, ese enlace se va con ella
  ([#72](https://github.com/mxmahmoud/whispmind/issues/72)).
- Páginas: «Visitadas recientemente» está al día después de eliminar o restaurar una página
  ([#72](https://github.com/mxmahmoud/whispmind/issues/72)).
- Páginas: la línea que dice por qué no se puede mostrar una base de datos, una vista enlazada, un widget o un
  calendario ya no aparece y desaparece cada pocos segundos ([#72](https://github.com/mxmahmoud/whispmind/issues/72)).
- Páginas: en un teléfono, una página que no se puede mostrar tiene el botón del menú
  ([#72](https://github.com/mxmahmoud/whispmind/issues/72)).

## [6.4.3] - 2026-12-30

Whispmind 6.4.3 acepta importaciones grandes. Los administradores eligen cuánto se puede enviar de una vez, y la
exportación de un espacio de trabajo grande que llega como un archivo comprimido con varios dentro se importa entera:
antes se dejaban fuera sus partes grandes y no se importaba casi nada. El número 6.4.3 es propio de Whispmind: la última
versión de Nootion que incluye sigue siendo la 6.4.0.

Qué saber antes de actualizar: haz una copia de seguridad de la carpeta de datos, como antes de cada actualización. No
hay migraciones y nadie tiene que volver a iniciar sesión. Después de actualizar, recarga todas las pestañas abiertas.
Se puede volver a la 6.4.2: allí vuelve a contar solo `IMPORT_MAX_MB`.

### Added

- Importación de archivos: los administradores fijan en Administración › Seguridad cuánto se puede enviar de una vez,
  hasta 50 000 MB. Mientras el campo esté vacío, cuenta `IMPORT_MAX_MB`, o 500 MB (docs/DEPLOYMENT.md,
  [#61](https://github.com/mxmahmoud/whispmind/issues/61)).
- Importación de archivos: cuando los archivos elegidos ocupan demasiado en conjunto, la importación lo dice antes de
  enviarlos.

### Changed

- Importación de archivos: donde se permiten más de 500 MB, un archivo comprimido puede contener más de 20 000 archivos,
  en proporción.
- Dependencias: minimatch 11.0.25, por GHSA-p9q2-3w37-w9wr. Aquí no le llegaba nada de fuera.

### Fixed

- Importación de archivos: una exportación que es un archivo comprimido con varios dentro se importa entera. Se dejaban
  fuera las partes más grandes de lo que puede ser un archivo adjunto (`MAX_UPLOAD_MB`, 50 MB de forma predeterminada).
- Importación de archivos: cuando el disco del servidor está lleno, la importación se detiene y lo dice. Antes podía
  detenerse el servidor entero.
- Importación de archivos: lo que una importación ya había descomprimido cuando el servidor se detuvo a mitad se elimina
  en el siguiente arranque. Antes se quedaba en el disco para siempre.

## [6.4.2] - 2026-12-30

Whispmind 6.4.2 acepta fotos y archivos en el formulario de un botón: haz una foto de un recibo con el teléfono, y va a
parar a la fila nueva. Un mapa puede mostrar solo las filas de una vista de su base de datos, por ejemplo los lugares de
un único viaje de entre una lista larga. La página se desplaza cuando arrastras algo hasta su borde o seleccionas texto
más allá de él. Y una base de datos se imprime con todas sus filas y columnas: antes, en una hoja vertical solían caber
solo las primeras filas. Además de sus propios cambios, esta versión incluye en parte, escrito de nuevo, lo que Nootion
hizo después de su versión 6.4.0: la fila junto a la página que vuelve al punto donde la dejaste, el texto del botón que
ajusta las líneas de código, el desplazamiento mientras se arrastra algo o se selecciona texto, y la forma en que se
muestran los archivos que los agentes de IA ponen en una página (sus commits 7befff287b8f, 9f937d5bb09f, d82c42dd3ee1 y
e3e1da1e13c4). Del [fork de Nootion de borotj](https://github.com/borotj/Nootion) vienen, también en parte y escritos de
nuevo, los archivos en los formularios, el mapa de una sola vista, la comprobación de los botones que escribe un script,
y las páginas de las que solo se escriben los bloques cambiados (7bccc16ada97, 9aa7e6cd7cb0, 020f0a4e04d3 y
affa464c5082). El número 6.4.2 es propio de Whispmind: la última versión de Nootion que incluye sigue siendo la 6.4.0.

Qué saber antes de actualizar: haz una copia de seguridad de la carpeta de datos, como antes de cada actualización. No
hay migraciones, y el índice de búsqueda no se vuelve a crear: tus páginas, bases de datos, conversaciones y ajustes se
quedan como están, y nadie tiene que volver a iniciar sesión. Los plugins incluidos se actualizan con el servidor.
Después de actualizar, recarga todas las pestañas abiertas. Un botón cuyo formulario pide fotos o archivos no se puede
pulsar en una aplicación o una pestaña abierta de antes de esta versión: allí pone «Recarga o actualiza la aplicación»,
y antes de guardar encima se pide confirmación. Las aplicaciones anteriores a la 6.3.4 no la piden: muestran ese botón
sin sus ajustes, y al guardar allí se perderían, así que actualízalas primero. Para hacer una foto en la aplicación de
Android hace falta la aplicación de esta versión; una más antigua ofrece en su lugar la lista de archivos, y todo lo
demás funciona. Donde los invitados están desactivados, sus rutinas dejan de ejecutarse y no reciben correos hasta que
se vuelva a permitir a los invitados.

Si escribes plugins: `ui.ai.consentWords` solo responde «yes» a un mensaje hecho por completo de palabras que dicen que
sí. «Sí, y luego añádelo a mi lista» contaba allí como un sí desde la 6.3.6, y ahora ya no. Y una ruta que cualquiera
puede llamar (`{ public: true }`) recibe como máximo 256 KB de alguien que no ha iniciado sesión (docs/PLUGINS.md). Si
usas scripts o agentes de IA: una página enviada como el JSON del editor se rechaza cuando un bloque está donde el
editor no puede tenerlo o cuando un `content` no es una lista; un botón escrito con un token de API, cuando no se pueden
leer sus ajustes; y un archivo añadido con `?insert=true` o `insertIntoPage` es un bloque de archivo o un reproductor
donde antes era un enlace (docs/API.md, docs/MCP.md).

Volver a la 6.4.1 funciona, y no necesitas esa copia para ello. Allí, un botón cuyo formulario pide fotos o archivos no
se puede pulsar, y su formulario público no se puede abrir; un mapa que muestra una vista muestra allí todos los
lugares. Los dos ajustes siguen guardados, siempre que nadie guarde allí encima del botón, y vuelven a aplicarse tras la
siguiente actualización. Recarga entonces todas las pestañas abiertas.

### Added

- Botones: una pregunta de un formulario puede pedir fotos o archivos, hasta 10 a la vez. Van a una columna de archivos
  de la fila que añade el botón, y en un teléfono se puede hacer una foto allí mismo. Un archivo que no se ha podido
  enviar aparece con su nombre y se puede enviar de nuevo, sin que el botón se ejecute otra vez. Un formulario público
  no pide archivos (docs/BUTTONS.md).
- Mapa: un mapa puede mostrar las filas de una vista de su base de datos, con los filtros de esa vista. Quien puede
  editar la página la elige debajo del mapa, junto a **Muestra** (docs/MAP.md).
- Editor: la página se desplaza cuando arrastras un bloque, una fila, una tarjeta, una entrada del calendario o texto
  seleccionado cerca de su borde superior o inferior, y lo hace más deprisa cuanto más cerca estás del borde
  (docs/EDITOR.md).
- Editor: cuando seleccionas texto con el ratón y lo mantienes en un borde o más allá, la página se desplaza hacia
  arriba o hacia abajo, y un bloque de código con líneas largas, hacia los lados. La selección continúa en lo que va
  apareciendo, también en las páginas que solo puedes leer (docs/EDITOR.md).
- API y MCP: `PUT /api/pages/:id/content` y `replace_page_content` aceptan `expectedRevision`, y se niegan cuando la
  página ha cambiado desde que se leyó. La respuesta da la `revision` para el cambio siguiente (docs/API.md,
  docs/MCP.md).
- MCP: `upload_attachment` acepta imágenes AVIF y archivos Markdown, CSV y JSON, y base64 con saltos de línea o con el
  prefijo `data:`. Cuando rechaza algo, dice qué hacer (docs/MCP.md).

### Changed

- Fila junto a la página: cuando vuelves a ella con Atrás, Adelante o desde una pestaña, está en el punto donde la
  dejaste (docs/DATABASES.md).
- Asistente: cuando pregunta «¿Buscar esto en la web?», solo cuenta un sí claro. «Sí, y luego añádelo a mi lista» se
  toma como una pregunta nueva, y vuelve a preguntar antes de buscar nada (docs/AI_ASSISTANT.md).
- Bloques de código: el botón que ajusta las líneas lleva el texto **Ajustar líneas** donde el bloque es lo bastante
  ancho.
- Historial de la página: restaurar una versión solo escribe los bloques que son distintos. Así, los comentarios de los
  demás bloques conservan su sitio, y los cursores y los recordatorios de otras personas se quedan.
- API y MCP: una página que se devuelve como el JSON del editor también escribe solo los bloques que son distintos. En
  los demás, las menciones y los recordatorios siguen siendo de quien eran, y devolver el mismo contenido no cambia nada
  (docs/API.md, docs/MCP.md).
- API y MCP: un archivo añadido a una página con `?insert=true` o `insertIntoPage` se muestra como cuando lo sueltas en
  ella: una imagen como imagen, un vídeo o un sonido en un reproductor, cualquier otra cosa como bloque de archivo, y un
  PDF con sus páginas. Antes, todo lo que no era una imagen o un sonido era un enlace. Si la página se reescribe desde
  Markdown, un bloque así se conserva, y la reescritura se rechaza cuando lo cambiaría o lo perdería (docs/API.md,
  docs/MCP.md).
- Importación: una imagen SVG de una página importada es un bloque de archivo, ya que la imagen en sí nunca se mostraba,
  y un vídeo de una importación de Markdown tiene un reproductor.

### Fixed

- Impresión: una base de datos se imprime con todas sus filas y columnas. En una hoja vertical solían imprimirse solo
  las primeras filas, como tarjetas; en horizontal, las últimas columnas quedaban cortadas. Una tabla ancha se imprime
  ahora con letra más pequeña y, si no basta, cada fila sigue en una segunda línea. Los nombres de las columnas están en
  todas las hojas, y cada suma debajo de su columna (docs/EDITOR.md).
- Impresión: un tablero con muchas columnas sigue más abajo en lugar de quedar cortado, y una tarjeta de una galería,
  una línea de una lista o un día de un calendario ya no se reparte entre dos hojas. Una cronología sigue quedando
  cortada por el lado.
- Impresión: en las versiones recientes de Firefox, las columnas que van una al lado de la otra empiezan donde hay sitio
  en la hoja y siguen igual en la siguiente. Antes empezaban en una hoja nueva, y al final de esta solía quedar una
  línea cortada por la mitad.
- Impresión: una vista que solo muestra sus primeras filas indica cuántas hay en total (docs/EDITOR.md).
- Impresión: las líneas largas de código se ajustan al ancho en lugar de quedar cortadas (docs/EDITOR.md).
- Impresión: un bloque de código se queda junto a la barra que indica su lenguaje. Antes, esa barra se quedaba a menudo
  sola al final de una hoja, y el código empezaba en la siguiente.
- Impresión: con el tema oscuro, los márgenes de la hoja se quedan en blanco.
- Asistente: un sí con una condición, una duda u otro lugar ya no permite buscar en la web: «sí, si es gratis», «sí,
  puede ser», «sí, en mis notas». El asistente vuelve a preguntar (docs/AI_ASSISTANT.md).
- Asistente: una frase que solo habla de la web ya no cuenta como una petición de buscar en ella: «Añade una tarea:
  buscar hoteles en internet», «recuérdame buscar en internet», «sí, desactiva la búsqueda web», «lo busco yo en
  internet», «pregúntame antes de buscar en internet» (docs/AI_ASSISTANT.md).
- Asistente: «¿deshacer?», «no undo» y «non annuler» ya no deshacen nada.
- Fila junto a la página: con una fila abierta así, un clic rápido en una página de la barra lateral, en otra pestaña o
  en un enlace junto a la fila te llevaba allí y enseguida de vuelta. Ahora te quedas allí, y la fila sigue abierta en
  la pestaña que dejaste.
- Columna de archivos: si eliges varios archivos a la vez y uno falla, se conservan los que se han podido enviar, y el
  mensaje dice cuál falta.
- Invitados: en cuanto los administradores desactivan a los invitados, estos dejan de recibir mensajes: ni correos sobre
  menciones, respuestas, recordatorios y avisos, ni un enlace para una contraseña nueva. Una mención, una respuesta o un
  recordatorio que llegue mientras tanto aparece en sus listas cuando se vuelve a permitir a los invitados, y no se
  envía después (docs/DEPLOYMENT.md).
- Invitados: mientras los invitados están desactivados, una rutina que se ejecuta en nombre de un invitado se omite, y
  una ejecución de IA que inició un invitado se detiene. El historial de la rutina dice por qué. La rutina sigue
  activada, y vuelve a ejecutarse a su próxima hora cuando se permite de nuevo a los invitados (docs/ROUTINES.md).
- Invitados: las direcciones de subida, las direcciones de exportación de bases de datos y los enlaces de calendario que
  crearon los invitados tampoco funcionan mientras los invitados están desactivados.
- Mapa: la ficha abierta de un lugar sigue abierta mientras nada cambie, y una chincheta que no se pudo mover vuelve a
  su sitio.
- Mapa: la búsqueda entre tus lugares ya no distingue entre la i turca con punto y sin él, ni entre letras árabes con
  hamza y sin ella.
- Editor: girar la rueda del ratón mientras seleccionas texto ya no termina la selección.
- Editor: el menú de formato sigue a la vista cuando el texto seleccionado llena la ventana, y ya no queda encima de la
  barra lateral cuando seleccionas una línea larga de código.
- Editor: el rectángulo que selecciona bloques desplaza la página de manera uniforme cerca de la parte superior e
  inferior.
- Desplegables: uno cuyo título contiene un enlace a una página o una ecuación ya no se deshace al importar ni en el
  Markdown que envían los scripts. El título los conserva como texto.
- Seguridad: una ráfaga de solicitudes muy grandes de alguien sin cuenta podía llenar la memoria de un servidor pequeño
  y hacer que se detuviera. De una solicitud que llega sin inicio de sesión ni token de API, el servidor lee ahora 256
  KB como máximo; para los archivos subidos no cambia nada (docs/API.md).
- Aplicación de escritorio en Linux: un mensaje preparado para ello por otro programa del mismo ordenador podía dejar la
  aplicación aislada del escritorio o hacer que ocupara mucha memoria (RUSTSEC-2026-0740).
- API: el contenido enviado como JSON se rechaza cuando un bloque está donde el editor no puede tenerlo, como una
  columna fuera de su grupo o texto fuera de una línea. Antes se guardaba, y la página ya no se podía editar o perdía
  bloques cuando alguien la abría (docs/API.md).
- API: el contenido enviado como JSON también se rechaza cuando el `content` de un bloque o de la página no es una
  lista. Antes, un texto en ese lugar se omitía sin avisar, y si estaba en lugar de la lista de la propia página, la
  dejaba vacía (docs/API.md).
- Tokens de API: un botón escrito como JSON cuyos ajustes no se pueden leer se rechaza. Antes se guardaba como un botón
  que nadie podía pulsar (docs/API.md).
- API: un botón que se copia en una página que ya tiene el original, con un script o al mover bloques allí, ejecuta sus
  propios pasos.
- API y MCP: un archivo enviado sin tipo, como `curl` envía los archivos WebP, AVIF, MP4 y WebM y `requests` de Python
  todos los archivos, se reconoce por el final de su nombre. Con `?insert=true` o `insertIntoPage` se muestra como
  imagen o en un reproductor, donde antes era solo un enlace, y un PDF se guarda como PDF y no como texto (docs/API.md).
- API: cuando un script había enviado un texto, una etiqueta, un pie de imagen o un nombre cortado en mitad de un emoji,
  los cambios posteriores con `expectedRevision` se rechazaban. Ahora se aceptan.
- API: una sección de una página que se devuelve sin cambios con `keep` deja la «Última edición» como está, también
  mientras alguien tiene la página abierta.
- Copias de seguridad: un archivo que no se pudo insertar en una página ya no puede hacer fallar una copia en curso.
- Rondas de pruebas: «Casos: 1» en lugar de «1 casos», y los estados se leen bien con el tema oscuro.
- Idiomas: en francés, ninguna línea de las plantillas listas para usar ni de la página de ejemplo empieza ya con dos
  puntos, un signo de interrogación o unas comillas de cierre.
- Idiomas: en árabe, una tabla dice cuántas columnas están ocultas, y ya no cuántas filas, y la línea sobre la lista de
  un mapa lleva la coma árabe.

## [6.4.1] - 2026-12-29

Whispmind 6.4.1 habla turco y árabe: en toda la interfaz, en sus correos y en las aplicaciones para ordenadores y
teléfonos. Una fecha se puede escribir como «yarın 9'da» o «غدًا الساعة 9», la búsqueda encuentra las palabras tal como
se teclean, y el asistente entiende órdenes cortas en los dos idiomas. En árabe, todo va de derecha a izquierda. En
todos los idiomas, cada bloque de una página empieza ahora en el lado de su primera letra. Se han vuelto a leer unos
2600 textos en alemán, francés, español e italiano, y ahora son más claros. Y hay una aplicación para iPhone y iPad, que
firmas con tu propia cuenta de Apple; para la mayoría, Whispmind en la pantalla de inicio es allí la mejor opción. Esta
versión solo contiene cambios propios de Whispmind: el número 6.4.1 es suyo, y la última versión de Nootion que incluye
sigue siendo la 6.4.0.

Qué saber antes de actualizar: haz una copia de seguridad de la carpeta de datos, como antes de cada actualización. No
hay migraciones, y el índice de búsqueda no se vuelve a crear: tus páginas, bases de datos, conversaciones y ajustes se
quedan como están, y nadie tiene que volver a iniciar sesión. Cada persona conserva su idioma; el turco y el árabe se
eligen en **Mi cuenta › Idioma**. Solo quien no ha iniciado sesión, por ejemplo al visitar una página pública, puede
verlos sin haberlos elegido, si su navegador los pide. Después de actualizar, recarga todas las pestañas abiertas: una
pestaña más antigua no conoce los idiomas nuevos, y puede pararse con un error si eliges uno de ellos en otra ventana.
En alemán, francés, español e italiano, algunos botones y ajustes tienen otro nombre que antes. Un párrafo en árabe o
hebreo en una página en español está ahora a la derecha; solo cambia cómo se muestra, y en la página no se modifica
nada. Los plugins incluidos se actualizan con el servidor. La aplicación de Android y la de escritorio de la 6.4.0
siguen funcionando con el nuevo servidor; actualízalas para que también sus propios textos, como la lista de servidores,
los menús y los widgets, estén en turco o en árabe.

Volver a la 6.4.0 funciona, y no necesitas esa copia para ello. Antes, quien use el turco o el árabe debería elegir otro
idioma: la 6.4.0 no conoce estos dos. Hasta que elija otro, le muestra la aplicación en inglés, no le envía correos y no
le avisa cuando alguien le menciona. Recarga entonces todas las pestañas abiertas.

### Added

- Idiomas: turco y árabe, para la interfaz, el asistente, los plugins incluidos, los correos, las plantillas listas para
  usar, la página de ejemplo y las aplicaciones para ordenadores, Android, iPhone y iPad. En estos dos idiomas, los
  nombres de los emojis siguen en inglés. Las notas de versión están traducidas a partir de esta versión
  (docs/TRANSLATING.md).
- Árabe: toda la interfaz va de derecha a izquierda, con la barra lateral a la derecha, igual que las tablas, los
  calendarios, las cronologías y los correos. El código, las fórmulas y las direcciones web siguen yendo de izquierda a
  derecha. Las fechas y los números usan las cifras del 0 al 9 y el calendario gregoriano; en las celdas de número
  también se leen las cifras de un teclado árabe (docs/TRANSLATING.md, docs/DATABASES.md).
- Fechas con palabras: «yarın 9'da», «3 gün sonra», «غدًا الساعة 9» y «بعد يومين» se entienden en cualquier sitio donde
  una fecha se pueda escribir con palabras, sea cual sea el idioma en que uses la aplicación (docs/TRANSLATING.md).
- Casillas: «evet» y «نعم» marcan una casilla cuando se importa un archivo CSV, cuando una columna pasa a ser de
  casillas o cuando un botón o una rutina los escribe, igual que «sí».
- Asistente: las palabras que reconoce sin preguntar al servicio de IA, como sí y no, «deshazlo» («geri al», «تراجع») y
  «recuérdame» («hatırlat», «ذكرني»), funcionan también en turco y en árabe, escritas o habladas. En estos dos idiomas,
  un sí a su pregunta «¿Buscar esto en la web?» es un mensaje que no dice nada más; uno más largo cuenta como una
  pregunta nueva. El chat de voz puede escuchar en los dos idiomas. Lo bien que los entienda depende del servicio de
  voz, del navegador o del teléfono (docs/AI_ASSISTANT.md).
- Aplicación para iPhone y iPad: la versión incluye un archivo sin firmar, `Whispmind_6.4.1_ios-unsigned.ipa`. Un
  programa en tu ordenador lo firma con tu propia cuenta de Apple; con una cuenta gratuita, la aplicación funciona 7
  días y después hay que firmarla de nuevo. Tiene una lista de servidores, como la aplicación de Android, pero no tiene
  notificaciones, y sin conexión no abre ninguna página. Para la mayoría, la pantalla de inicio es la mejor opción: en
  Safari, **Compartir** y luego **Añadir a pantalla de inicio**. No cuesta nada, se queda ahí, y es la única opción con
  notificaciones. La aplicación se crea y se comprueba en GitHub, y se ha abierto en los simuladores de un iPhone y de
  un iPad, pero todavía no se ha probado en ningún dispositivo: informa, por favor, de lo que no funcione
  (docs/DESKTOP.md).
- README: dos clips nuevos. En uno, el asistente nombra cada fila que eliminaría y espera a **Aplicar**; en el otro,
  alguien habla con él en el chat de voz.

### Changed

- Páginas: cada bloque empieza en el lado de su primera letra, en todos los idiomas: un párrafo en árabe en una página
  en español, a la derecha; uno en español en una página en árabe, a la izquierda. Los puntos, las casillas y las
  flechas de las listas van con él. Los títulos, los comentarios, las celdas y las respuestas del asistente siguen la
  misma regla, y también un campo de texto mientras escribes. Una página pública y un formulario público siguen el
  sentido del idioma en que están escritos, para todos los visitantes; solo las bases de datos de una página así siguen
  el idioma del visitante.
- Redacción: unos 2600 textos en alemán, francés, español e italiano son más claros o llaman a cada cosa igual en todas
  partes. Algunos botones y ajustes tienen un nombre nuevo: en español, por ejemplo, la sección «Marca» de
  **Administración** se llama ahora **Nombre y logotipo**, igual que en alemán, francés e italiano.
- Búsqueda: las letras que la gente teclea unas por otras cuentan como iguales. «ışık» encuentra también «isik», y donde
  la aplicación está en turco, «isik» encuentra también «ışık». «احمد» encuentra «أحمد», y «مدرسة» encuentra «المدرسة».
  En una base de datos, el cuadro de búsqueda y los filtros también toman esas letras por iguales, pero no una palabra
  con el artículo árabe y sin él. Por eso, un filtro de texto puede mostrar algunas filas más que antes
  (docs/DATABASES.md).

### Fixed

- Rutinas: en la aplicación de Android, dos enlaces del editor de una rutina, a **Sobre mí** y a los ajustes de
  notificaciones, abrían su página en el lugar del editor, y lo que no estaba guardado se perdía sin preguntar. Ahora la
  aplicación pregunta antes.
- Asistente: «sí, basta» o «sí, evita internet» ya no cuenta como un sí cuando pregunta si debe buscar algo en la web. Y
  «no deshacer», igual que «non annullare» en italiano, ya no deshace el último cambio.
- Casillas: el «sì» italiano marca una casilla cuando se importa un archivo CSV, cuando una columna pasa a ser de
  casillas o cuando un botón o una rutina lo escribe. Antes la casilla se quedaba vacía, y una columna CSV con «sì» y
  «no» pasaba a ser de texto.
- Teléfonos: el nombre largo de un espacio ya no empuja fuera de la pantalla las listas desplegables, como las de
  **Todas las páginas**. La tabla de usuarios de **Administración** se puede desplazar hasta su última columna, y en
  **Servicios conectados** se lee entera la indicación de cómo conectar uno.
- Vistas y listas: en una vista de lista, los nombres de las columnas ya no se cortan tras una o dos letras. El título
  largo de una página ya no tapa la hora de una notificación ni la de una conversación con el asistente.
- Idiomas: en español, la hora de los recordatorios, las versiones y las copias de seguridad se escribe «09:00» como en
  todas partes, y ya no «9:00». En alemán, las teclas junto a los menús se llaman como en el teclado, «Strg» y
  «Umschalt». En francés, ninguna línea de la interfaz empieza ya con dos puntos, un signo de interrogación o unas
  comillas de cierre.

## [6.4.0] - 2026-12-29

Whispmind 6.4.0 deja que el asistente termine lo que le has pedido mientras no estás: bloquea el teléfono o cierra la
aplicación, y al volver la respuesta está en la conversación. «Recuérdame mañana a las 8 que llame al fontanero» pone
ahora un recordatorio, también por voz, y la leche que ya está en la lista de la compra no se añade otra vez sin que lo
pidas. Las rutinas pueden no decir nada cuando no hay nada que contar, quedarse con lo que empieza pronto y reunir las
novedades del día en un solo aviso. Los administradores ven cuánto usa la IA cada persona, y cuánto cuesta
aproximadamente. En una tabla puedes cambiar de una vez varias filas seleccionadas, y deshacerlo, y una pregunta en el
formulario de un botón puede tomar sus opciones de una columna. Los agentes de IA pueden corregir una página sin que
pierda sus colores, gráficos y botones. Y en la aplicación de Android, los enlaces a otros sitios web se abren en el
navegador del teléfono.

Qué saber antes de actualizar: haz una copia de seguridad de la carpeta de datos. Las migraciones 0090 a 0093 se
ejecutan en el primer arranque. Añaden el ajuste para crear las páginas nuevas a ancho completo (0090), los espacios a
los que se limita una rutina o una plantilla recurrente configurada con un token de API (0091), una tabla que dice dónde
está cada página en el índice de búsqueda (0092) y los tokens de las ejecuciones de IA (0093). Con 88 747 páginas y
filas (891 MB), el servidor estuvo listo en 5 segundos, con un solo núcleo de procesador y 512 MB de memoria; si los
datos están en una tarjeta de memoria, puede tardar más. Si el servidor se apaga en mitad del proceso, sigue en el
próximo arranque, y no se pierde nada. El archivo de datos crece entre un 3 y un 8 por ciento. Después, el servidor
vuelve a escribir en segundo plano el texto para la búsqueda de las filas de las bases de datos con una columna de
personas: medio minuto para esa cantidad, durante el cual una búsqueda puede tardar hasta dos segundos. Tus páginas,
bases de datos, conversaciones y ajustes se quedan como están, y nadie tiene que volver a iniciar sesión. Después de
actualizar, recarga todas las pestañas abiertas: hasta entonces, una pestaña más antigua funciona como antes, de modo
que salir de ella todavía corta su respuesta, y no muestra lo nuevo. Una respuesta que el asistente esté escribiendo en
ese momento se corta con la actualización, como antes. La aplicación de Android y la de escritorio de la 6.3.6 siguen
funcionando con el nuevo servidor. Algunas correcciones están en las propias aplicaciones, así que actualízalas también:
los enlaces que se abren en el navegador del teléfono en Android, y el espacio de **En este ordenador** en macOS. Si tu
carpeta de datos viene del fork de Nootion de borotj y Whispmind ya la ha usado antes, las rutinas que se guardaron allí
con un token de API han perdido el límite a los espacios de ese token: vuelve a guardarlas con el token
(docs/DEPLOYMENT.md).

Algunas cosas se comportan de otro modo después. Cerrar la aplicación o bloquear el teléfono ya no detiene una respuesta
del asistente: sigue, y todavía puede cambiar lo que pediste, hasta que pulses **Detener**. Un recordatorio que pides se
pone enseguida, también donde tus demás cambios esperan a **Aplicar**. Lo que ya está en una lista y no está marcado
solo se añade otra vez cuando pulsas **Añadir otra vez** o lo dices. Lo que un botón de una página de otras personas
escribe en tus propias páginas, y lo que el asistente copia allí de textos de otros, sigue contando como de esas
personas; por eso, los cambios que se hacen enseguida pueden esperar tu confirmación más a menudo. En el teléfono, las
opciones para compartir una página, la estrella de favoritos, el historial y la papelera están en el menú **⋯** de la
página. Importar un archivo CSV requiere una pulsación más: una ventana pregunta antes si lo has escrito tú. El paso de
IA de una rutina se omite cuando quedan menos solicitudes de IA del día de las que necesita. Una rutina que falla se
pone en pausa tras cinco fallos seguidos solo si entre el primero y el último pasa media hora o más, y tras veinte
seguidos por poco tiempo que pase. Una exportación se interrumpe si entretanto se elimina definitivamente una de sus
páginas, en lugar de dejar un hueco. Si usas tokens de API, scripts o agentes de IA: una rutina o una plantilla
recurrente que se guarde a partir de ahora con un token se limita, al ejecutarse, a los espacios del token, hasta que
alguien la guarde en la aplicación; las guardadas antes siguen como hasta ahora. En el Markdown que envían scripts,
agentes, botones y rutinas, una cita que empieza por un emoji se convierte en un bloque destacado, y se reconocen
`==words==`, `<u>` y `<br>`; una barra invertida, como en `\==`, deja los signos tal cual. A un agente que reescribe una
página se le rechaza el cambio cuando rompería algo que Markdown no puede expresar, salvo que confirme la pérdida
(consulta «Cambiado»).

Volver a la 6.3.6 funciona, y no necesitas esa copia para ello: la 6.3.6 arranca con la carpeta de datos actualizada;
páginas, filas, búsqueda, formularios, tokens y rutinas están bien allí, y puedes actualizar de nuevo más adelante. Lo
nuevo se ignora allí, pero sigue guardado hasta que alguien guarde encima. Las rutinas y las plantillas recurrentes que
se guardaron con un token de API ya no se limitan a los espacios del token: en una prueba, una rutina a la que la 6.4.0
se lo había negado escribió en otro espacio. Las rutinas funcionan sin sus opciones nuevas: también llega un mensaje
cuando no hay nada que contar, se añaden filas por tarde que empiecen y de cada sitio web que traiga la misma noticia,
las entradas se valoran de nuevo en cada ejecución, y un aviso sustituye al anterior. Guardar allí una rutina así le
quita estas opciones sin avisar; desactivarla y activarla las conserva. Una ejecución que no tuvo nada que contar, o una
hora que se perdió, aparece en el historial como «Nada que ejecutar». Una pregunta de un botón que toma sus opciones de
una columna muestra los nombres guardados con el botón y admite una sola opción; si es sobre filas relacionadas, su
lista está vacía. **Empieza con hoy** y **Todas marcadas al principio** no hacen nada, y la aplicación pregunta antes de
guardar encima de un botón así. **Crear las páginas nuevas a ancho completo** y **Ventana de contexto (tokens)** tampoco
hacen nada. Los recordatorios que ha puesto el asistente siguen llegando a su hora, y **Deshacer** todavía los quita,
aunque su tarjeta solo dice «Cambio», con las palabras del propio asistente. Un recordatorio que espera a **Aplicar** no
se puede aplicar allí. Recarga entonces todas las pestañas abiertas.

Esta versión reúne además la versión 6.4.0 de Nootion, escrita de nuevo. Las notas de Nootion para ella siguen bajo un
título propio, tal como Nootion las escribió. Una cosa es distinta aquí: **Editar** está en las filas de una tabla y en
las tarjetas que una tabla muestra en el teléfono, no en las tarjetas de las demás vistas; también cambia textos,
números y fechas, pregunta antes y se puede deshacer. Lo que Whispmind 6.3.0 dejó fuera de la 6.3.0 de Nootion sigue sin
estar aquí, salvo cambiar de una vez las filas seleccionadas. Las opciones tomadas de una columna, la portada junto a la
página, las rutinas que se limitan a los espacios de un token de API y la mayoría de las herramientas nuevas para
agentes de IA vienen del [fork de Nootion de borotj](https://github.com/borotj/Nootion) y también están escritas de
nuevo. Los números como (#150) son los del gestor de incidencias de Nootion.

### Added

- Asistente: una respuesta sigue cuando bloqueas el teléfono, cierras el chat o la aplicación, o pierdes la conexión.
  Cuando vuelves, está en la conversación, con sus fuentes y sus cambios, o el chat dice «Todavía se está preparando la
  respuesta…» hasta que llega. Si termina mientras no estás, recibes una notificación: tu respuesta está lista, algo ha
  cambiado o espera tu confirmación, solo está hecha una parte, o el asistente tiene una pregunta. Llega a los
  navegadores y a las aplicaciones web instaladas donde **Recibir notificaciones en este dispositivo** está activado, y
  no contiene nada del texto. La aplicación de Android no la muestra. Un chat de voz termina cuando sales, y su
  respuesta no se lee en voz alta más tarde. Así pueden seguir a la vez dos respuestas de una misma persona, y ocho en
  todo el servidor (docs/AI_ASSISTANT.md).
- Asistente: **Detener** también detiene una respuesta que se está escribiendo en otra ventana u otro dispositivo tuyo,
  una que sigue mientras la conexión está cortada, y una petición que el servicio de IA todavía no ha empezado a
  responder. Si el servidor se reinicia en mitad de una respuesta, el chat lo dice, y también si para entonces ya se
  había cambiado algo. **Reintentar** vuelve entonces a preguntar, y lo que se cambió no se cambia dos veces
  (docs/AI_ASSISTANT.md).
- Asistente: **Volver a mirar** aparece bajo la respuesta más reciente cuando un sitio web era demasiado lento o no se
  pudo abrir, o cuando la búsqueda no funcionó. Vuelve a hacer la misma pregunta, y lo que cambió la primera respuesta
  no se cambia dos veces (docs/AI_ASSISTANT.md).
- Asistente: pone recordatorios. «Recuérdame el viernes a las 8 que llame al fontanero», escrito o dicho, deja una nota
  en tu bandeja de entrada y te avisa a esa hora, a ti y a nadie más; un día sin hora significa las 9:00. La tarjeta
  dice el día y la hora, y la voz los dice en voz alta, para que notes si la hora se ha entendido mal. **Deshacer**
  quita el recordatorio, y en **Notificaciones** lo puedes cambiar. Se pone enseguida, salvo que para ello se haya leído
  algo de fuera, o palabras de otras personas en un espacio en el que no has dicho que confías, o que otras personas
  puedan leer tu bandeja de entrada. El asistente conoce también los recordatorios que están por llegar: «¿Qué quería
  que me recordaras?» Los invitados no pueden pedir ninguno (docs/AI_ASSISTANT.md).
- Rutinas: **No decir nada si no hay nada que contar**, en **Adónde va el resultado**, es para una rutina cuyo resultado
  es un texto. «Dime por la mañana qué vence hoy» llega entonces solo los días en que vence algo; los demás no llega
  ningún mensaje ni se escribe nada. El historial dice que no había nada que contar solo cuando se leyó todo lo que la
  rutina tenía que leer. Si faltó algo, como una página elegida o la web, dice eso, y tras tres ejecuciones así seguidas
  recibes un aviso. También lo recibes cuando una fuente contenía texto dirigido a una IA y, tras la comprobación, no
  quedó nada que contar (docs/ROUTINES.md).
- Rutinas: **Solo lo que empieza pronto: en** tantos días, en **Más opciones**, deja que una rutina añada solo filas de
  los próximos días, de 1 a 366. Con 28, un concierto dentro de cuatro semanas se añade, y uno que es un día más tarde
  se deja fuera. La nota de la ejecución dice cuántas filas se dejaron fuera, y las nombra (docs/ROUTINES.md).
- Rutinas: **Dejar fuera la misma noticia de otro sitio web**, en **Más opciones**, añade una sola vez lo que dos sitios
  web cuentan con el mismo título, cuando entre sus fechas hay tres días como máximo. Más adelante, el mismo titular
  vuelve a ser noticia y se añade. Es para una rutina que reúne noticias de la web en una base de datos con una columna
  de URL, y que ni busca por tipos ni valora (docs/ROUTINES.md).
- Rutinas: cada entrada se puede valorar una sola vez. Elige **valorar solo las que no tienen valoración** en **Entradas
  que ya están**, y las ejecuciones ya no gastan solicitudes de IA en lo que valoraron antes. Borra una valoración, o
  pasa a una fecha posterior una entrada que ya había pasado, y se valora de nuevo (docs/ROUTINES.md).
- Rutinas: **Reunir las novedades del día en un solo aviso**, en **A quién se avisa**. Mientras un aviso de la rutina
  esté sin leer, el siguiente del mismo día se añade a él, donde antes lo sustituía. La notificación push y el correo
  siguen llegando con cada ejecución (docs/ROUTINES.md).
- Administración: **Administración › IA** muestra en **Tokens** cuánto usa la IA cada persona, hoy y en los últimos 7 y
  30 días; **Mostrar el chat y las rutinas por separado** lo desglosa. Los tokens son trozos de palabras, según los
  cuales facturan los servicios de IA. Se muestran tal como los contó el servicio, y las solicitudes que llegaron sin
  recuento se indican como tales; no se estima nada. La lista de ejecuciones los muestra para cada una. Escribe en los
  ajustes del asistente de IA, en **Administración › Plugins**, lo que cobra tu servicio por un millón de tokens leídos
  y escritos, y verás también cuánto costaron aproximadamente los últimos 30 días. Cada persona ve su propio uso en **Mi
  cuenta › IA**, sin el coste. Los recuentos se guardan 35 días (docs/AI_ASSISTANT.md).
- Servicio de IA: un ajuste **Ventana de contexto (tokens)** para un modelo en un servidor propio. Ollama a menudo lee
  solo unos miles de tokens a la vez y omite sin avisar el principio de un mensaje más largo, y al principio están las
  reglas. Con un número aquí, como 16 000, Ollama lo usa, y lo que envían el chat y las rutinas cabe en él. Su valor
  inicial es 0, que no cambia nada (docs/AI_ASSISTANT.md).
- Bases de datos: se pueden cambiar varias filas a la vez. Márcalas en una tabla, o marca sus tarjetas en el teléfono,
  pulsa **Editar** (un lápiz en un teléfono estrecho) y elige una columna y su valor: marca diez tareas como hechas, o
  pon a una persona en todas. Las personas, las filas relacionadas y las opciones de una columna de selección múltiple
  se pueden añadir, quitar o reemplazar, y **Vaciar las celdas** vacía la columna. Antes, una pregunta dice en cuántas
  filas cambia algo, y se cambian todas o ninguna. Después, **Deshacer**, en una línea sobre la tabla, devuelve a cada
  fila lo que tenía, salvo a las que alguien haya cambiado entretanto. Funciona con hasta 1000 filas a la vez, y las
  rutinas se ejecutan para cada fila que cambia, dentro de sus límites (docs/DATABASES.md).
- Botones: en el formulario de un botón, una pregunta del tipo **Opción** puede tomar sus opciones **De una columna** de
  una base de datos, para que nadie mantenga la misma lista dos veces. Una columna de selección, de selección múltiple o
  de estado da sus opciones, y una relación, las filas a las que lleva, con una búsqueda: «¿En qué grupo entrenas?»
  ofrece entonces los grupos que tiene hoy tu club de natación. En un enlace público, los visitantes ven los nombres de
  las opciones, y nunca filas (docs/BUTTONS.md).
- Botones: con **Varias opciones**, la respuesta a una pregunta así contiene más de una, si quieres con **Todas marcadas
  al principio**. Cada opción va por separado a una columna de selección múltiple o a una relación. Para una pregunta
  sobre una fecha hay **Empieza con hoy** (docs/BUTTONS.md).
- Botones: recibes un aviso cuando otra persona se hace cargo de un formulario público que publicaste, porque sus
  respuestas se ejecutan entonces con los permisos de esa persona (docs/BUTTONS.md).
- Páginas: **Crear las páginas nuevas a ancho completo**, en **Mi cuenta › Apariencia**, es para quien activa **Ancho
  completo** página tras página. Vale para las páginas, bases de datos, filas, notas de la bandeja de entrada y notas
  del día que creas. Lo que viene de una plantilla conserva el ancho de la plantilla (docs/EDITOR.md).
- Bases de datos: una fila abierta junto a la página muestra su portada. Quien puede editar la fila puede cambiarla
  allí, o poner una donde falta con **Añadir una portada** (docs/DATABASES.md).
- Importar: di de tus propias notas que son tuyas. Lo importado cuenta como algo de fuera, así que los cambios del
  asistente esperan tu confirmación siempre que lo ha leído. Marca **Esto lo he escrito yo** al importar archivos, un
  archivo CSV o desde Notion, y ya no esperan por ese motivo; para ello se abre ahora una pequeña ventana antes de
  importar un archivo CSV. Para lo que ya está, el menú de una página, una fila o una tabla tiene **Dejar de contar como
  de fuera…**, si tienes acceso total. Pregunta antes, porque la marca no se puede volver a poner
  (docs/AI_ASSISTANT.md).
- Plantillas: después de exportar una plantilla a un archivo, o de compartirla con todo el servidor, la aplicación dice
  cuántas de sus rutinas no están incluidas, y por qué (docs/EDITOR.md).
- Agentes de IA: pueden leer y escribir una página, y el contenido de una fila nueva, como el JSON del editor, para lo
  que Markdown no puede expresar: `read_page` lo da con `format: "json"`, y las herramientas de escritura lo aceptan
  como `content` (docs/MCP.md).
- Agentes de IA: `whoami` dice a un agente para qué cuenta trabaja, con nombre e id pero sin la dirección de correo, y a
  qué espacios llega. `update_page` también cambia el ancho completo, el modo compacto y la descripción de una base de
  datos, convierte una página en plantilla y la bloquea. Ninguna herramienta la desbloquea; un script con un token de
  escritura todavía puede (docs/MCP.md).
- Agentes de IA: herramientas nuevas copian una página o una fila, muestran lo que hay en la papelera y lo sacan de
  ella, crean plantillas de fila y eligen la predeterminada, y ordenan filas, columnas y vistas. `move_page` pone una
  página en un lugar concreto entre las demás o, una vez confirmado, en otro espacio. Las copias van sin los pasos de
  botones que llevan fuera de los espacios del token, y la respuesta lo dice (docs/MCP.md).
- Agentes de IA: con el plugin Mapa activado, un agente puede crear una columna para lugares, poner un mapa en una
  página y cambiarlo. También puede mantener las columnas lado a lado en el teléfono, y quitar una columna vacía de un
  grupo de tres (docs/MCP.md).
- API: `GET /api/workspaces/:id/pages` da los ajustes de cada página (`fullWidth`, `compact`, `locked`, `font`,
  `description`), y una fila nueva acepta `content` en lugar de `markdown`. Con un token de escritura se pueden copiar
  páginas y consultar la papelera de un espacio, y todas las columnas o todas las vistas de una base de datos se ordenan
  con una sola petición (docs/API.md).
- Plugins: el argumento del manejador de una ruta tiene `signal`, que se cancela cuando la persona se va antes de que
  termine la respuesta. `whispmind.ai.tellAnswer` avisa a las personas en sus dispositivos de que ha llegado una
  respuesta a una conversación de la que habían salido. `whispmind.ai.complete` da también los tokens usados,
  `whispmind.ai.quick` acepta con `askedAt` cuándo se hizo una pregunta por primera vez, y `ready()` de un panel dice si
  el plugin ya sabe si hay que mostrar el panel (docs/PLUGINS.md).

### Changed

- Asistente: lo que ya está no se añade otra vez por sí solo. Pide leche y pan cuando la leche está en la lista y sin
  marcar, y se añade el pan; para la leche, una tarjeta dice «Ya está en Compra: Leche», con **Añadir otra vez**. «Añade
  otra leche» y «añádela de todos modos» la añaden. Solo cuenta el mismo título en la misma base de datos, sin
  distinguir mayúsculas ni acentos, y solo mientras no esté hecho; donde las filas tienen fecha, también cuenta el día,
  de modo que un café de ayer y uno de hoy son dos entradas. Y «Marca la leche», cuando ya está marcada, recibe como
  respuesta **Ya está así** y no pide ninguna pulsación (docs/AI_ASSISTANT.md).
- Asistente: la ayuda integrada conoce las novedades de esta versión. Pregunta al asistente cómo cambiar varias filas a
  la vez, o por qué se perdió una ejecución de una rutina.
- Rutinas: un servicio que no responde durante unos minutos ya no hace que una rutina que se ejecuta a menudo se ponga
  en pausa. Cinco fallos seguidos solo la ponen en pausa si entre el primero y el último pasa media hora o más, y
  veinte, por poco tiempo que pase. Un webhook de una rutina se vuelve a llamar a los dos segundos cuando no se pudo
  conectar, o cuando el servidor de destino estaba demasiado ocupado (docs/ROUTINES.md).
- Rutinas: una rutina semanal o mensual cuya hora pasó mientras el servidor estuvo apagado más de un día muestra
  «Perdida» en su historial, y aparece en **Para revisar** hasta su próxima ejecución. **Repetir** la ejecuta ahora.
  Como antes, una hora perdida solo se recupera si no ha pasado más de un día (docs/ROUTINES.md).
- Rutinas: las ejecuciones que fallaron se quedan 7 días en el historial, hasta 20 de ellas, debajo de las 20 últimas, y
  el aviso de un fallo abre el historial en su ejecución. En una rutina que se ejecuta a menudo, una ejecución así
  desaparecía en menos de una hora (docs/ROUTINES.md).
- Rutinas: **Repetir**, en una ejecución que falló, dice lo que esa ejecución ya había hecho, como las filas que añadió,
  y pregunta antes de volver a hacer todos los pasos (docs/ROUTINES.md).
- Rutinas: un paso de IA se omite cuando quedan menos solicitudes del día de las que necesita para dar un resultado.
  Antes, la ejecución gastaba las últimas y fallaba. El historial dice que el presupuesto de IA está agotado, o que
  queda demasiado poco (docs/ROUTINES.md).
- Rutinas: una lista de más de 20 sitios web se conserva tal como la escribiste. Una línea bajo el campo dice que es
  demasiado larga, y la rutina se puede guardar en cuanto quitas algunos. Antes, los que venían después del número 20 se
  descartaban sin avisar (docs/BUTTONS.md).
- Agentes de IA: un agente que corrige una frase en una página ya no borra el resto. `replace_page_content` y
  `replace_page_section` dejan cada bloque como está cuando su Markdown vuelve sin cambios, con sus colores, columnas,
  archivos y menciones. Cuando un cambio rompería un bloque así, no se escribe nada y la respuesta nombra el bloque;
  `confirmLoss: true` acepta la pérdida. Un gráfico o un botón que está por sí solo en la página se queda en cualquier
  caso, y `read_page` nombra lo que su Markdown deja fuera. Los scripts consiguen lo mismo en la API con `"keep": true`
  (docs/API.md).
- Agentes de IA, scripts, botones y rutinas: el Markdown que envían puede contener bloques destacados (`> 💡 text` o
  `> [!note]`), desplegables, y texto resaltado y subrayado, como ya podía un archivo importado. Así, una página que se
  lee como Markdown y se envía de vuelta los conserva. Un resaltado vuelve en amarillo, porque Markdown no tiene
  colores. Una nota para la bandeja de entrada que empieza por una cita, un desplegable, código o una tabla conserva esa
  línea, y sus primeras palabras pasan a ser el título (docs/API.md).
- API: `expected`, en un cambio de una fila, acepta los nombres de columnas y opciones igual que `values`, y una columna
  que no existe o que se calcula se rechaza con `400`. Hasta ahora, en ambos casos la respuesta era siempre `409`
  (docs/API.md).
- Aplicación de Android: un enlace a otro sitio web se abre en el navegador del teléfono, y una dirección de correo, en
  la aplicación de correo: en una página, en una tabla y bajo una respuesta del asistente. Hasta ahora, el sitio web
  ocupaba el lugar de la página en la aplicación, o no pasaba nada. Iniciar sesión con SSO o conectar una cuenta de
  Google sigue haciéndose dentro de la aplicación (docs/DESKTOP.md).
- Velocidad: un servidor pequeño puede exportar un espacio grande. Con 2000 páginas y 5000 filas, la 6.3.6 fallaba
  incluso con 1 GB de memoria; ahora tarda entre 11 y 14 segundos y usa unos 210 MB, también con 512 MB, y mientras
  tanto el servidor atiende a los demás. Donde antes había memoria suficiente, una exportación tarda ahora hasta el
  doble. Si una de sus páginas se elimina definitivamente antes de que le toque, o una base de datos o una fila va a la
  papelera, la descarga se interrumpe: vuelve a iniciarla (docs/DEPLOYMENT.md).
- Velocidad: eliminar definitivamente una base de datos tarda menos de un segundo con 5000 filas, donde tardaba 4, y
  alrededor de un segundo con 20 000, donde tardaba 19 o más. Mientras dura, el servidor no responde a nadie. La galería
  de plantillas se abre sin leer cada plantilla compartida con todos sus archivos.
- Para quienes compilan la aplicación de escritorio por su cuenta: necesita Rust 1.94 o posterior (docs/DESKTOP.md).

### Fixed

- Asistente: «mañana», en una pregunta que no se responde hasta el día siguiente, como cuando la tarjeta sobre la web
  esperó toda la noche, sigue siendo el día después de tu pregunta (docs/AI_ASSISTANT.md).
- Asistente: cuando un modelo agota pensando toda la longitud de su respuesta, el chat y la ejecución de una rutina lo
  dicen, y nombran los ajustes que ayudan. El chat decía «La respuesta se cortó: es demasiado larga.» sin que hubiera
  ninguna respuesta (docs/AI_ASSISTANT.md).
- Asistente: vuelve por sí solo cuando la red falló justo al abrir la aplicación. Su botón faltaba hasta que recargabas,
  y la aplicación decía que el asistente no está configurado. En el menú de una selección, la página de inicio de sesión
  de un proxy ya no se toma por el texto de la IA.
- Asistente: una fila que todavía espera tu confirmación en una tarjeta no se escribe otra vez cuando pides algo más.
- Asistente: «Oui, et ajoute-le à ma liste» y «Sí, y luego…» se entienden como un sí a la tarjeta sobre la web. En
  español, los mensajes y los ajustes del asistente te tratan de «tú».
- Asistente: con un modelo en tu propia red, las respuestas largas ya no crecen más allá del espacio que tiene, y el
  progreso de una rutina ya no muestra lo que piensa el modelo mientras se ejecuta.
- Asistente: añadir un lugar en el mapa, o un resultado en el plugin de gestión de pruebas, ya no marca toda la tabla
  como una que rellena un calendario. En una tabla con esa marca, los cambios del asistente siempre esperan, y los
  webhooks que toman su dirección de una columna fallan. Las tablas que ya están marcadas se quedan así
  (docs/BUTTONS.md).
- Web: una página que no muestra nada sin scripts ya no ocupa el lugar de una con contenido, y ya no se piden las
  imágenes, tablas, presentaciones y grabaciones que haya entre los resultados. Un día escrito sin su año, como «sáb 14
  de marzo», recibe el año que la página guarda para él, y también se lee una lista que está junto a la parte principal
  de una página (docs/AI_ASSISTANT.md).
- Búsqueda: encuentra las páginas que mejor encajan y que además puedes ver, también cuando hay cientos de otras en la
  papelera o en espacios que no puedes leer. En ese caso podía no encontrar nada. Lo mismo vale para la búsqueda de un
  sitio publicado y para lo que encuentra el asistente, y una palabra con miles de resultados se encuentra varias veces
  más rápido.
- Rutinas: una rutina que espera a que un número pase a ser 1234.5 se ejecuta, escribas el decimal con punto o con coma.
  Con una coma, como en español, alemán o francés, no lo hacía nunca (docs/ROUTINES.md).
- Rutinas: una entrada cuyo nombre dio la IA con otra palabra, como «título» para una columna llamada «Nombre», ya no se
  añade como «Sin título». Un servidor que arranca con el reloj varios días atrasado ya no pierde el historial de sus
  rutinas. Y desactivar una rutina en su ventana ya no desplaza todo lo que hay debajo del interruptor.
- Bases de datos: el nombre de una base de datos dentro de una página se guarda mientras escribes, también si cierras la
  pestaña o no tienes conexión. Solo se guardaba al salir del campo.
- Bases de datos: un calendario muestra las entradas de un día según su hora, debajo de las que no tienen hora o vienen
  del día anterior. Las 18:00 podían aparecer encima de las 9:00, y una velada que pasa de medianoche, encima de la
  mañana. En el teléfono, las flechas se quedan junto a **Hoy**, y una hora ya no se parte en dos.
- Bases de datos: una galería con límite de filas en una vista vinculada vuelve a decir cuántas filas deja fuera, y
  ofrece mostrar más. Cuando no se puede eliminar una columna o una vista, la aplicación dice por qué; antes volvía a
  aparecer sin decir nada. Cuando se repite una plantilla de fila, el aviso a las personas mencionadas en ella nombra la
  fila nueva y no la plantilla.
- Páginas: cuando alguien cambia el nombre o el icono de una página, todos los que la tienen abierta lo ven enseguida.
  Un nombre puesto sin conexión aparece en todos los sitios donde figura, no solo en la barra lateral.
- Páginas: una página que sueltas entre otras en tu espacio personal se queda donde la sueltas. Podía acabar un puesto
  más arriba, o no moverse.
- Páginas: **Visitadas recientemente** ya no muestra filas que solo están abiertas en una pestaña, ni pone en primer
  lugar una página porque otra persona la renombró o la bloqueó mientras la tenías abierta.
- Páginas: un comentario que empiezas desde el menú de un bloque tiene el cursor en su campo. **Próximos eventos**, en
  una página compacta, se puede volver a plegar con **Contraer** (docs/EDITOR.md).
- Teléfonos y tabletas: la barra de arriba de una página cabe en la pantalla. Conserva el camino de vuelta a la página
  superior, el nombre de la página, una señal de la conexión y el menú **⋯**. Lo que no cabe en ella está en ese menú,
  junto con si la página está bloqueada, qué puedes hacer con ella y cuándo se editó por última vez. En el teléfono, el
  camino de vuelta no se podía tocar, y había botones cortados o unos encima de otros (docs/EDITOR.md).
- Teléfonos y tabletas: la línea que escribes, o que tocas, se queda por encima de la barra de formato. Las líneas para
  elegir personas, filas relacionadas y fechas, y **Por página** y **Por fecha** en **Tareas**, son lo bastante grandes
  para un dedo. El botón de ajustes de una cifra ya no tapa el mensaje que pide su base de datos. **Mi cuenta** señala
  la sección correcta después de que actives o desactives un interruptor. Al compartir una página se puede leer a quién
  vas a invitar.
- Botones: un nombre largo en un botón que se muestra en mosaico termina en tres puntos enteros. Estaban cortados, o
  quedaban encima de un guion.
- Con el teclado: cuando cierras un menú o un panel, sigues desde el botón que lo abrió. Hasta ahora, el siguiente Tab
  empezaba por el principio de la aplicación.
- Al escribir en japonés o en chino: el Intro que termina una palabra ya no elige una entrada, ni envía un comentario o,
  en Safari, una pregunta al asistente, ni guarda un nombre a medias. El Escape que descarta una palabra ya no cierra el
  menú, la fila o el asistente que rodea el campo.
- Sin conexión: cerrar sesión envía antes lo que todavía espera, tanto los cambios como lo que escribiste en las
  páginas, también en las que ya has cerrado. Cuando algo no se puede enviar, pregunta antes de que se pierda, y nombra
  las páginas. Hasta ahora se borraba sin avisar. Si no hay ninguna conexión, tu sesión sigue abierta, y todo sigue
  esperando (docs/DEPLOYMENT.md).
- Sin conexión: detrás de un túnel de Cloudflare, un servidor apagado cuenta como falta de conexión, y tus cambios lo
  esperan; la aplicación mostraba «Error 530». Un cambio hecho justo cuando caducaba la sesión de un proxy situado
  delante del servidor se conserva y se envía más tarde. Y se guarda lo que escribes justo después de volver a iniciar
  sesión en la misma pestaña (docs/DEPLOYMENT.md).
- Formularios públicos: cuando una opción se renombró o se eliminó mientras un visitante tenía el formulario abierto,
  este ofrece ahora lo que hay y conserva el resto de lo escrito. Hasta ahora, la respuesta se rechazaba hasta que se
  volvía a cargar la página.
- Importar y exportar: un espacio con más de 32 766 páginas se puede exportar; antes fallaba. El código dentro de una
  lista, también con líneas vacías, se lee como código en un archivo Markdown.
- Aplicación de escritorio en macOS: el espacio de **En este ordenador** se abre, donde la ventana podía mostrar «Not
  found» (docs/DESKTOP.md).
- Aplicación de escritorio en Linux: cuando activas el micrófono, dice que la aplicación no tiene acceso a él en ese
  sistema, y que un navegador sí. Nombraba un ajuste que no existe (docs/DESKTOP.md).
- Aplicación de Android: el widget con una lista ya no muestra una fila dos veces cuando su casilla desaparecía justo
  después de pulsarla.
- Con un navegador o un WebView demasiado antiguo para mostrar todos los colores, una línea sobre la página lo dice, y
  dice qué hay que actualizar. Algunos botones, como el de iniciar sesión, no se veían, y nada decía por qué
  (docs/DESKTOP.md).
- Plugins: el marco de un bloque cuyo plugin no está instalado ya no te pide recargar la página.
- Administración: el registro de actividad dice con palabras cuándo alguien se hizo cargo de un enlace público o de un
  formulario, o cuándo un formulario recibió una versión nueva.

### Security

- Una rutina o una plantilla recurrente guardada con un token de API solo llega, al ejecutarse, a los espacios del
  token, la ponga en marcha quien la ponga. Hasta ahora se ejecutaba con todos los permisos de su propietario, y con una
  columna de fórmula cambiada después podía poner al alcance del token un valor de otro espacio. Los ajustes de la
  rutina nombran los espacios; guardarla en la aplicación quita el límite. Lo que crea a partir de una plantilla va sin
  los pasos de botones que llevan fuera de esos espacios, y las columnas de botones, sin los pasos que avisan a
  personas. Las rutinas guardadas antes de la actualización, y los botones, no tienen este límite: repasa las rutinas y
  los botones que escribieron tus tokens (docs/API.md).
- El texto de un paso de IA ya no puede sustituir la dirección de un enlace que escribiste a su alrededor en una rutina.
  El texto se lee otra vez como lo leerá la página, y solo lleva a tus direcciones y a las que encontró la ejecución
  (docs/AI_ASSISTANT.md).
- Las palabras de otras personas siguen siendo suyas para el asistente cuando un botón de una página compartida las
  escribe en tus propias páginas, o cuando el asistente las copia allí tras **Aplicar** o **Insertar en la página**.
  Contaban como tuyas, y podían llevar entonces a un cambio que se hace enseguida (docs/AI_ASSISTANT.md).
- Con **Preguntas sobre todo lo que se puede leer** desactivado, el servicio de IA solo recibe los nombres, columnas y
  opciones de las bases de datos de la página abierta, y los de otra únicamente si tu pregunta la nombra
  (docs/AI_ASSISTANT.md).
- Una pregunta sobre archivos, como «¿Qué ha cambiado en README.md/CHANGELOG.md?», ya no deja que el asistente busque en
  la web sin la tarjeta que te pregunta. Se tomaba por una dirección web (docs/AI_ASSISTANT.md).
- Un formulario público cuyo enlace se quitó no se vuelve a abrir cuando alguien que aún tiene abiertos sus ajustes
  cambia la contraseña o la fecha de fin (docs/BUTTONS.md).
- La búsqueda ya no encuentra filas por el nombre de alguien cuya cuenta se eliminó. La actualización también quita esos
  nombres de los textos para la búsqueda que ya existen.

### Notas de Nootion para su 6.4.0 (2026-12-27), tal como se escribieron

#### Added

- Bases de datos: la acción **Editar** de la barra de selección también cambia las columnas de relación y de persona en
  todas las filas seleccionadas: añadir filas relacionadas o personas a las de cada fila, quitar algunas, reemplazarlas
  o vaciarlas; una relación bidireccional se actualiza en el otro lado (#150).
- Mi cuenta › Apariencia › **Crear las páginas a ancho completo**: las páginas, bases de datos, filas, notas de la
  bandeja de entrada y notas diarias que creas empiezan a ancho completo, en lugar de activar Ancho completo página
  tras página (#146). Cada página puede cambiarlo en su menú.
- Asistentes conectados por MCP: la herramienta `whoami` indica en nombre de qué usuario actúa la conexión (id, nombre,
  rol) y a qué puede acceder, para ponerse en una columna Persona o filtrar una búsqueda por autor (#147).
  `update_page` también cambia el ancho completo, la fuente y la descripción de una base de datos, y las herramientas de
  escritura aceptan el JSON del editor (`content`) para lo que Markdown no puede expresar; `read_page` lo da con
  `format: "json"`.
- API: la lista de páginas de un espacio da `fullWidth`, `locked`, `font` y `description` de cada página, y una fila
  nueva acepta `content` (el JSON del editor) además de `markdown`.

#### Fixed

- Aplicación de escritorio en macOS: el espacio en este ordenador se abre al iniciar en lugar de mostrar
  `{"error":"not_found","message":"Not found"}` (#151).
- El Markdown enviado por la API y las herramientas MCP conserva los bloques destacados (`> [!note]`, o una cita que
  empieza por un emoji), los desplegables `<details>`, el `==resaltado==` y el `<u>subrayado</u>`, como ya hacía la
  importación de archivos: una página exportada en Markdown y enviada de nuevo conserva su diseño (#145).
- MCP: `read_page` muestra los valores de cualquier fila; en una base de datos de más de 1000 filas, las que pasaban
  del millar parecían páginas normales (#148).

## [6.3.6] - 2026-12-29

Whispmind 6.3.6 da al asistente un solo chat. Ya no eliges entre **Rápida**, **Respuesta directa** y **Trabajar por
pasos**: preguntas, y el asistente decide qué necesita la pregunta. Responde enseguida, busca en tus páginas y bases de
datos, busca en la ayuda, busca algo en la web o hace el cambio que pediste, y mientras tanto muestra lo que está
haciendo. La web necesita tu sí: una tarjeta pregunta antes de la primera búsqueda, y **Siempre** pone fin a las
preguntas. El chat de voz dice que está buscando algo, pide ese sí en voz alta y escucha en el idioma que hablas. A una
rutina que busca en la web se le pueden indicar páginas que lee en cada ejecución.

Qué saber antes de actualizar: haz una copia de seguridad de la carpeta de datos. No hay migraciones: tus páginas, bases
de datos, conversaciones y ajustes se quedan como están, y nadie tiene que volver a iniciar sesión. Algunas cosas se
comportan de otro modo después. Desaparecen las tres formas de responder, junto con el selector sobre el campo, la
profundidad, la tarjeta antes de una ejecución y los botones que ofrecían trabajar por pasos. Una sola las sustituye:
busca por sí misma lo que una respuesta necesita, varias cosas a la vez y más de una vez, de modo que lo que se
trabajaba por pasos ahora se busca dentro de la respuesta. Las conversaciones anteriores siguen siendo legibles, y una
respuesta trabajada por pasos conserva su tarjeta. Para los administradores: el chat se rige ahora por los interruptores
de **Administración › IA**, que solo hablaban de ejecuciones. Donde **Permitir las ejecuciones de IA** y el interruptor
de la web están activados y hay un servicio de búsqueda configurado, el chat busca por sí mismo en la web y lee páginas,
para los miembros y nunca para los invitados; donde ambos estaban activados para el trabajo por pasos, esto vale desde
la actualización. A cada persona se le pregunta primero, en una tarjeta con **Sí**, **Siempre** y **No**: Sí vale para
la conversación, Siempre para todas, hasta que lo retire en los ajustes del chat. Donde uno de los interruptores está
desactivado, el chat no usa la web, y lo dice cuando se le pide. Una búsqueda del chat en la web cuenta como una
solicitud del día, igual que cada nueva vez que se consulta al modelo para una misma respuesta: una respuesta que busca
algo contaba una vez, y ahora cuenta dos o tres veces, o más con una pregunta difícil, de modo que un valor bajo de
**Solicitudes por persona y día** se alcanza antes. Una respuesta hace como máximo 4 búsquedas en la web, y una persona
como máximo 60 por hora. Las preguntas escritas se responden con el esfuerzo de **Esfuerzo de razonamiento: chat**, o
con el elegido para la conversación, mientras que la forma rápida usaba Bajo si no se había elegido ninguno: con ese
ajuste en Alto o Máximo, una respuesta empieza más tarde que antes una rápida, sobre todo a una pregunta difícil, y
cuesta más. Elige **Rápido** en una conversación, o baja el ajuste, para tener las respuestas de antes. Después de
actualizar, recarga todas las pestañas abiertas: una pestaña más antigua conserva hasta entonces sus tres formas, y sus
respuestas rápidas buscan en tus páginas, pero no en la web. La aplicación de Android y la de escritorio de la 6.3.5
siguen funcionando con el nuevo servidor. Para los plugins: las piezas del navegador para las tres formas siguen
exportadas tal como estaban, el argumento del manejador de una ruta tiene `session`, y un plugin que responde por sí
mismo con `whispmind.ai.quick` tiene que seguir sus rondas (consulta «Cambiado»). A una rutina que busca en la web se le
pueden indicar hasta cinco páginas web para leer en cada ejecución; ninguna lee más que antes hasta que alguien indique
alguna.

Volver a la 6.3.5 funciona, y no necesitas esa copia para ello: no se ejecutó ninguna migración, y la 6.3.5 arranca con
la carpeta de datos tal como está. Muestra las respuestas que escribió la 6.3.6 con su texto, sin la línea que dice qué
se buscó. Una respuesta que todavía espera un sí en su tarjeta aparece allí como una respuesta vacía: vuelve a hacer la
pregunta. Lo que cada cual eligió para la web, Siempre o el sí de una conversación, se ignora allí, igual que el idioma
elegido para la voz. Las páginas web indicadas a una rutina no las lee la 6.3.5, y se pierden cuando la rutina se guarda
allí.

### Added

- Asistente: el chat busca por sí mismo. Cuando no ha recibido lo suficiente para responder, el modelo pide lo que
  necesita, hasta cuatro cosas a la vez, y sigue con lo encontrado: pasajes y filas según unas palabras, una página o
  una fila entera, la tabla de una base de datos, las filas de ciertos días, una sección de la ayuda. «¿Qué decidimos
  sobre la calefacción, y está el fontanero en la lista de tareas?» lee la página y la tabla de una vez. Para una
  respuesta se consulta al modelo hasta 3 veces con **Rápido**, 5 veces con **Estándar** y 8 veces con **A fondo** y
  **Máximo** (docs/AI_ASSISTANT.md).
- Asistente: el chat busca en la web, donde los administradores lo permiten y hay un servicio de búsqueda configurado.
  «¿Cuándo abre la piscina el domingo?» busca, lee las mejores páginas y responde con sus números; las páginas figuran
  bajo la respuesta con su sitio, y se abren tras una pregunta. También se lee una dirección que esté en tu pregunta:
  «Resume https://example.org/horarios». El modelo nunca escribe una dirección por sí mismo: solo se lee lo que encontró
  una búsqueda de esta respuesta, o lo que tú escribiste (docs/AI_ASSISTANT.md).
- Asistente: antes de la primera búsqueda, una tarjeta pregunta **¿Buscar esto en la web?**, con las palabras que se
  buscarían y el servicio de búsqueda al que van, y con **Sí**, **Siempre** y **No**. Sí vale para la conversación,
  Siempre para todas. Un «sí» o un «no» escrito o dicho también responde a la tarjeta, y lo que digas además del sí se
  tiene en cuenta: «Sí, y añádelo a mi lista de la compra». No aparece ninguna tarjeta cuando tu pregunta nombra ella
  misma la web («busca en la web…», «googlea…») o contiene la dirección que hay que leer. En **Ajustes**, dentro del
  chat, **Consultas en la web** retira un Siempre, y **Retirar** el sí de una conversación, también para la respuesta
  que se está escribiendo. Un sí vale para el servicio de búsqueda para el que se dio, y una tarjeta se puede responder
  durante 12 horas (docs/AI_ASSISTANT.md).
- Asistente: una pregunta que dice que no se use la web se responde sin ella, hayas permitido lo que hayas permitido
  antes: «No busques en la web: ¿qué dicen mis notas sobre la piscina?» (docs/AI_ASSISTANT.md).
- Asistente: una respuesta muestra lo que está haciendo: una línea por cada búsqueda mientras dura, como «Buscando en la
  web» con las palabras buscadas, un reloj desde el primer segundo, y el texto a medida que se escribe. Cuando la
  respuesta está, las líneas se pliegan en una, como «Consultado en la web: example.org · 8 s», que al abrirse muestra
  las páginas leídas y dice por qué alguna no se leyó (docs/AI_ASSISTANT.md).
- Chat de voz: escucha en el idioma que hablas, que no tiene por qué ser el de la interfaz: el elegido en el dispositivo
  y, si no, el del dispositivo. Donde el dispositivo y la interfaz difieren, la ventana pregunta una vez **¿Qué idioma
  hablas?** y escucha en cuanto has elegido; muestra el idioma y te deja cambiarlo. La voz que lee y las frases propias
  de la voz lo siguen (docs/AI_ASSISTANT.md).
- Chat de voz: dice «Lo busco en la web.» cuando lo hace, y «Un momento más.» cuando tarda. Antes de la primera búsqueda
  pregunta en voz alta, con las palabras cuando son pocas, «¿Busco “horario de la piscina” en la web? Di sí o no. Sí
  vale para esta conversación.», y oye tu respuesta. La pantalla sigue encendida solo mientras el chat de voz está
  activo, donde el navegador puede mantenerla: con el micrófono apagado, se apaga como siempre (docs/AI_ASSISTANT.md).
- Rutinas: a una rutina que busca en la web se le pueden indicar hasta cinco páginas web que lee en cada ejecución,
  encuentre lo que encuentre la búsqueda, en **Más opciones**: **Leer siempre estas páginas**. Las copias y las
  plantillas vienen sin ellas. El campo de sitios web sigue siendo lo que era: una dirección escrita allí limita la
  búsqueda a su sitio, y no se lee por ello (docs/ROUTINES.md).
- Plugins: el argumento del manejador de una ruta tiene `session`, verdadero cuando la propia persona envió la petición
  desde la aplicación. `whispmind.ai.lookLimits` da los límites de lo que busca una respuesta.
  `whispmind.ai.namesTheWeb`, `refusesTheWeb` y `plainConsent` leen lo que una persona dice de la web. En el navegador,
  `ui.ai.consentWords(message)` lee un sí o un no breve, `ui.ai.plainConsent(message)` dice si no había nada más, y
  `ChangeCards` acepta `asking` (docs/PLUGINS.md).

### Changed

- Asistente: el chat tiene una sola forma de responder en lugar de tres. Desaparece el selector **Rápida**, **Respuesta
  directa**, **Trabajar por pasos** sobre el campo, junto con la profundidad de una ejecución, la tarjeta que preguntaba
  antes de una ejecución y los botones que ofrecían trabajar por pasos. Las pestañas **Esta página** y **Todo** se
  quedan: dicen a qué pertenece una conversación y qué recibe el asistente al principio. Las conversaciones anteriores
  siguen siendo legibles, y una respuesta trabajada por pasos conserva su tarjeta, sus pasos y sus cambios sugeridos
  (docs/AI_ASSISTANT.md).
- Asistente: una pregunta escrita se responde con el esfuerzo de razonamiento del chat, el ajuste **Esfuerzo de
  razonamiento: chat** del plugin o el elegido en la conversación, mientras que una respuesta rápida usaba Bajo si no se
  había elegido ninguno. Una pregunta dicha conserva Rápido si no se ha elegido ninguno. Un esfuerzo mayor deja además
  que el asistente busque más veces y durante más tiempo: todas las búsquedas de una respuesta disponen de 20 segundos,
  y de 45 con **A fondo** y **Máximo** (docs/AI_ASSISTANT.md).
- Asistente: cada vez que se consulta al modelo cuenta como una solicitud del día, también la segunda y la tercera vez
  para una misma respuesta, y lo mismo cada búsqueda del chat en la web. Una solicitud que el servicio no aceptó se
  devuelve. El modelo puede hacer buscar como máximo 4 cosas a la vez, una respuesta hace como máximo 4 búsquedas en la
  web y lee como máximo 8 páginas web, y una persona provoca como máximo 60 búsquedas en la web por hora
  (docs/AI_ASSISTANT.md).
- Asistente: los cambios de una respuesta se hacen en cuanto el modelo los escribe, antes de lo que pide buscar al mismo
  tiempo. «Añade leche a la lista de la compra y dime qué hay hoy» añade primero la leche, enseguida donde haces que los
  cambios se apliquen enseguida, y luego responde. Un cambio que se apoya en algo leído en la web siempre espera a
  **Aplicar**, igual que el que pides después de una respuesta así, como con «apunta eso»: el asistente vuelve a recibir
  esa respuesta, y así sabe qué es «eso» (docs/AI_ASSISTANT.md).
- Asistente: una respuesta es tan larga como la pregunta necesita: un dato, brevemente; más cuando pides más, un
  resumen, un plan o un borrador. Tras un dato da el número de su fuente, como [1], también para la página que está
  abierta.
- Asistente: una respuesta que se detiene, o cuya conexión se corta, conserva lo que cambió antes. El chat muestra los
  cambios con **Deshacer** y dice «Detenido. Lo que se cambió antes se queda, y se puede deshacer.»
  (docs/AI_ASSISTANT.md).
- Asistente: **Reintentar** nunca hace un cambio dos veces. Cuando una respuesta puso leche en la lista de la compra y
  luego falló el servicio de IA, el nuevo intento sigue con esa respuesta: la leche está una sola vez en la lista, y el
  resto de la respuesta se elabora de nuevo (docs/AI_ASSISTANT.md).
- Administración: **Administración › IA** dice qué abren sus interruptores para el chat. **Permitir que las ejecuciones
  busquen y lean en la web** se llama ahora **Permitir que el chat y las rutinas busquen y lean en la web**, **Permitir
  que los invitados inicien ejecuciones** se llama **Permitir que el chat haga cambios también para los invitados**, y
  la ayuda bajo **Permitir las ejecuciones de IA** y **Ejecuciones por persona y día** dice qué significan para el chat,
  que ya no inicia ninguna ejecución (docs/AI_ASSISTANT.md).
- Chat de voz: el botón grande detiene cualquier respuesta, también la que está buscando algo. «Hecho.» se dice en
  cuanto algo ha cambiado, y no al final de la respuesta. Es entonces cuando la voz dice cómo volver atrás: «Di
  “deshacer” para dar marcha atrás.» Pedir por voz el trabajo por pasos desaparece con los pasos (docs/AI_ASSISTANT.md).
- Web: el servidor lee cuatro páginas web a la vez, donde leía dos. El chat toma como máximo tres de ellas, para que una
  rutina siempre tenga su turno (docs/AI_ASSISTANT.md).
- Plugins: `whispmind.ai.quick` trabaja por rondas. Su `look()` desaparece: tras cada respuesta del modelo, `next()`
  hace lo que esta pide y dice si hay que llamar otra vez al modelo. La pregunta acepta `v`, `turns`, `lookMs`, `web`,
  `answerOf` y `said`, y `help` dice con `on` si se puede buscar en la ayuda. Las piezas del navegador para las tres
  formas (`RunMode`, `StepsButton`, `RunOffer`, `looksComplex`, `needsConsent`, `consentMemory`) siguen exportadas y sin
  cambios, aunque el chat del asistente ya no las usa (docs/PLUGINS.md).

### Fixed

- Asistente: cuando se le pedía buscar algo en la web, una respuesta rápida solo podía decir que eso necesitaría pasos.
  Ahora el chat lo busca. Donde no puede, dice por qué en una frase: no hay ningún servicio de búsqueda configurado, los
  administradores no lo han permitido, o los invitados no pueden.
- Asistente: un número entre corchetes que ninguna fuente tiene, como [2] bajo una respuesta con una sola fuente, se
  quita antes de guardar la respuesta. Lo mismo ocurre con los enlaces a direcciones que la respuesta no leyó, las
  imágenes y los nombres cortos que el modelo usa para filas y páginas. El código se queda como está escrito, igual que
  las direcciones de tu pregunta y los números que no son referencias, como `row[0]`. Vale también para una respuesta
  que se detuvo, y para lo que escribe **Insertar en la página** (docs/AI_ASSISTANT.md).
- Chat de voz: un cambio se nombra en el idioma que hablas. Con la interfaz en inglés y la voz en alemán, la voz decía
  «Added to Shopping: Milk.» y luego «Erledigt.»; ahora dice las dos cosas en alemán.
- Chat de voz: una respuesta que falla ya no corta la frase que se está diciendo. Se dice hasta el final, y luego el
  micrófono descansa.
- Chat de voz: una pregunta dicha ya no vacía el campo de texto. Lo que hay allí se queda, como una pregunta que se
  rechazó antes.
- Asistente: en español, los textos propios del chat te tratan de «tú» en todas partes, como el resto de la aplicación.
  Trece de ellos decían «usted».
- Seguridad: una dirección de la red local se rechaza también en su forma IPv6 traducida, como
  `http://[::ffff:0:10.0.0.8]/`, siempre que el servidor abre una dirección que alguien ha escrito.

## [6.3.5] - 2026-12-28

Whispmind 6.3.5 mejora las rutinas con IA y el asistente. Una rutina que busca entradas deja fuera lo que moviste a la
papelera, lo que todavía espera tu visto bueno y lo que ya ha pasado, y distingue el mismo nombre en dos ciudades o en
dos años. Una fecha o una hora fija se vuelve a intentar tras una caída breve, y una rutina cuya columna se eliminó se
pone en pausa y dice por qué. Las respuestas rápidas del asistente leen la tabla de una base de datos por la que
preguntas, pueden pedir las filas de otros días y dicen cuándo se dejó fuera un cambio. El trabajo por pasos recibe más
de lo que necesita, y los pasos de una ejecución dicen cuándo una página web se leyó en parte y por qué otra no se leyó.

Qué saber antes de actualizar: haz una copia de seguridad de la carpeta de datos. No hay migraciones: tus páginas, bases
de datos y ajustes se quedan como están, y nadie tiene que volver a iniciar sesión. Algunas cosas se comportan de otro
modo después. Una rutina ya no vuelve a añadir una entrada que moviste a la papelera, ni propone de nuevo lo que todavía
espera tu visto bueno. Si eliminaste una entrada antes de su día, la rutina deja fuera lo mismo también en otros días,
hasta tres meses después de su último día; elimínala definitivamente y la rutina la olvida. Cuando una rutina dice
después de qué fecha ha pasado una entrada, ya no añade lo que según esa fecha ya ha pasado. Cuando la dirección web de
una fila no se puede abrir, como en una prueba o cuando la escribió un formulario, una rutina que debía añadir filas a
partir de ella no añade ninguna, salvo que haya leído otra página web, y su ejecución se omite. Un resultado que hay que
revisar espera tu visto bueno cuando no se pudieron hacer las correcciones que necesitaba. Una rutina se pone en pausa,
y se avisa a su propietario, cuando una columna que la activa se eliminó o pasó a un tipo que no puede activarla. Una
fecha o una hora fija se vuelve a intentar a los 5 minutos, luego 15 minutos después y otros 45 después, cuando falla la
consulta del pronóstico o no hay ningún servicio de IA configurado en el momento de empezar. La ejecución de IA de una
rutina reintenta un paso cuatro veces cuando el servicio de IA está demasiado ocupado o caído, así que puede esperar
unos 19 minutos antes de omitirse, donde antes esperaba medio minuto. Las respuestas rápidas envían a un servicio de
internet configurado con su dirección, como DeepSeek, OpenRouter o Groq, tanto texto como a los demás servicios: hasta
unas cuatro veces más que antes, lo que puede costar un poco más por pregunta. Un modelo propio recibe lo mismo, salvo
que esté configurado como Ollama o que su dirección sea del propio servidor o de tu red local (ver «Cambiado»). Una
pregunta que contiene el nombre de una base de datos en palabras enteras envía también la tabla de esa base de datos. El
trabajo por pasos también envía más texto: con **A fondo**, lo leído va junto a las notas, y una pregunta de seguimiento
lleva más de la respuesta anterior. Una pregunta sobre todo espera como máximo 15 segundos a la búsqueda por
significado, 45 con Ollama o con una dirección propia, y después se responde por palabras. **Añadir columnas útiles**
añade ahora también una columna **Qué es**. Después de actualizar, recarga todas las pestañas abiertas: una pestaña
antigua no muestra ninguna de las líneas nuevas del chat ni de los pasos de una ejecución, y llama «En pausa tras
errores» a una rutina que se puso en pausa por una columna. La aplicación de Android y la de escritorio de la 6.3.4
siguen funcionando con el nuevo servidor.

Se puede volver a la 6.3.4, y para ello no necesitas esa copia: la 6.3.4 arranca con la carpeta de datos tal como está.
Las rutinas vuelven entonces a encontrar las entradas de la papelera, proponen de nuevo lo que espera tu visto bueno y
omiten enseguida una fecha o una hora fija cuando falta el pronóstico o el servicio de IA. Una rutina que se puso en
pausa por una columna sigue desactivada allí: la lista la muestra como desactivada, sin el motivo, y el registro de
actividad recoge su pausa como «Rutina en pausa tras errores repetidos». Una ejecución que se omitió por la dirección
web de su fila aparece como «Nada que ejecutar.» en el historial. Un resultado que espera tu visto bueno también se
puede aplicar allí: su nota nombra entonces lo que se dejó fuera por la papelera, por su fecha o por un resultado
anterior como si ya estuviera en la base de datos. La columna **Qué es** se queda, como una columna de texto cualquiera.

### Added

- Rutinas que buscan entradas: **Añadir columnas útiles** añade también una columna de texto **Qué es**, para unas pocas
  palabras sencillas sobre cada entrada, que la valoración lee. No se añade cuando la base de datos ya tiene una columna
  de texto que no es ni el motivo ni el lugar (docs/ROUTINES.md).
- Rutinas: una rutina se pone en pausa cuando una columna que la activa se eliminó o pasó a un tipo que no puede
  activarla: la fecha que espera, la columna que debe tomar un valor o una de las columnas cuyos cambios sigue. Se avisa
  una vez a su propietario, y la lista, el editor y el registro de actividad dicen por qué. Elige una columna en
  **Cuándo** y vuelve a activarla (docs/ROUTINES.md).
- Rutinas: recibes un aviso cuando una de tus ejecuciones aparece sin terminar al arrancar de nuevo el servidor, como
  tras un fallo o cuando un paso tardó más de lo que espera una parada, para que compruebes qué hizo. También se te
  avisa una vez cuando tres ejecuciones seguidas se omitieron porque 20 resultados esperan tu visto bueno o porque no se
  pudo leer ninguna página web (docs/ROUTINES.md).
- Asistente: una pregunta rápida que contiene, en palabras enteras, el nombre completo de una base de datos, como «¿Qué
  hay en la lista de la compra?» o «¿Cuántas tareas están abiertas?», se responde con la tabla de esa base de datos, con
  recuentos sobre todas sus filas. Así se leen dos bases de datos como máximo (docs/AI_ASSISTANT.md).
- Asistente: una respuesta rápida puede pedir también las filas de otros días, no solo las de los días cercanos a hoy,
  92 días como máximo: «¿Qué tengo en mayo?» se responde con las filas de mayo (docs/AI_ASSISTANT.md).
- Asistente: la tarjeta de un cambio nombra la fecha de su fila, para poder distinguir dos filas con el mismo nombre
  (docs/AI_ASSISTANT.md).
- Web: los pasos de una ejecución dicen **leída en parte** junto a una página web más larga que los 8000 caracteres que
  se leen de una, y al modelo se le dice que solo tiene el principio (docs/AI_ASSISTANT.md).
- Web: junto a una página que no se leyó, los pasos dicen por qué: el sitio la rechazó, la página no se encontró, tardó
  demasiado, no es una página web, está fuera de los sitios web permitidos o no tiene texto. Una búsqueda que funcionó y
  no encontró ninguna página dice **No se encontró nada.**, y una rutina que debía añadir filas de la web dice entonces
  que la búsqueda no encontró nada, y no que no funcionó (docs/AI_ASSISTANT.md).

### Changed

- Rutinas que buscan entradas: una entrada que moviste a la papelera ya no se añade de nuevo, y la nota de la ejecución
  dice que está en la papelera. Si la eliminaste antes de su día, lo mismo se deja fuera también en otros días, hasta
  tres meses después de su último día. Elimínala definitivamente y la rutina la olvida. Como lo que está en la papelera
  o espera tu visto bueno ocuparía el sitio de algo nuevo, a la IA se le piden otras tantas entradas más, 10 como máximo
  (docs/ROUTINES.md).
- Rutinas que buscan entradas: con una columna de ciudades en **Buscar cada tipo de**, el mismo nombre en dos ciudades
  el mismo día es una entrada para cada ciudad. Esto vale cuando la columna se llama como un lugar, por ejemplo
  «Ciudad», y ninguna columna de tipo Texto o Selección dice el lugar. Una ciudad así solo distingue las entradas: dos
  nombres encontrados para la misma ciudad se comparan como si no hubiera lugar (docs/ROUTINES.md).
- Rutinas que buscan entradas: a la IA que escribe las filas se le dicen hasta 200 opciones de una columna, en lugar de
  las 40 primeras, mientras sus nombres dejen sitio.
- Rutinas y asistente: un valor que la IA da para una celda se lee como lo escribe la gente: un día como 15.01.2027 o 15
  de enero de 2027, dos días como un periodo, un número como 2,5, 1 200 o 1.200,50, y ja, nein, oui, non, sí y sì. Un
  día sin su año sigue sin aceptarse. Tampoco se acepta un solo grupo de tres cifras tras una coma, como 3,141 o 1,000:
  puede ser un millar o tres decimales.
- Rutinas: una fecha o una hora fija ya no se omite enseguida cuando falla la consulta del pronóstico, o cuando no hay
  ningún servicio de IA configurado en el momento de empezar, como cuando el asistente está desactivado o se está
  reiniciando. Se vuelve a intentar a los 5 minutos, luego 15 minutos después y otros 45 después, mientras no sea
  demasiado tarde para ella. Entretanto, el historial dice que la ejecución espera su turno, lo que puede tardar cerca
  de una hora. Si antes de uno de esos intentos llega una hora posterior de la misma programación, solo se ejecuta la
  posterior. Si la rutina se desactiva, pasa a otra persona o se cambia cuándo se ejecuta o qué hace mientras la
  ejecución espera, esa ejecución se omite. Un cambio en una base de datos y una ejecución a mano se omiten enseguida,
  como antes (docs/ROUTINES.md).
- Rutinas: la ejecución de IA de una rutina reintenta un paso cuatro veces cuando el servicio de IA está demasiado
  ocupado o caído: a los 5 y 30 segundos, a los 3 minutos y a los 15 minutos, o tras el tiempo que pida el servicio,
  hasta 15 minutos. Antes lo intentaba dos veces, en medio minuto. Una fecha o una hora fija no recibe después ningún
  otro intento. El aviso tras tres ejecuciones omitidas dice que el servicio no respondió o estaba demasiado ocupado
  (docs/AI_ASSISTANT.md).
- Rutinas: cuando la dirección web de una fila no se puede abrir, como en una prueba o cuando la escribió un formulario,
  la nota de la ejecución dice que no se leyó. Una rutina que debía añadir filas a partir de esa dirección, y no leyó
  ninguna otra página web, no añade entonces ninguna: su ejecución se omite, y el historial dice por qué. Antes, una
  ejecución así seguía adelante y podía añadir filas solo con los valores de la fila (docs/BUTTONS.md).
- Asistente: una fila que una respuesta rápida pasa a otro día conserva su hora, y una con final su duración, también
  cuando indicas una hora nueva, salvo que digas otra cosa (docs/AI_ASSISTANT.md).
- Asistente: las filas que lee una respuesta rápida llevan su día de la semana, y se nombra el día de ayer, de modo que
  las preguntas sobre un fin de semana o «el viernes pasado» no exigen contar. Cuando busca algo, lee las bases de datos
  cuyos nombres encajan mejor con sus palabras, no las dos que se cambiaron por última vez.
- Asistente: «Dime…», «Muéstrame…» y, en inglés, alemán y francés, una pregunta sin signo de interrogación, como «Do I
  have anything on Friday», se toman por preguntas. Las peticiones corteses como «Können Sie…», «Tu peux…», «Me puedes…»
  y «Mi puoi…» se toman por peticiones, como ya pasaba con «Puedes…».
- Trabajo por pasos: cuando una ejecución puede sugerir cambios, se pide al modelo que nombre en su respuesta cada cosa
  que hay que añadir o cambiar, con sus valores, porque las sugerencias se escriben solo a partir de esa respuesta.
  Cuando la respuesta no cabe entera en una solicitud, como con un modelo pequeño y una respuesta larga, se escriben a
  partir de su principio, y una línea bajo la respuesta lo dice. Una sugerencia también puede cambiar las filas que la
  ejecución leyó en una base de datos, 60 como máximo y repartidas entre las bases de datos que leyó, con sus fechas y
  casillas a la vista; antes añadía filas nuevas junto a ellas o no sugería nada. Una fila que una sugerencia pasa a
  otro día conserva su hora, y una con final su duración (docs/AI_ASSISTANT.md).
- Trabajo por pasos: con **A fondo**, la respuesta se escribe a partir de lo leído además de las notas, siempre que
  ambas cosas quepan en una sola solicitud al modelo (docs/AI_ASSISTANT.md).
- Trabajo por pasos: una pregunta de seguimiento recibe la respuesta anterior por extenso, hasta 6000 caracteres, y un
  mensaje recortado lo dice. Los pasos que revisan y corrigen la respuesta reciben también la conversación, mientras
  haya sitio, de modo que «Resume eso» ya no se juzga como si no se apoyara en nada (docs/AI_ASSISTANT.md).
- Web: una búsqueda conserva una página una sola vez, se escriba como se escriba su dirección, con o sin `www.`, barra
  final o `utm_source`, y pide diez resultados para que queden cinco. Las direcciones que terminan en `.pdf`, `.jpg`,
  `.png`, `.zip`, `.ics` o `.docx` ya no se piden, porque solo se leen páginas web y texto sin formato
  (docs/AI_ASSISTANT.md).
- Web: para una rutina, se pide al modelo que formule sus búsquedas como palabras clave y no como una frase, que
  mantenga un lugar que nombren las instrucciones y que escriba «esta semana» como el mes y el año en que cae
  (docs/AI_ASSISTANT.md).
- Web: un sitio web escrito con `www.` en la lista propia de una rutina vale también para el mismo sitio sin `www.`
  (docs/BUTTONS.md).
- Web: cuando una página no se puede leer, las pocas líneas que el servicio de búsqueda dio de ella llegan al modelo
  como un extracto de un resultado de búsqueda, no como una página web. Una rutina ya no escribe filas a partir de un
  extracto así, ni las enlaza con esa página (docs/AI_ASSISTANT.md).
- Servicio de IA: las respuestas rápidas envían la página y la conversación completas a un servicio de internet
  configurado con su dirección, como DeepSeek, OpenRouter o Groq. Solo Ollama y las direcciones del propio servidor o de
  tu red local reciben el mensaje más corto, porque un modelo allí tarda en leer uno largo: `localhost`, una dirección
  privada como `192.168.1.20`, y un nombre sin punto o que termina en `.local`, `.lan`, `.internal`, `.home.arpa` o
  `.fritz.box`. Cualquier otra dirección recibe el mensaje completo, también cuando el modelo que hay allí es tuyo
  (docs/AI_ASSISTANT.md).
- Servicio de IA: el chat y el menú de la selección vuelven a preguntar por sí solos, una vez, a un servicio que está
  ocupado un momento: tras la espera que indique, si es de 3 segundos como máximo, o tras un segundo y medio. La
  solicitud cuenta una vez, y una espera más larga se dice enseguida (docs/AI_ASSISTANT.md).
- Servicio de IA: una pregunta sobre todo espera como máximo 15 segundos a la búsqueda por significado, 45 con Ollama o
  con una dirección propia, y después se responde por palabras, igual que las preguntas del minuto siguiente. Una
  indexación que falla espera más cada vez, hasta 15 minutos; antes lo intentaba de nuevo cada 15 segundos
  (docs/AI_ASSISTANT.md).

### Fixed

- Rutinas que buscan entradas: una rutina que pregunta antes ya no propone las mismas filas en cada resultado nuevo
  mientras uno anterior espera tu visto bueno: solo lo nuevo espera a su lado, y lo mismo vale para una valoración
  nueva. La nota de la ejecución dice cuántas sugerencias se dejaron fuera porque esperan, y no nombra ninguna. Cuando
  se aplica un resultado en espera y una de sus filas se añadió entretanto en otro día, la nota nombra ese día
  (docs/ROUTINES.md).
- Rutinas que buscan entradas: una rutina que dice después de qué fecha ha pasado una entrada, en **Pasada después de la
  fecha de**, ya no añade entradas cuya fecha en esa columna ya ha pasado. La nota de la ejecución las nombra
  (docs/ROUTINES.md).
- Rutinas que buscan entradas: una página que enumera un mismo nombre en varios lugares, como los mercados navideños de
  una región, da una entrada para cada lugar, y no solo para el primero. Un mercado que dura semanas ya no deja fuera a
  todos los demás cuyo nombre tiene una palabra más. Quedan límites. Cuando una columna de tipo Texto o Selección dice
  el lugar, un nombre de tres palabras o más en dos lugares el mismo día sigue contando como uno solo. Y de un nombre en
  dos lugares, el segundo se deja fuera cuando lo encuentra una ejecución posterior (docs/ROUTINES.md).
- Rutinas que buscan entradas: las entradas sin fecha que solo se distinguen por el año de su título, como «Guía fiscal
  2026» y «Guía fiscal 2027», se añaden como dos. Lo mismo encontrado como «Cine de verano» y como «Cines de verano» se
  añade una sola vez.
- Rutinas que buscan entradas: una rutina cuyas entradas están todas en el pasado, como una colección de artículos,
  podía encontrar los mismos artículos en cada ejecución y no llegar así a nada nuevo: a la IA no se le decía ninguna de
  ellas. Ahora se le dicen también las entradas pasadas que vinieron de las páginas que vuelve a leer, y se le piden
  otras (docs/ROUTINES.md).
- Rutinas que buscan entradas: con varios tipos, las filas de un tipo que se busca por sí solo ya no se pierden cuando
  la IA lo numera a su manera o deja su número vacío. Una entrada encontrada para dos tipos se añade al segundo cuando
  el primero ya tiene sus filas.
- Rutinas que buscan entradas: cuando una respuesta con filas se corta, las filas completas se conservan, y el resultado
  dice que se cortó. Antes, la ejecución preguntaba de nuevo o fallaba (docs/AI_ASSISTANT.md).
- Rutinas: a la IA de una rutina se le dice el día de la rutina como fecha de hoy, con su día de la semana; antes se le
  decía el del servidor. «Mañana» y «el sábado» cuentan ahora desde el mismo día que `{{today}}` (docs/BUTTONS.md).
- Rutinas: un resultado que hay que revisar espera tu visto bueno cuando la revisión pidió correcciones que no se
  pudieron hacer. Antes se escribía y se enviaba el texto sin corregir (docs/ROUTINES.md).
- Rutinas: mientras una base de datos está en la papelera, sus rutinas no se ejecutan, y nada cuenta como fallo; antes
  fallaban y se ponían en pausa. Una ejecución cuya fila se movió a la papelera antes de que le llegara el turno tampoco
  hace nada (docs/ROUTINES.md).
- Rutinas: una fecha o una hora fija que encontró demasiadas ejecuciones esperando su turno con la IA ya no se pierde:
  se ejecuta con la siguiente comprobación. Una hora fija ya no se ejecuta una segunda vez después de otras veinte
  ejecuciones de la rutina el mismo día, y tras una parada de más de un día, las que seguían esperando ya no se ejecutan
  con retraso (docs/ROUTINES.md).
- Rutinas: una rutina a horas fijas en una zona horaria que el servidor no conoce ya no detiene la comprobación de todas
  las rutinas que van después, ni estropea la lista de su propietario. No se puede activar hasta que se conozca su zona
  horaria.
- Asistente: con una base de datos abierta detrás del chat, una respuesta rápida lee sus filas y las cuenta. Antes
  tomaba la página abierta por vacía.
- Asistente: una respuesta rápida ya no toma una parte por el todo. Cuando hay más filas cercanas de las que recibió, se
  le dice cuántas, de qué base de datos y de qué días (docs/AI_ASSISTANT.md).
- Asistente: una continuación breve como «la de más tarde» o «ponla a las 15» encuentra las filas de las que trataba el
  turno anterior, también la que el asistente acaba de añadir o cambiar.
- Asistente: en una respuesta rápida, «hoy» y lo atrasado en los recuentos de una base de datos van por el día de la
  zona horaria de tu dispositivo, también cuando el servidor está en otra (docs/AI_ASSISTANT.md).
- Asistente: cuando el modelo pidió más cambios de los que se podían utilizar, una línea bajo las tarjetas dice cuántos
  se omitieron; antes el texto hablaba de todos. El chat de voz lee esa línea en voz alta. Cuando el asistente deshace
  el último cambio y el nuevo no se hace («No, que sea leche de avena»), la respuesta lo dice (docs/AI_ASSISTANT.md).
- Asistente: un deshacer que el modelo escribió después de sus cambios ya no se muestra como un error. Los cambios que
  escribió después de su texto sin la marca pedida ya no aparecen como JSON en bruto en el chat: la respuesta dice que
  no se cambió nada.
- Asistente: la sugerencia de trabajar por pasos ya no toma una fecha como «am 3. Mai» o una abreviatura como «z. B.»
  por el final de una frase.
- Trabajo por pasos: las sugerencias con una página larga o muchas filas ya no se cortan ni se pierden a los 16 000
  caracteres: el paso que las escribe tiene ahora sitio para 30 000.
- Trabajo por pasos: cuando el modelo no escribe nada como respuesta, se le pregunta una vez más antes de que la
  ejecución se rinda, si queda una solicitud disponible (docs/AI_ASSISTANT.md).
- Trabajo por pasos y rutinas: un dato correcto ya no se quita de una respuesta porque el paso que la revisa recibió
  menos de una fuente que aquello con lo que se escribió la respuesta. El resultado dice «Solo se leyeron algunas
  partes» siempre que una fuente se recortó por falta de sitio, también una fila de más de 30 000 caracteres, así que
  una rutina que lee muchas páginas web muestra esa línea más a menudo (docs/AI_ASSISTANT.md).
- Web: las páginas que un creador de sitios mete en un solo formulario, y las listas dentro de un formulario de filtros,
  volvían vacías y se mostraban como ilegibles. Ahora se leen, igual que los títulos de un acordeón escritos como
  botones.
- Web: una página que no indica su codificación y no es UTF-8 se leía con las tildes y las diéresis rotas. Ahora se lee
  como los navegadores leen una página así.
- Servicio de IA: una solicitud con más texto del que el modelo puede leer de una vez lo dice en el chat y en el menú de
  la selección, y qué ayuda: seleccionar menos texto o empezar una conversación nueva. Antes decía «HTTP 400» o que no
  quedaba crédito (docs/AI_ASSISTANT.md).
- Servicio de IA: el razonamiento que un servidor escribe en la propia respuesta, entre `<think>` y `</think>` antes de
  la respuesta, ya no aparece en el chat ni en el menú de la selección. Tampoco se inserta en la página ni se guarda con
  la conversación (docs/AI_ASSISTANT.md).
- Servicio de IA: cuando se rechaza la segunda solicitud de una respuesta rápida, la respuesta termina con el motivo, y
  no se cambia nada. Antes terminaba como una conexión cortada (docs/AI_ASSISTANT.md).

### Security

- Un servicio para la búsqueda por significado puede repetir en su mensaje de error la clave que se le envió. Ese
  mensaje se muestra a los administradores en el chat y se escribe en el registro del servidor, así que ahora la clave
  se sustituye antes por puntos. El registro anota una búsqueda por significado que falla cuando cambia su motivo, y ya
  no en cada pregunta (docs/AI_ASSISTANT.md).

## [6.3.4] - 2026-12-28

Whispmind 6.3.4 hace las páginas más cómodas en el teléfono: los botones pueden estar lado a lado o en mosaico, y las
columnas con cifras pueden quedarse una junto a otra. El mapa solo envía una dirección al servicio de búsqueda cuando tú
lo pides, y una pestaña o una aplicación más antigua ya no sobrescribe un botón configurado por una versión más nueva.
También cierra huecos en los botones, los tokens de API y lo que los navegadores guardan de una búsqueda (ver
«Seguridad»). Varias de estas ideas vienen del [fork de Nootion de borotj](https://github.com/borotj/Nootion) y están
escritas aquí de nuevo.

Qué saber antes de actualizar: haz una copia de seguridad de la carpeta de datos. No hay migraciones: tus páginas, bases
de datos y ajustes se quedan como están, y nadie tiene que volver a iniciar sesión. Después de actualizar, recarga todas
las pestañas abiertas y actualiza la aplicación de escritorio: solo las aplicaciones a partir de esta versión evitan
sobrescribir botones más nuevos. La aplicación de Android y la de escritorio de la 6.3.3 siguen funcionando con el nuevo
servidor. Si después faltan lugares en un mapa, o una rutina se detiene con «Ningún usuario se llama …», mira
«Cambiado».

Se puede volver a la 6.3.3, y para ello no necesitas esa copia: la 6.3.3 arranca con la carpeta de datos tal como está.
Los botones vuelven a estar uno debajo de otro, igual que las columnas en el teléfono. Un botón que alguien guarde allí,
o unas columnas en las que alguien escriba, pierden el nuevo ajuste.

### Added

- Los botones de una página pueden estar lado a lado o en mosaico, tres por línea, también en el teléfono: elige la
  **Posición** en los ajustes del botón. Las páginas públicas los muestran igual (docs/BUTTONS.md).
- Las columnas pueden quedarse lado a lado en el teléfono, para cifras, botones o barras de progreso: en un ordenador,
  abre el menú de un bloque de las columnas y activa **Mantener las columnas lado a lado en el teléfono**. Dos o tres se
  ponen una junto a otra, y cuatro o más, de dos en dos (docs/EDITOR.md).
- Mapa: pulsa otra vez **Cerca de mí** para salir. La marca desaparece, el mapa se queda donde está y la lista vuelve a
  seguir al mapa (docs/MAP.md).
- Mapa: el bloque, la columna **Lugar** y los ajustes están también en alemán, español e italiano. Se reconocen las
  columnas con nombres en estos idiomas, como Koordinaten, Standort, Latitud o Posizione.
- Para autores de plugins: `ui.focusOnOpen` y `ui.keepEditorUnfocused`, para campos y bloques en pantallas táctiles
  (docs/PLUGINS.md).

### Changed

- Mapa: lo que escribes en la búsqueda solo se envía al servicio de direcciones cuando pulsas Intro o **Buscar la
  dirección**, y ya no mientras escribes. Los lugares de tu lista siguen apareciendo enseguida, y el propio navegador
  lee las coordenadas y los enlaces de mapas.
- Mapa: una columna de texto solo cuenta como coordenadas si su nombre lo dice, como «Coordenadas», «GPS» o «My
  location», y ya no «Job position» o «Meeting place». Si faltan lugares después de actualizar, cambia el nombre de la
  columna o usa una del tipo **Lugar**.
- Botones y rutinas: un nombre o un correo que un paso escribe en una columna de personas solo encuentra a quienes
  conoce la persona con cuyos permisos se ejecuta: los de sus espacios, sus grupos y las páginas compartidas. A quienes
  están en la fila se los encuentra siempre. Los miembros pueden seguir dando el correo exacto de cualquiera que tenga
  una cuenta, los invitados no, y los administradores encuentran a todos. Si una rutina se detiene ahora con «Ningún
  usuario se llama …», escribe el correo exacto en su paso (docs/BUTTONS.md).
- El formulario público de un botón ya no muestra preguntas sobre personas. Los visitantes no podían responderlas, y una
  pregunta obligatoria les impedía enviar el formulario.

### Fixed

- Una pestaña abierta o una aplicación de escritorio de antes de una actualización ya no sobrescribe un botón
  configurado por una versión más nueva. El botón conserva su nombre y pide recargar o actualizar la aplicación. Sus
  ajustes solo se abren después de una pregunta, y al guardar también se pregunta si entretanto han llegado ajustes así.
  Esto vale para las aplicaciones a partir de esta versión (docs/BUTTONS.md).
- Un bloque que sueltas sobre un botón se coloca antes o después de él. Hasta ahora se quedaba donde estaba.
- Un nombre largo de un botón ya no empuja el acceso a sus ajustes fuera de la pantalla del teléfono.
- Mapa: mover una chincheta ya no sobrescribe una columna de texto como «Ubicación» o «Location» cuando las coordenadas
  están en latitud y longitud. Cambian los dos números, y los lugares nuevos también se escriben ahí.
- Mapa: se pueden buscar direcciones como «Flat 3, 10 Downing Street». Se tomaban por coordenadas. Y se leen los enlaces
  tal como los muestran openstreetmap.org y Google Maps.
- Mapa: cuando no se puede averiguar la dirección de un lugar nuevo, su ficha dice por qué y te deja intentarlo de
  nuevo. Cuando buscan demasiadas personas a la vez, el mapa lo dice enseguida, y una sola persona ya no hace esperar a
  todas las demás.
- Mapa: la dirección de un lugar nuevo ya no va a una columna de correos electrónicos. En el teléfono, los botones del
  mapa ya no se quedan coloreados después de tocarlos.
- Los archivos de un plugin están al día justo después de una actualización. El navegador podía conservar algunos
  durante un día.
- Aplicación de escritorio en Linux: los enlaces que abren una pestaña nueva se abren en tu navegador. Al hacer clic en
  algunos no pasaba nada. La aplicación también arranca cuando otro programa ocupa su nombre en el escritorio, y si la
  aplicación abierta no responde, un segundo arranque termina a los cinco segundos.
- Administración › Plugins: los lectores de pantalla leen el nombre del plugin en su interruptor. Estaba en francés en
  todos los idiomas.

### Security

- Si el formulario público de un botón escribe una respuesta en una columna de personas, cualquiera con su enlace podía
  averiguar si alguien tiene una cuenta. Ahora los visitantes reciben la misma respuesta en todos los casos: si no se
  encuentra a nadie, la celda queda vacía y la fila se añade. Una lista de nombres muy larga en una respuesta tampoco
  frena ya el servidor: una celda admite hasta 100 personas.
- Con un token de API limitado a algunos espacios se podía escribir un botón que llegaba a bases de datos y páginas de
  fuera de ellos en cuanto una persona lo pulsaba. En unos pocos casos también podía hacerlo una rutina. Ahora se
  rechazan ambas cosas, en los botones con `button_out_of_scope`. Los botones que configuró una persona se pueden volver
  a escribir con los mismos pasos, y una importación con un token omite los pasos que llevan fuera y lo indica en su
  informe. Los botones de antes de la actualización se quedan como están: si has dado tokens así, revisa los botones que
  escribieron. Lo que no se comprueba está en docs/API.md.
- El navegador ya no guarda copias de lo que encontraron las búsquedas: páginas, direcciones en el mapa, archivos de
  Nextcloud, personas buscadas por su correo, bloques sincronizados, lugares para el tiempo, el registro de actividad y
  búsquedas en páginas públicas. Es importante cuando varias personas usan el mismo ordenador. Las copias guardadas para
  usar la aplicación sin conexión se eliminan con la actualización; lo que el navegador tiene en su propia caché
  desaparece con el tiempo, o cuando la vacías.
- Aplicación de escritorio en Linux: un solo mensaje defectuoso de otro programa del mismo ordenador podía dejar la
  aplicación aislada del escritorio (RUSTSEC-2026-0724). Al abrirla de nuevo se quedaba colgada y ya no traía su ventana
  al frente. Así no se podía leer nada. Las demás aplicaciones y el servidor no están afectados.

## [6.3.3] - 2026-12-26

Con Whispmind 6.3.3, un administrador puede elegir dos servicios de voz: uno que entiende lo que dices y otro que lee
las respuestas en voz alta. Los dos se pueden probar en los ajustes, donde se ven los segundos que tardan. La versión
corrige además pequeños fallos de la aplicación, como la sombra gris de la barra lateral cerrada y los nombres de meses
que se superponían en la cronología.

Qué saber antes de actualizar: haz una copia de seguridad de la carpeta de datos. No hay migraciones: tus páginas, bases
de datos y ajustes se quedan como están, y nadie tiene que volver a iniciar sesión. Después de actualizar, recarga todas
las pestañas abiertas. La aplicación de Android y la de escritorio de la 6.3.2 siguen funcionando con el nuevo servidor.

Para volver a la 6.3.2 no necesitas esa copia: la 6.3.2 arranca con la carpeta de datos tal como está. No conoce el
segundo servicio de voz; hasta que vuelvas a actualizar, el primero lee las respuestas si tiene un modelo para ello y,
si no, lo hace el dispositivo.

### Added

- Las respuestas las puede leer en voz alta un servicio de voz distinto del que entiende lo que dices, cada uno con su
  dirección, su clave y su modelo. Configurado solo para leer, funciona junto con el reconocimiento de voz del navegador
  o del dispositivo. Sin una segunda dirección, todo sigue como estaba. La nota del chat y el chat de voz nombran los
  dos servicios (docs/AI_ASSISTANT.md).
- Los administradores pueden probar los servicios de voz en los ajustes del asistente: un botón hace leer una frase en
  voz alta y muestra lo que se ha entendido de ella, con los segundos que ha tardado cada paso. Las últimas pruebas se
  quedan en la página, para comparar dos servicios o modelos. Los modelos que ofrece un servicio se pueden elegir de una
  lista, y cualquier otro nombre se puede seguir escribiendo (docs/AI_ASSISTANT.md).

### Fixed

- La barra lateral cerrada ya no proyecta una sombra gris en el borde izquierdo de la página.
- La barra de formato desaparece en cuanto empiezas un comentario. Se quedaba sobre el texto hasta que hacías clic en
  algún sitio.
- Los comentarios ya no cortan «Editada a las …» en la parte superior de la página: se oculta mientras están abiertos.
- En un reloj de 12 horas, la hora ya no lleva un cero delante: 8:58 AM, no 08:58 AM.
- «Próximos eventos» ordena bien los eventos de un día también con un reloj de 12 horas. 1 PM aparecía antes que 9 AM.
- Cronología: los nombres de dos meses ya no se superponen cuando empieza pocos días antes de un mes nuevo.
- Activar una rutina ya no mueve todo lo que hay debajo del interruptor.
- La búsqueda del menú de bloques escribe «Convertir en: Título grande», sin espacio antes de los dos puntos. El enlace de
  los eventos sincronizados con un calendario tampoco lo lleva ya.
- Los accesos directos de la aplicación de Android al asistente dicen enseguida que no está configurado en el servidor,
  no a los diez segundos.
- En el teléfono, la barra sobre las tarjetas seleccionadas ocupa una sola línea en todos los idiomas.

## [6.3.2] - 2026-12-26

Whispmind 6.3.2 lleva tu día a la pantalla de inicio de un teléfono Android. Los widgets muestran tus citas, tus tareas
y una lista que tú eliges, por ejemplo la de la compra, y ahí mismo marcas lo que está hecho. Las opciones de una
columna se pueden preparar ahora en su menú, incluso antes de que haya entradas, y en el teléfono se pueden seleccionar
varias filas de una tabla a la vez. Lo que otra persona escribe en un bloque mientras lo arrastras ya no se pierde. Y en
una red ajena, como la de una cafetería, la aplicación de Android ya no consulta por su cuenta un servidor sin HTTPS;
hasta ahora enviaba con ello también tu sesión.

Qué saber antes de actualizar: haz una copia de seguridad de la carpeta de datos. Esta vez no hay migraciones: tus
páginas y bases de datos quedan como están, y nadie tiene que volver a iniciar sesión. Después de la actualización,
recarga todas las pestañas abiertas y actualiza también la aplicación de escritorio. Los widgets necesitan tanto el
servidor como la aplicación de Android de esta versión. Instala el nuevo .apk encima del anterior: tus servidores y
ajustes se conservan. Después, abre la aplicación una vez. Si la dirección de tu servidor empieza por `http://`, la
aplicación solo vuelve a pedirle notificaciones a partir de ese momento; hasta entonces muestra únicamente los
recordatorios que ya tiene. Si un programa tuyo cambia filas con la API: hasta ahora `expected` se pasaba por alto, y
desde esta versión es una condición. Si una celda contiene otra cosa, no se escribe nada y la respuesta es
`409 cells_changed`.

Para volver a la 6.3.1 no necesitas esa copia: la 6.3.1 arranca con la carpeta de datos tal como está, y lo que hayas
escrito entretanto se conserva. Recarga entonces todas las pestañas abiertas. La aplicación de Android puede quedarse:
sus notificaciones siguen llegando, y sus widgets dicen que el servidor necesita una actualización. Los errores que esta
versión corrige en el servidor y en las páginas vuelven entonces, y `expected` se pasa por alto de nuevo.

Esta versión reúne además lo que resulta útil aquí de la versión 6.3.1 de Nootion, escrito de nuevo. Whispmind 6.3.1 no
la contenía, aunque lleva el mismo número: solo tenía cambios propios de Whispmind. Las notas de Nootion para su 6.3.1
siguen bajo un título propio, tal como Nootion las escribió. Tres cosas que describen son distintas aquí: una página con
bloques que la aplicación no conoce se puede seguir editando alrededor de ellos, como ya ocurre desde Whispmind 6.3.0;
cuando al arrastrar queda una sola columna, sus bloques se quedan en ella, a todo el ancho; y la barra encima de las
tarjetas seleccionadas en el teléfono no tiene **Editar**. Los números como (#143) son los del gestor de incidencias de
Nootion.

### Added

- La aplicación de Android tiene widgets para la pantalla de inicio: **Hoy**, con citas, tareas y recordatorios;
  **Tareas**, donde las marcas; y **Acceso rápido**, para una nota, la búsqueda y el asistente. Mantén el dedo en la
  pantalla de inicio, elige *Widgets* y busca Whispmind. Si mantienes pulsado el icono de la aplicación, aparecen *Nueva
  nota*, *Buscar*, *Tareas* y *Asistente*. Las citas vienen de los calendarios de tu página de inicio. Un teléfono
  perdido cuya sesión cierras sigue mostrando sus widgets hasta que conecte con el servidor, durante 7 días como máximo
  (docs/DESKTOP.md).
- Otro widget de la aplicación de Android, **Una lista**, muestra una vista de una base de datos en la pantalla de
  inicio, como una lista de la compra o ideas ordenadas por su valoración, con hasta dos columnas junto al nombre. Si la
  base de datos tiene una casilla o un estado, marcas las entradas ahí mismo. Al ponerlo en la pantalla de inicio, elige
  la base de datos y la vista, o pulsa simplemente *Listo* (docs/DESKTOP.md).
- **Opciones** en el menú de una columna: las de una columna de selección, selección múltiple o estado se escriben ahí
  una tras otra con Intro, también en una base de datos vacía y desde una propiedad en la página de una fila. Hasta
  ahora una nueva solo se podía escribir en una celda. Una opción que ninguna entrada tiene se elimina enseguida; para
  las demás, la pregunta dice cuántas entradas la tienen. En el teléfono, cada botón es lo bastante grande para un dedo
  (docs/DATABASES.md).
- En el teléfono, donde una tabla se muestra como tarjetas, se pueden seleccionar varias filas: una pulsación larga
  marca una tarjeta y, después, un toque marca o desmarca otras en lugar de abrirlas. Una barra que queda a la vista
  dice cuántas son, las selecciona todas o las mueve a la papelera (docs/DATABASES.md).
- Donde una rutina pide una columna con opciones, **Nueva columna con opciones** crea una: escribe un nombre y las
  opciones, separadas por comas o con Intro. Para lo que te gustó, un clic añade la columna **Opinión** con «Bien» y «No
  es para mí», y **Añadir columnas útiles** también la añade; una rutina que la tiene en cuenta te deja a ti rellenarla
  (docs/ROUTINES.md).
- Con la API se puede cambiar una fila con la condición de que sus celdas sigan teniendo lo que viste: `expected` en
  `PATCH /api/databases/:id/rows/:rowId` (docs/API.md).

### Changed

- La búsqueda del menú de un bloque también encuentra por su nombre en inglés aquello en lo que se puede convertir, como
  el menú «/», y no tiene en cuenta los acentos: «callout» encuentra el bloque destacado en cualquier idioma.
- Cuando se instala un plugin mientras una página está abierta, sus bloques aparecen en ella por sí solos. Hasta ahora
  había un marco en su lugar hasta que se recargaba la página.
- Las opciones de una columna de selección, selección múltiple o estado tienen un solo nombre en la aplicación: en el
  menú de la columna, en el menú de una celda, en los pasos de botones y rutinas, en los mensajes y en las guías. En
  español ya era así; en inglés, alemán, francés e italiano había dos palabras.
- Bibliotecas actualizadas: el editor (Tiptap 3.35.3) con su edición en directo (@tiptap/y-tiptap 3.3.3) y React Query
  5.108.9.

### Fixed

- Lo que otra persona escribe en un bloque mientras lo arrastras se mueve con él. Hasta ahora se perdía y, si la otra
  persona había eliminado el bloque entretanto, al soltarlo desaparecía el bloque siguiente. Lo mismo vale para varios
  bloques y para el texto seleccionado.
- Cuando dos personas escriben a la vez en el mismo párrafo o bloque de código, las letras de una de ellas ya no salen
  en orden inverso.
- El asa junto a la primera línea de un bloque destacado o de una cita, o junto al título de un desplegable, mueve el
  bloque entero. Hasta ahora esa línea salía sola del bloque, como texto simple (docs/EDITOR.md).
- El asa de una línea dentro de una cita, de un desplegable o de una lista dentro de otra se queda en su sitio mientras
  el puntero va hacia ella. Antes saltaba al bloque que la rodea, que era el que se arrastraba. Entre dos columnas, la
  barra que cambia su ancho ya no queda encima del asa.
- Una columna de la que se saca el último bloque desaparece. Hasta ahora se quedaba vacía. Las demás columnas se
  reparten su espacio, y en su texto no cambia nada, tampoco cuando otra persona está escribiendo en él
  (docs/EDITOR.md).
- Marcar una tarea en **Tareas** ya no puede marcar otra con el mismo texto pero otra fecha, cuando su página cambió
  después de mostrarse la lista. La lista dice entonces que la tarea cambió, como ya hacía cuando el texto es distinto.
- En una exportación a Markdown, el código, una ecuación o un enlace en la celda de una tabla ya no rompe la tabla
  cuando contiene una barra invertida delante de un `|`, como en `grep "a\|b"`: algunos programas leían ahí una celda de
  más. Un salto de línea en una celda sigue siéndolo; hasta ahora se convertía en espacios. Al importar un archivo así,
  un `<` del texto ya no recibe una barra invertida delante, y el código que contiene un acento grave queda como estaba.
  En el Markdown que envía un programa, `<br>` en una celda también vale como salto de línea.
- Con un navegador muy antiguo, o con un Android System WebView muy antiguo en la aplicación de Android, la página de un
  servidor se quedaba en blanco sin decir nada, y con los más antiguos no aparecía ni la lista de servidores de la
  aplicación. Ahora una frase en tu idioma dice qué es demasiado antiguo y qué hay que actualizar. El WebView más
  antiguo que funciona es la versión 111 (docs/DESKTOP.md).
- Cuando el navegador no permite activar las notificaciones, por ejemplo en una ventana privada, la página
  **Notificaciones** dice en tu idioma cuál puede ser la causa y qué hacer. Hasta ahora mostraba el texto del propio
  navegador, en inglés.
- Cuando el dispositivo cambiaba entre claro y oscuro con la aplicación de Android abierta, las franjas detrás de la
  barra de estado y de los botones de navegación conservaban el color anterior hasta el siguiente inicio. Ahora cambian
  a la vez, junto con los símbolos y botones que contienen.
- Cuando se combinan dos opciones de una columna mediante la API o MCP, las rutinas también se ajustan, como las vistas y
  los formularios: las que buscan cada tipo en ella o tienen en cuenta lo que sus opciones dicen de una entrada, y las
  que se ejecutan cuando toma la opción combinada o tienen una condición sobre ella. Hasta ahora la perdían, igual que
  las entradas que esperaban tu visto bueno.
- Una rutina que nombra una opción eliminada entre sus tipos o sus marcas, o una vista eliminada cuyas entradas valora,
  se incluye en un archivo de plantilla, sin ellas. Hasta ahora faltaba sin decir nada. Una rutina a la que no le queda
  ningún tipo sigue quedándose fuera (docs/EDITOR.md). Al guardar una rutina también se quitan las opciones eliminadas,
  mientras quede alguna.
- Cuando una aplicación anterior a la versión 6.3.1 guarda la rutina de otra persona, el interruptor **Usar lo que
  escribí sobre mí** queda desactivado. Hasta ahora la rutina tenía en cuenta lo que su nuevo propietario había escrito
  sobre sí mismo, sin que lo hubiera elegido (docs/ROUTINES.md).
- El informe de una importación cuenta para cada archivo por separado lo que se dejó fuera, también cuando dos
  archivos comprimidos contienen un archivo con la misma ruta. Un archivo HTML de más de 5 MB que se corta dentro de
  un comentario ya no trae lo que está escrito en ese comentario.
- Una celda de un CSV que nombra dos veces la misma opción para una columna de selección múltiple, como «Rojo, rojo», la
  recibe una sola vez.

### Security

- La aplicación de Android pide las notificaciones a un servidor sin HTTPS solo en la red en la que lo abriste por
  última vez. Hasta ahora las pedía en todas las redes en las que estaba el teléfono, y enviaba también tu sesión: en
  una cafetería podía recibirla otro dispositivo que tuviera allí la dirección de tu servidor. Los recordatorios que el
  teléfono ya tiene siguen llegando a su hora. Las redes configuradas igual no se pueden distinguir: solo HTTPS protege
  de verdad (docs/DESKTOP.md).
- Alguien con una cuenta podía dejar sin memoria un servidor pequeño, y así detenerlo, con un solo archivo de plantilla:
  uno de algunos megabytes hecho de muchísimos bloques diminutos. Un archivo de plantilla contiene ahora como máximo
  120.000 bloques y fragmentos de texto, contando todas sus páginas, y menos si son largos o si muchos de ellos tienen
  varios estilos o ajustes; un servidor con más de 512 MB acepta más, en proporción. Uno más grande se rechaza, con ese
  número y lo que hay que hacer. Una plantilla exportada de una página tan larga como la que crea una importación sigue
  entrando, y las largas entran más rápido (docs/EDITOR.md).
- Otros dos archivos podían ocupar un servidor durante minutos, en los que no respondía a nadie: un CSV importado en
  una base de datos con muchísimos nombres distintos para una columna de selección o de selección múltiple, y un
  archivo Markdown o HTML con una ruta muy larga y muchísimos enlaces. Ambos tardan ahora uno o dos segundos.

### Notas de Nootion para su 6.3.1 (2026-12-25), tal como se escribieron

#### Fixed

- Abrir una página ya nunca borra los bloques que la aplicación no conoce. Una ventana abierta antes de instalar (o
  actualizar) un plugin borraba sus bloques de la página para todos en cuanto la mostraba; ahora vuelve a cargar los
  plugins y los muestra. Los bloques de un plugin desinstalado se conservan como marcadores en lugar de borrarse, y los
  bloques de una versión más reciente de Nootion dejan la página en solo lectura hasta que se recarga. Lo mismo en los
  bloques sincronizados.
- Arrastrar un bloque destacado, un bloque de cita o un desplegable por el asa de su primera línea mueve el bloque
  entero. Esa línea salía sola del bloque, como texto simple: el bloque destacado desaparecía entonces, y el título de un
  desplegable dejaba atrás un desplegable sin título.
- Sacar el único bloque de una columna elimina la columna que deja vacía; si solo queda una columna, sus bloques ocupan
  el lugar de las columnas, como ya hacía Retroceso en una columna vacía.
- La búsqueda del menú **Convertir en** encuentra también cada tipo de bloque por su nombre en inglés y otras palabras,
  como el menú «/» («callout» encuentra el bloque destacado), e ignora los acentos.
- Teléfonos: las tarjetas de la vista de tabla se pueden seleccionar (#143). Una pulsación larga marca una tarjeta,
  después un toque marca o desmarca otras en lugar de abrirlas, y la barra de selección (editar, seleccionar todo,
  borrar) aparece encima.

## [6.3.1] - 2026-12-26

Whispmind 6.3.1 ayuda a las rutinas a encontrar más de lo que te gusta, mantiene tu sesión abierta y lleva las
notificaciones a la aplicación de Android. Una rutina que busca algo en la web, por ejemplo eventos cerca de ti, ahora
puede encontrar varios de cada tipo, dejar fuera los duplicados, anotar precios y fechas de fin, y valorar cada hallazgo
según tus gustos. **Sobre mí** le dice una vez al asistente lo que te gusta. En los botones y las rutinas, los valores
aparecen con su nombre en lugar de entre llaves. Ves dónde has iniciado sesión y puedes cerrar la de un teléfono
perdido. Y Whispmind tiene un logotipo nuevo.

Qué saber antes de actualizar: haz una copia de seguridad de la carpeta de datos. Las migraciones 0087 a 0089 se
ejecutan en el primer arranque. Hacen sitio para el texto sobre ti, las valoraciones de las rutinas, los nombres
anteriores de las columnas, y el dispositivo y las notificaciones de cada inicio de sesión. También quitan los
dispositivos de las cuentas desactivadas de la lista de los que reciben notificaciones. Tus páginas y bases de datos
quedan como están, y nadie tiene que volver a iniciar sesión. Después de la actualización, recarga todas las pestañas
abiertas y actualiza también la aplicación de escritorio y la de Android: las notificaciones de la aplicación de Android
necesitan tanto el servidor como la aplicación de esta versión.

Para volver a la 6.3.0, restaura esa copia. Sin ella, la 6.3.0 también arranca, y tus páginas siguen ahí. Pero una
rutina se ejecuta entonces solo en su primer horario, no busca por tipos y no valora nada, y quien la guarde allí pierde
esos ajustes. Los botones de las páginas ya no encuentran una columna por un nombre anterior. Las sesiones ya no se
prolongan, y un dispositivo cuya sesión se ha cerrado sigue recibiendo notificaciones.

### Added

- Una rutina que añade filas encontradas en la web puede buscar varias de cada tipo: en **Buscar cada tipo de**, elige
  una columna con opciones, por ejemplo Música, Comida y Teatro. Cada opción tiene sus propias búsquedas y hasta tantas
  filas como digas, 30 en total como máximo. El historial y el mensaje dicen cuántas hubo de cada tipo
  (docs/ROUTINES.md).
- Los duplicados se quedan fuera: lo mismo con un nombre algo distinto, en otra página o en otro día se añade una sola
  vez, lo que ya está se deja fuera, y la nota de la ejecución lo nombra. La IA sabe lo que ya está. Una fecha recibe su
  final cuando la página lo da, y un precio va a una columna de importe, en su moneda, solo si aparece en lo que se
  leyó. **Añadir columnas útiles** crea las columnas para todo esto con un clic (docs/ROUTINES.md).
- Una rutina puede valorar sus entradas de 0 a 100 según lo que te gusta, con un motivo breve, y valora de nuevo las que
  ya están en cada ejecución: una vista ordenada por la valoración muestra lo mejor primero. Un número que escribas tú
  se queda, y lo que ha pasado baja a 0 (docs/ROUTINES.md).
- **Sobre mí**, en **Mi cuenta › IA**: escribe una vez lo que te gusta, lo que comes, para quién organizas y lo que
  nunca se debe proponer. El asistente lo tiene en cuenta en cada chat, y una rutina cuando se lo permites. En la
  aplicación solo tú puedes leerlo, y ninguna búsqueda web sale de él. La sección se llamaba «Actividad de la IA»
  (docs/AI_ASSISTANT.md).
- La aplicación de Android muestra notificaciones. Abre **Notificaciones** en la aplicación y elige **Recibir
  notificaciones en este dispositivo**, en cada servidor del que las quieras. Los recordatorios llegan a su hora,
  también con la aplicación cerrada y sin conexión. Las menciones, las respuestas y los mensajes de rutinas y botones
  llegan en un cuarto de hora aproximadamente. La aplicación pregunta a tu propio servidor, también por `http://`: no
  interviene ningún servicio push de Google ni de nadie más. Hacen falta la aplicación y el servidor de esta versión
  (docs/DESKTOP.md).
- Una rutina puede ejecutarse en varios horarios: *Añadir otro horario*, en **Cuándo**, le da hasta 10. Otro horario
  vale los mismos días que el primero o tiene sus propios días. Así, una rutina puede ejecutarse cada día a las 08:00,
  12:00 y 15:00, o cada día a las 08:00 y los sábados también a las 12:00. Si se pierden varias ejecuciones mientras el
  servidor está apagado, solo se recupera la última. Un horario que había pasado hacía más de diez minutos al elegirlo,
  o al volver a activar la rutina, ya no se ejecuta enseguida, sino la próxima vez que llega. El día en que empieza el
  horario de verano, una rutina diaria se ejecuta ahora a su hora, y no hasta una hora más tarde (docs/ROUTINES.md).
- **Mi cuenta** tiene una nueva sección, **Dónde has iniciado sesión**. Muestra tus dispositivos, por ejemplo «Chrome en
  Android» o «Aplicación Whispmind en Android», desde cuándo tienes allí la sesión iniciada y cuándo abrió cada uno la
  aplicación por última vez. **Cerrar sesión** acaba con uno de ellos, y **Cerrar sesión en todos los demás** con todos
  menos el que estás usando: al momento y sin cambiar la contraseña. Así puedes cerrar la sesión de un teléfono perdido.
  Las páginas que guardó para usarlas sin conexión siguen en él, y la aplicación de Android sigue mostrando los
  recordatorios que ya tiene, durante 14 días como máximo, hasta que conecte con el servidor (docs/DEPLOYMENT.md).
- Un cálculo con una fecha ya no hay que escribirlo como fórmula: **Cálculo…**, en la lista de valores, lo compone con
  listas, un día más o menos tantos días, semanas o meses, y muestra lo que da. Cualquier otra fórmula también se puede
  escribir allí, con las columnas y funciones para elegir (docs/BUTTONS.md).

### Changed

- Tu sesión sigue abierta mientras uses la aplicación. Antes terminaba 30 días después de iniciarla, por mucho que la
  usaras. Ahora, cuando abres la aplicación o vuelves a ella y quedan menos de tres semanas, vuelve a durar 30 días
  desde ese momento, hasta un año como máximo desde que iniciaste sesión. Una sesión iniciada con el inicio de sesión
  único sigue terminando cuando lo decide tu organización. Para cerrar las sesiones de tus otros dispositivos, mira más
  arriba **Dónde has iniciado sesión** (docs/DEPLOYMENT.md).
- En los textos de los botones y las rutinas, un valor como una columna, la fecha de hoy o una respuesta del formulario
  aparece ahora con su nombre en lugar de `{{llaves}}`. **Insertar un valor**, o `@`, abre una sola lista con búsqueda y
  ejemplos, también en los botones; al pulsar un valor se ve qué es, y una señal de aviso indica que allí no se
  escribiría nada. Lo que se guarda es lo mismo que antes, y **Mostrar como texto** devuelve las llaves
  (docs/BUTTONS.md).
- Un botón dice cuándo uno de sus pasos se ha ejecutado pero ha dejado algo fuera: un valor que ya no existe, o personas
  a las que no se avisó. Una rutina anota en su historial el valor que falta.
- **Un logotipo nuevo**: un pájaro y un rostro de perfil sobre un fondo que va del turquesa al azul, en lugar de la «w»
  dibujada. Lo ves en la página de inicio de sesión, en la pestaña del navegador, en las aplicaciones para móvil y
  ordenador, en el sitio web y en la vista previa de sus enlaces; donde es pequeño, con una forma más gruesa. En Android
  toma el color de tu tema si tienes activados los iconos temáticos. Una instancia con su propio logotipo lo conserva.
  Una aplicación que ya está en tu pantalla de inicio puede tardar un poco en mostrar el icono nuevo.

### Fixed

- Una rutina que añade filas encontradas en la web añade ahora todas las entradas que enumera una página. Antes añadía
  solo la primera y tomaba las demás por duplicados, porque tenían el mismo enlace.
- Un botón en la página de una fila, o de una plantilla de fila, dejaba vacío sin decir nada el lugar de una columna en
  cuanto esta cambiaba de nombre. Ahora encuentra la columna por los nombres que tuvo, a partir de esta actualización;
  una columna renombrada antes hay que elegirla de nuevo, igual que una en una aplicación de escritorio que no vio el
  cambio de nombre (docs/BUTTONS.md).
- Cambiar el nombre de un campo del formulario de un botón ya no vacía los pasos que usan su respuesta.
- Guardar un botón con un paso sin terminar, por ejemplo uno que avisa a personas sin que haya ninguna elegida, dejaba
  vacío todo el botón. El editor dice ahora qué paso hay que completar o quitar, y sigue abierto.
- **Notificaciones** ya no llama navegador a la aplicación de Android ni envía a sus usuarios a la pantalla de inicio de
  un iPhone. Cada dispositivo que no puede mostrar notificaciones dice ahora por qué, y qué hacer: en la aplicación, en
  un navegador en un teléfono o un ordenador, en un iPhone o iPad, y en la aplicación para ordenador.
- Una columna con comillas o una barra invertida en el nombre se puede elegir en el editor de fórmulas.

### Security

- Un dispositivo cuya sesión se ha cerrado ya no recibe notificaciones. Un teléfono perdido, o un ordenador que ya no
  usas, seguía mostrando títulos de páginas y textos de recordatorios después de que eligieras una contraseña nueva, la
  restablecieras o se desactivara tu cuenta. Ahora las notificaciones terminan con la sesión del dispositivo. Los
  dispositivos que las activaron antes de esta actualización quedan unidos a su sesión en cuanto vuelven a abrir la
  aplicación. Hasta entonces, **Cerrar sesión en todos los demás** y una contraseña nueva también acaban con las suyas.
  Una sesión que simplemente caduca conserva sus notificaciones, salvo en la aplicación de Android, que pregunta al
  servidor con ella. Los invitados no reciben ninguna mientras un administrador los tenga desactivados.

## [6.3.0] - 2026-12-25

Whispmind 6.3.0 trae lo que resulta útil aquí de la versión 6.3.0 de Nootion, escrito de nuevo, junto con cambios
propios. Una columna de una tabla se puede describir, ajustar a varias líneas, copiar e insertar donde la quieras. Los
bloques sangrados bajo otro se conservan y se muestran. El icono de un bloque destacado se puede cambiar, **Tareas**
puede mostrar solo las tareas planificadas, y la barra de arriba de una página sigue a la vista.

Las notas de Nootion para su 6.3.0 siguen bajo un título propio, tal como Nootion las escribió. No todo lo que describen
está aquí. En Whispmind 6.3.0 faltan: crear y plegar bloques debajo de otro; editar de una vez las filas seleccionadas y
seleccionar tarjetas; las columnas inmovilizadas; las automatizaciones de una página, que se ejecutan cuando se añade
una página en ella, y los webhooks firmados; los iconos de línea para los bloques destacados; la tarjeta que muestra
adónde lleva un enlace, y los enlaces del color del texto; los ajustes de las barras de desplazamiento, de una barra de
herramientas solo con iconos y del botón de las columnas ocultas. Algunas cosas son distintas: **Tareas** muestra todas
las casillas hasta que actives **Planificadas**; las opciones se mueven como antes, solo que sus tiradores se ven
siempre; una aplicación más antigua se queda fuera de algunas páginas, no de todas; tras recargar, una página empieza
por arriba; y cerrar una fila abierta junto a la página sigue dejando un paso en el historial del navegador. Las
correcciones de seguridad de estas notas, y la de las páginas con muchos bloques de código, llegaron ya con la 6.2.4.
Aquí, el formulario público de un botón sigue con la versión que publicó su autor, en lugar de detenerse. Los números
como (#139) son los del gestor de incidencias de Nootion.

Qué saber antes de actualizar: haz una copia de seguridad de la carpeta de datos. La migración 0085 se ejecuta en el
primer arranque. Anota las páginas cuyo texto para la búsqueda hay que volver a escribir, lo que el servidor hace
después en segundo plano. Tus páginas quedan como están. Después de la actualización, recarga todas las pestañas
abiertas y actualiza la aplicación de escritorio: las versiones hasta la 6.2.5 ya no abren una página con un bloque
sangrado, y no saben decir por qué (consulta «Cambiado»). Para volver a una versión anterior, restaura esa copia. Sin
ella, la 6.2.5 también arranca, salvo si la carpeta venía de Nootion 6.3.0 con bloques así, pero su editor borra los
bloques sangrados de una página que alguien abre, los visitantes de una base de datos publicada pueden leer las
descripciones de sus columnas, y cuando vuelvas a actualizar más adelante, el texto para la búsqueda de las páginas
escritas mientras tanto no se vuelve a escribir.

### Added

- Los bloques sangrados bajo otro, como en un esquema, ahora se conservan y se muestran con su sangría: en la página, en
  su historial y en las páginas públicas. Llegan con las páginas importadas de otras herramientas, que hasta ahora
  perdían la sangría, y con una carpeta de datos de Nootion 6.3.0, con la que el servidor ahora arranca. Aquí todavía no
  puedes crear bloques así (docs/EDITOR.md).
- **Compartir** ahora dice cuántos bloques sincronizados no ven los visitantes de un enlace público, y por qué.
- Una columna de una base de datos puede decir para qué sirve: haz clic en su encabezado y añade una descripción.
  Aparece cuando el ratón se detiene en el nombre, con el teclado o al tocarlo, está junto al nombre en la página de una
  fila y se da al asistente de IA. Las páginas públicas no la muestran. Una aplicación de la versión 6.2.5 o anterior en
  un ordenador no puede cambiar los ajustes de una columna así: actualízala también (docs/DATABASES.md).
- El menú de una columna de tabla ofrece más: **Ajustar el texto largo** muestra los valores largos en varias líneas, en
  cada vista por separado; **Insertar una columna a la izquierda** y **a la derecha** ponen una columna nueva donde la
  quieras; **Duplicar la columna** copia una con sus valores, o sin ellos (docs/DATABASES.md).
- El icono de un bloque destacado se puede cambiar: haz clic en él o tócalo y elige otro emoji, una imagen tuya o
  ninguno. *Icono del bloque destacado* hace lo mismo en el menú del bloque y en el menú «/» (docs/EDITOR.md).
- **Tareas** tiene un interruptor, **Planificadas**, que deja solo las tareas con fecha, con repetición o que te
  mencionan, sin las demás casillas de tus páginas. Está desactivado hasta que lo actives, y dice cuántas tareas deja
  fuera (docs/EDITOR.md).

### Changed

- Una pestaña del navegador o una aplicación de escritorio más antigua que el servidor ya no recibe una página con un
  tipo de bloque que no conoce, porque su editor borraría ese bloque para todos. Por ahora, son solo los bloques
  sangrados. La página te pide entonces que recargues, y *Sincronización* te pide que actualices la aplicación; lo que
  hayas escrito mientras tanto se conserva. Las versiones hasta la 6.2.5 aún no saben decirlo. Una pestaña dice que se
  está conectando de nuevo o que está sin conexión: recárgala. La aplicación de escritorio dice «El servidor se negó:
  vuelve a iniciar sesión vinculándolo de nuevo»: actualízala, vincular de nuevo no ayuda. En una pestaña, todo lo que
  no tiene esos bloques sigue funcionando. En la aplicación de escritorio, un espacio con una página así deja de
  sincronizarse hasta que la aplicación se actualice; los demás espacios siguen, y no se pierde nada (docs/DESKTOP.md).
  Dentro de un bloque sincronizado, una pestaña de antes de la actualización no dice nada: recarga después todas las
  pestañas abiertas.
- Después de la actualización, el servidor vuelve a escribir el texto con el que la búsqueda encuentra las páginas, para
  todas las páginas con listas, citas, tablas o bloques destacados. Lo hace en segundo plano, mientras sigues
  trabajando; con miles de páginas en un ordenador pequeño puede tardar un rato. Hasta entonces, la búsqueda no
  encuentra algunas palabras de esas páginas, como antes. La migración 0085 anota las páginas.
- Las columnas de casillas cuyo ancho nadie ha cambiado ocupan ahora solo el espacio de su casilla. Su encabezado
  muestra solo el icono, y el nombre cuando el ratón se detiene en él; arrastra el borde del encabezado para volver a
  ver el nombre. Las columnas con un cálculo o una insignia conservan su ancho.
- La barra con la ruta y los botones de una página sigue ahora a la vista mientras te desplazas también en una pantalla
  ancha, como ya ocurría en el teléfono.
- Con un ratón, las barras de desplazamiento son finas y tienen los colores del tema. La de la propia página es tan
  ancha como antes.
- Los tiradores que mueven las opciones de una columna de selección se ven siempre en el menú de una celda, no solo bajo
  el ratón, y también en pantallas táctiles.
- En las pantallas táctiles, las entradas del menú de una columna, las opciones de una celda, los emojis del selector de
  iconos y los interruptores de **Tareas** son lo bastante grandes para un dedo.
- En un enlace a una página solo está subrayado el título, no el icono que lo precede.
- Actualizaciones: @floating-ui/dom 1.8.1, que coloca los menús del editor.

### Fixed

- La búsqueda ahora encuentra las palabras de las listas anidadas, y las de citas, celdas de tabla y bloques destacados
  con más de una línea. Antes, la última palabra de una línea y la primera de la siguiente se guardaban como una sola.
  El asistente de IA ahora también lee esas líneas por separado.
- Una página ya no pierde los bloques que la aplicación no conoce. Cuando un plugin se desinstalaba, o se instalaba
  mientras una página estaba abierta, sus bloques se borraban para todos en cuanto alguien abría o editaba la página.
  Ahora hay un marco en su lugar, y el bloque se queda. Una página pública o una versión anterior de una página con un
  bloque así aparecía vacía; ahora muestra el resto. Un bloque así se puede mover dentro de su página, pero todavía no
  pegar en otra: un mensaje lo dice, y no se pega nada.
- Cambiar el nombre o el color de una opción de una propiedad de selección, selección múltiple o estado, moverla o
  borrarla ya no quita las opciones que otra persona acaba de añadir, ni vacía las celdas que las usan. Esto vale
  también para los demás ajustes de la propiedad, y para las pestañas abiertas antes de la actualización.
- Ahora se pueden borrar de una vez más de 1.000 filas seleccionadas de una tabla. Antes no pasaba nada, sin ningún
  aviso. Cuando falla el borrado de filas, un mensaje lo dice ahora, y también cuántas están ya en la papelera.
- En un teléfono, un salto desde el índice ya no termina debajo de la barra de arriba de la página, tampoco en las
  páginas públicas, y el cursor ya no queda debajo de ella.
- **Visitadas recientemente** ya no muestra páginas que no has abierto: cada enlace a una página contaba como una visita
  en cuanto se mostraba.
- Un enlace a una página a la que no tienes acceso lo dice en tu idioma. Estaba en francés en todos los idiomas. Sin
  conexión, los enlaces a páginas conservan su título en lugar de decir que no tienes acceso.
- En un teléfono estrecho sin conexión, *Sin conexión* ya no tapa el botón del menú, ni el aviso de una página compacta
  su título.
- De un archivo CSV de más de 5 MB, una importación solo traía las primeras filas, sin ningún aviso, y la última de
  ellas podía quedar cortada por la mitad. Ahora el informe lo dice, y esa fila se omite (docs/DEPLOYMENT.md). Una lista
  o una tabla en la que se corta un archivo HTML de más de 5 MB ya no se deshace en párrafos.

### Security

- El texto de un bloque sincronizado creado en una página publicada y luego quitado de ella todavía lo podía leer
  cualquiera que tuviera el enlace y conociera el identificador del bloque. Ya no es posible.
- La respuesta con la que se muestra una página pública ya no dice quién editó cada bloque por última vez, ni cuándo. La
  página no lo mostraba, pero cualquiera con el enlace podía leer esos nombres en la respuesta.
- Cualquiera con una cuenta podía dejar sin memoria y detener un servidor pequeño, o tenerlo ocupado durante un minuto,
  con una sola importación de pocos megabytes, desde **Importar archivos** o en una base de datos: un archivo Markdown,
  HTML, Word, de texto o CSV con muchísimos bloques o celdas diminutos, nombres de columna o enlaces a archivos que
  faltan. Ahora una página toma como máximo 100 000 bloques y fragmentos de texto de un archivo, y el informe dice qué
  páginas se recortaron; los demás archivos de la importación siguen entrando (docs/DEPLOYMENT.md).
- El cuadro de búsqueda de un minisitio encontraba y mostraba los títulos de páginas privadas a las que enlaza una
  página del sitio. La página en sí no los mostraba. Ahora solo busca en lo que ven los visitantes.

### Notas de Nootion para su 6.3.0 (2026-12-24), tal como se escribieron

#### Added

- Bloques bajo un bloque de texto (#139): Tab coloca cualquier bloque bajo el bloque de texto de encima, Mayús+Tab lo
  saca, para escribir notas como un esquema. El padre parece texto normal y se lleva a sus hijos cuando se mueve, se
  copia o se elimina; convertir un hijo en otro tipo de bloque (código, título, lista) lo mantiene bajo su padre. La
  flecha a la izquierda de un padre (o Ctrl+Intro en él) pliega sus hijos; como con los desplegables, cada dispositivo
  lo recuerda sin cambiar la página para los demás. Las páginas importadas desde otras herramientas conservan sus
  bloques sangrados.
- Modificar varias filas a la vez (#133): las filas marcadas en una vista tienen una acción **Modificar**, para darles a
  todas el mismo valor de una columna. Las casillas, selecciones y estados se asignan, las selecciones múltiples pueden
  añadir, quitar o reemplazar opciones, y todas se pueden vaciar. Las automatizaciones se ejecutan para cada fila.
- Seleccionar también tarjetas en las vistas de tablero, galería, lista, calendario y cronología (#134): una casilla al
  pasar el ratón, una pulsación larga en pantallas táctiles o Mayús+clic, con la misma barra de selección que las tablas
  (modificar, seleccionar todo, eliminar, Escape para anular).
- Automatizaciones en una página (#132): una página que no es una base de datos, como la bandeja de entrada, tiene sus
  automatizaciones (⋯ › Automatizaciones) con el disparador «Se añade una página bajo esta»: creada ahí, capturada en la
  bandeja de entrada (captura rápida, compartir con la app, API, asistente) o movida ahí. En la bandeja de entrada,
  envía cada nota capturada a otro servicio en cuanto llega (n8n, Zapier, Home Assistant…). `{{page.content}}` da el
  contenido de la página en Markdown, y un webhook sin cuerpo también lo envía.
- Webhooks firmados: una casilla **Firmar la petición** en el paso webhook añade las cabeceras [Standard
  Webhooks](https://www.standardwebhooks.com) (`webhook-id`, `webhook-timestamp`, `webhook-signature`). Los
  administradores crean, reemplazan o quitan el secreto de firma en Administración › Seguridad; se guarda cifrado y
  nunca aparece en un botón. Un paso que pide firma falla cuando el servidor no tiene secreto, en lugar de enviar una
  petición sin firmar.
- Columnas de tabla, desde su menú: **Fijar hasta esta columna** mantiene visibles las primeras columnas cuando la tabla
  se desplaza de lado, **Insertar a la izquierda / a la derecha** añade una columna al lado, y **Duplicar propiedad** la
  copia con sus ajustes y valores (la copia de una relación bidireccional es unidireccional). **Ajustar contenido**
  muestra todo el contenido de una columna en varias líneas. Fijar y ajustar se configuran por vista.
- Descripciones de propiedades: el ⓘ junto al nombre de una propiedad dice para qué sirve; la descripción aparece al
  pasar el ratón por el encabezado de la columna y por la propiedad en la página de una fila.
- Los destacados aceptan cualquier icono: un clic en el icono abre el selector de iconos de página, con emojis, imágenes
  subidas al servidor, una nueva pestaña **Iconos** con unos 300 iconos de trazo sobrios del color del texto del
  destacado, o ningún icono.
- Barras de desplazamiento finas, redondeadas y con los colores del tema, visibles cuando el ratón está sobre lo que se
  desplaza. Mi cuenta › Apariencia › Barras de desplazamiento ofrece «Al pasar el ratón» (por defecto), «Siempre
  visibles» u «Ocultas». Teléfonos y tabletas conservan las suyas.
- Al dejar el ratón sobre un enlace se ve adónde lleva: la dirección de un enlace web, o la página (icono, título y
  páginas superiores) de un enlace a una página, con un botón para copiar la dirección y, en una página editable, otro
  para modificar el enlace.

#### Changed

- La cabecera de la página se queda arriba al desplazarse (#135), también en ordenador: la ruta de navegación y los
  botones de la página ya no se van con el contenido.
- Las columnas de casilla no son más anchas que su casilla (#136), con solo el icono en su encabezado (el nombre aparece
  al pasar el ratón) y casillas centradas. Las columnas cuyo ancho ya estaba ajustado lo conservan.
- Los enlaces toman el color del texto que los rodea, con un subrayado suave, en lugar del azul intenso; los enlaces a
  páginas solo subrayan su título.
- Tareas y su widget de inicio solo listan las tareas previstas: las que tienen fecha, repetición o una mención a ti (o
  a uno de tus grupos). Una línea dice cuántas casillas se dejan fuera, y la opción **Todas las casillas**, recordada en
  el dispositivo, las vuelve a mostrar todas. `GET /api/tasks?planned=1` hace lo mismo para los scripts.
- Reordenar las opciones de una selección o un estado: los tiradores siempre se ven, y la opción levantada sigue al
  puntero mientras las demás se apartan, como las columnas de las tablas. Una opción de estado se puede dejar al
  principio o al final de cualquier categoría, aunque esté vacía.
- La barra de herramientas de las vistas puede mostrar solo iconos (desmarcar «Mostrar el nombre de las herramientas» en
  el menú ⋯ de la vista), y el botón «N ocultas» del encabezado de una tabla se puede quitar y recuperar desde el menú
  Propiedades de la vista.
- Una app que quedó abierta durante la actualización del servidor (una pestaña del navegador, la app de escritorio o de
  Android) ya no puede editar páginas: pide recargarse. Su editor antiguo habría borrado los tipos de bloque que aún no
  conoce. La app de escritorio y el servidor con el que se sincroniza deben estar ahora ambos al día: el más antiguo se
  rechaza, con un mensaje que dice cuál.

#### Fixed

- Abrir una página con cientos de bloques de código ya no congela el editor (#137): cada lenguaje se carga una sola vez
  para toda la página, y un lenguaje que no se puede descargar (sin conexión) ya no se pide una y otra vez.
- La búsqueda de texto completo encuentra las palabras de listas anidadas, citas, celdas de tabla y destacados (#138):
  su texto estaba pegado al de los bloques que contienen («Start» + «0001» daba «Start0001»). Las páginas existentes se
  vuelven a indexar en segundo plano tras la actualización.
- App de Android: un servidor de la red local (un NAS en 192.168.1.20:3000, por ejemplo) ya no respondía en Android 17,
  aunque el navegador del teléfono llegaba a él. Android 17 pide ahora a las apps el permiso Dispositivos cercanos (red
  local): la app lo pide al abrirse por primera vez.
- Atrás y Adelante (#131), recargar la app o cambiar de pestaña en la barra de pestañas muestran la página donde la
  dejaste. Volvía arriba, o desplazada como la página que dejabas. Los enlaces siguen abriendo las páginas arriba.
- El título de una página ya no pierde letras con una conexión lenta: la respuesta a un guardado anterior volvía a poner
  el título antiguo encima de lo que se había escrito desde entonces. El título de una fila cambiado justo antes de
  cerrar su panel lateral también se guarda.
- Cerrar una fila abierta junto a la página ya no deja un paso en el historial: una sola pulsación de Atrás sale de la
  página, en lugar de dos.
- La barra lateral recuerda qué páginas están desplegadas tras recargar, y se despliega hasta la página abierta desde un
  enlace o la búsqueda.
- Atrás y Adelante cierran la ventana abierta sobre la página (búsqueda, visor de imágenes o de PDF, confirmación…), que
  se quedaba sobre la página siguiente. Una captura rápida ya empezada sigue abierta.
- Al volver a una página, se recuperan las palabras escritas en la búsqueda de sus vistas de base de datos. Una nueva
  visita empieza sin ellas.

#### Security

- Los formularios públicos de botones solo ejecutan los pasos aprobados. Un formulario actúa con los permisos de la
  persona que creó su enlace; ese enlace guarda ahora una huella de los pasos y preguntas aprobados. Si otra persona los
  cambia, el formulario se suspende («Este formulario no existe o ya no está abierto») hasta que alguien vuelva a
  aprobar los pasos desde los ajustes del botón; entonces actúa con los permisos de esa persona. Guardar tu propio botón
  aprueba sus pasos, así que para ti no cambia nada. Los ajustes del enlace indican con los permisos de quién se
  ejecutan las respuestas. Solo esa persona puede quitar la contraseña o la fecha de fin sin volver a aprobar los pasos,
  y los invitados ya no pueden crear, aprobar ni eliminar el enlace público de un formulario. Los enlaces existentes
  aprueban los pasos que tiene su botón al primer arranque tras la actualización.
- Las páginas públicas y la galería de plantillas del servidor solo muestran un bloque sincronizado de otra página si
  todas las personas que pueden editar la página publicada pueden leerlo. Si no, se muestra «Sin acceso a este
  contenido» en su lugar.
- Una invitación deja de funcionar si su autor ha perdido el derecho a crearla (acceso a la página retirado, cuenta
  desactivada, rol de administrador retirado). Las invitaciones pendientes de una cuenta desactivada o degradada se
  eliminan.
- Duplicar una fila, o crearla desde una plantilla de fila, solo conserva sus enlaces de relación bidireccional hacia
  las bases de datos que puedes editar.
- Una plantilla recurrente o una automatización ya no copia una plantilla en una página que algunos de sus editores no
  pueden editar: se detiene y los nombra, y esa recurrencia no se puede guardar.
- En la edición en directo, una mención se atribuye siempre a quien la escribió, y ya no se puede programar un
  recordatorio para otra persona.
- Se recomienda actualizar.

## [6.2.5] - 2026-12-25

Whispmind 6.2.5 cierra formas de agotar la memoria de un servidor pequeño, una de ellas abierta a cualquiera que pudiera
llegar al servidor. Actualiza pronto. No hay que preparar nada: no se ejecuta ninguna migración, y se puede volver a la
6.2.4. Los programas que usan la API o el servidor MCP encuentran límites nuevos, a los que solo llegan las solicitudes
muy grandes (consulta Security).

### Changed

- Actualizaciones: la biblioteca MCP (@modelcontextprotocol/sdk) 1.32.3 y tauri-action 1.0.1, con la que se compilan las
  aplicaciones de escritorio.

### Security

- Cualquiera que pudiera llegar al servidor podía agotar la memoria de un servidor pequeño y detenerlo con una sola
  solicitud muy grande a la dirección de sincronización de la aplicación de escritorio, sin tener cuenta. Ahora se
  comprueban el inicio de sesión y el rol en el espacio antes de leer una solicitud así.
- Una sola solicitud al servidor MCP (`/mcp`) podía causar lo mismo en un servidor pequeño: con muchísimas entradas, con
  Markdown de muchísimos bloques diminutos o con una lista de muchas llamadas. Para ello hacía falta un token válido
  (GHSA-46jr-4wx8-v453). Una solicitud contiene ahora como máximo 30 000 entradas, su Markdown da como máximo 30 000
  bloques y fragmentos de texto, y una lista de mensajes contiene como máximo una llamada a una herramienta. La
  respuesta a una mayor indica el límite (docs/MCP.md). El límite del Markdown vale también para la API, y también queda
  protegida la conversión de una propiedad mediante la API, que requería haber iniciado sesión.

## [6.2.4] - 2026-12-25

Whispmind 6.2.4 trae sobre todo correcciones de seguridad. Tras la actualización, algunos formularios públicos están
cerrados hasta que alguien los publique de nuevo, algunas repeticiones y rutinas que copian una plantilla se detienen, y
una página pública puede dejar de mostrar un bloque sincronizado que está en otra página. Cuándo ocurre y qué hacer
entonces se explica en Changed. Los administradores deberían además compartir de nuevo las plantillas de todo el
servidor.

En el primer arranque, la migración 0084 añade una columna y no cambia nada más. Haz antes una copia de seguridad de la
carpeta de datos, como en cada actualización. Para volver a la versión 6.2.3, restaura esa copia. Sin ella, la 6.2.3
también arranca, pero los formularios públicos de los botones vuelven a ejecutar lo que el botón contenga en ese
momento, también los que estaban cerrados.

### Changed

- Después de la actualización, algunos formularios públicos están cerrados hasta que alguien los publique de nuevo: los
  de botones cuya página pueden editar personas que no pueden editar la base de datos en la que el formulario añade
  filas, y todos los que crearon invitados, de botones y de bases de datos. El autor del formulario de un botón recibe un
  aviso. Abre los ajustes del botón, o el **Formulario** de la base de datos, revísalo y publícalo allí; su dirección
  sigue siendo la misma (docs/BUTTONS.md). La migración 0084 añade una columna y no cambia nada más.
- Tras la actualización, una página pública, un minisitio o una plantilla compartida con todo el servidor puede dejar de
  mostrar un bloque sincronizado que está en otra página. Ocurre cuando alguien que puede editar la página pública no
  puede leer esa otra página, o cuando la cuenta de quien creó el enlace está desactivada. Los visitantes ven entonces
  «Sin acceso a este contenido». En el primer caso, comparte la página donde está el bloque, para leerla, con todas las
  personas que pueden editar la página pública, y el bloque vuelve. En el segundo, alguien que gestione la página
  pública y pueda leer la otra cambia cualquier ajuste del enlace, aunque luego lo deje como estaba: el enlace pasa a
  ser suyo y conserva su dirección. Pero no pasa a nadie si la página muestra un bloque que la cuenta desactivada no
  podía leer; la guía explica qué hacer entonces (docs/EDITOR.md).
- Las plantillas que se compartieron con todo el servidor antes de la actualización conservan la copia hecha entonces,
  también un bloque sincronizado que ahora quedaría fuera. Como administrador, abre la página de la plantilla y pulsa
  **Actualizar la copia compartida**, o quita la plantilla en Administración › Plantillas (docs/EDITOR.md).
- Una página o una fila creada a partir de una plantilla, y la copia de una página o de una fila, deja ahora fuera un
  bloque sincronizado de otra página cuando alguien que puede editar el original no puede leer ese bloque ni editar el
  lugar de la copia. En su lugar aparece «Sin acceso a este contenido». Las páginas creadas antes de la actualización
  conservan esos bloques: revisa lo que publicas (docs/EDITOR.md).
- Las plantillas que se repiten (**Repetir**) y las rutinas que crean páginas a partir de una plantilla se detienen
  ahora cuando alguien puede editar esa plantilla, pero no el lugar al que van sus copias. Su propietario recibe un
  aviso que dice de quién se trata. Quítale a esa persona el permiso para editar la plantilla o permítele editar también
  ese lugar. En ese caso, una fila que añade una rutina, un formulario público, un script o el asistente de IA se crea
  sin la plantilla predeterminada de la base de datos (docs/ROUTINES.md). El motivo por el que falló la última ejecución
  de una repetición lo ve ahora solo quien la configuró.
- Las personas mencionadas en una plantilla reciben ahora el aviso en cuanto creas a partir de ella una fila, o una
  página con subpáginas, y en tu nombre. Antes, en una fila y en las subpáginas, lo recibían solo cuando alguien
  cambiaba su texto (docs/EDITOR.md).
- El servidor no arranca con una carpeta de datos de Nootion 6.3.0 o posterior que contenga bloques con sangría debajo
  de otro bloque: Whispmind aún no los conoce y su editor los borraría. No cambia nada en la carpeta y dice en su
  registro de qué páginas se trata y qué puedes hacer (docs/DEPLOYMENT.md).

### Fixed

- Una página con muchos bloques de código ya no paraliza la pestaña del navegador: 200 bloques de un mismo lenguaje la
  detenían unos 20 segundos. Cuando los colores de un lenguaje no se podían cargar, por ejemplo sin red, la pestaña
  podía quedarse colgada para siempre. Ahora esos bloques se quedan sin colores y los reciben en cuanto se puede volver
  a acceder al servidor.
- La sincronización de la aplicación de escritorio ya no se detiene para todo un espacio por culpa de una sola vista. Un
  espacio con una vista filtrada por una fila que estaba en la papelera o eliminada definitivamente no se podía
  vincular, y en cuanto se cambiaba una vista así, ya no se sincronizaba nada del espacio. Ahora la vista llega también
  y dice que su filtro no está disponible, hasta que restaures la fila o cambies el filtro. Solo una vista filtrada por
  una fila de otro espacio se queda donde se creó; en un ordenador, su filtro se pierde en cuanto alguien cambia esa
  vista en el servidor (docs/DESKTOP.md).
- Cuando deshaces una página o una fila que añadió el asistente, ahora se queda también si otra persona marcó una de sus
  tareas en **Tareas** o vinculó la fila desde el otro lado de una relación bidireccional. Antes iba a la papelera con
  lo que esa persona había hecho.
- El formulario público de una base de datos dice ahora enseguida a los visitantes que ya no acepta respuestas cuando
  quien lo publicó ya no puede editar la base de datos. Antes no lo sabían hasta haberlo rellenado.

### Security

- Una invitación ahora solo vale mientras quien la envió pueda invitar: un administrador para una cuenta, alguien que
  gestione la página para un invitado. En las versiones anteriores, una invitación pendiente seguía valiendo hasta 7
  días después de que esa persona perdiera ese derecho. Desactivar una cuenta, también desde el directorio de la empresa
  (SCIM), elimina sus invitaciones pendientes, y quitarle a alguien el rol de administrador elimina las de cuentas. Las
  listas solo muestran las invitaciones que valen.
- El formulario público de un botón ejecuta ahora las preguntas y los pasos que publicó su autor, y ya no lo que el
  botón contenga en ese momento. En las versiones anteriores, otras personas que podían editar la página podían cambiar
  lo que el formulario hacía con los permisos de su autor. Ahora un cambio de otra persona solo llega a los visitantes
  cuando se publica: los ajustes del botón dicen que cambió y ofrecen **Publicar esta versión con mis permisos**. Un
  formulario también se detiene cuando su autor ya no puede editar la página, y solo su autor cambia la contraseña y la
  fecha de fin.
- Los invitados ya no pueden publicar el formulario de un botón o de una base de datos. Aceptaba, con sus permisos,
  respuestas de cualquiera que tuviera el enlace. Las versiones anteriores están afectadas.
- En la dirección de un webhook, una respuesta a un formulario público, una celda que rellena un formulario público,
  cualquier celda de una base de datos que rellena un calendario u otro plugin y un valor de la IA son ahora cada uno
  una sola parte de la dirección. En las versiones anteriores podían llevar a otra dirección del mismo servidor, también
  mediante una invitación enviada a un calendario sincronizado. «a/b» llega ahora como «a%2Fb», una respuesta con un
  espacio ya no hace fallar el paso, y una dirección entera ya no puede venir de un valor así. Esto vale también cuando
  un paso de la misma ejecución ha guardado antes el valor en una celda. Cuando alguien sin cuenta activó el webhook, no
  se sigue una redirección a otro servidor (docs/BUTTONS.md).
- Quien podía editar una página publicada podía, en algunos casos, publicar en ella un bloque sincronizado de una página
  a la que no tenía acceso, y así leerlo. Lo mismo valía para las plantillas compartidas con todo el servidor, y para
  las páginas y filas que otra persona creaba a partir de una plantilla o copiaba. Esos bloques se dejan ahora fuera,
  como se describe en Changed. Las versiones anteriores están afectadas.
- Una mención en una página se anuncia ahora en nombre de quien la escribió, y un recordatorio en una fecha existe solo
  para quien lo puso. En versiones anteriores, quien podía editar una página podía hacer que una mención pareciera
  escrita por otra persona y poner recordatorios a los demás. Una consecuencia: cuando restauras una versión anterior de
  una página, o conviertes una plantilla de nuevo en página, solo vuelven tus propios recordatorios.
- Quien podía editar una plantilla, pero no la página o la base de datos en la que una repetición, una rutina o un
  formulario público la copiaba, podía escribir allí a través de la plantilla. Esas copias ya no se hacen, como se
  describe en Changed. Las versiones anteriores están afectadas.
- Copiar una fila, o empezar una a partir de una plantilla, ya no cambia las filas vinculadas de una base de datos que
  no puedes editar. La relación bidireccional queda vacía en la copia.
- Una propiedad con **Ocultar siempre** sigue ahora oculta cuando cambia de tipo. Antes, sus valores se podían leer
  entonces en las páginas públicas de las filas.
- La sincronización de la aplicación de escritorio ya no puede nombrar a otra persona como quien añadió un archivo o
  resolvió un hilo de comentarios.

## [6.2.3] - 2026-12-25

Whispmind 6.2.3 contiene cambios propios. El asistente de IA responde rápido y hace lo que le pides, y lo que ha
cambiado se puede deshacer. En la aplicación de Android puedes hablar con él con el reconocimiento de voz y las voces
del propio dispositivo, también en un servidor sin certificado. Se han actualizado bibliotecas, una de ellas para cerrar
un fallo de seguridad que permitía hacer que el servidor dejara de responder durante unos segundos.

En el primer arranque, la migración 0083 añade dos columnas y seis tablas y no cambia nada más. Haz antes una copia de
seguridad de la carpeta de datos, como en cada actualización. Para volver a la versión 6.2.2, restaura esa copia. Sin
ella, la 6.2.2 también arranca y no toca lo que se añadió, pero toma por ejecuciones las respuestas rápidas que
cambiaron algo, así que el trabajo por pasos puede rechazarse durante un día como máximo.

### Added

- El chat del asistente responde enseguida y hace lo que pides. **Rápida** es la primera opción sobre el campo, y la que
  se usa mientras no elijas otra: «Añade leche y pan a la lista de la compra» o «Pasa el dentista al viernes a las 15»
  es un intercambio corto. Debajo de la respuesta, una tarjeta dice qué se ha cambiado, con un enlace al lugar, el valor
  anterior y el nuevo de una celda, y **Deshacer**, y después **Rehacer**. Al principio, cada cambio espera a
  **Aplicar**. Con «Aplicar enseguida los cambios del asistente», en los ajustes del chat y en Mi cuenta › Actividad de
  la IA, la mayoría se hace sin eso; los que esperan de todos modos dicen por qué. Mi cuenta › Actividad de la IA
  muestra los cambios de los últimos 30 días, también los del trabajo por pasos, y permite deshacer cada uno. En el chat
  de voz, di «deshacer» (docs/AI_ASSISTANT.md).
- Lo que el asistente ha cambiado por ti se puede deshacer durante 30 días y después rehacer una vez, también los
  cambios sugeridos al trabajar por pasos: las páginas y filas nuevas van a la papelera, las celdas recuperan su valor
  de antes, el texto añadido se quita de la página y lo que fue a la papelera vuelve. Lo que otra persona ha cambiado
  desde entonces se queda como está, y se nombra. También una página o fila nueva que otros han cambiado, comentado o
  ampliado, salvo que elijas **Mover a la papelera de todos modos**. La migración 0083 añade una columna a los cambios
  sugeridos, otra a las cuentas y seis tablas pequeñas, y no cambia nada más.
- Aunque los cambios se hagan al momento, algunos esperan a que pulses: más de 20 filas o 5 cambios en una respuesta, la
  papelera, las plantillas, los sitios a los que llega un invitado o un enlace público, los cambios que avisarían a otra
  persona, iniciarían una rutina que hace más que rellenar la misma fila o llegarían a un calendario sincronizado, y
  todo cambio de una respuesta para la que el asistente leyó algo que pueden haber escrito otros. Un cambio se hace al
  momento solo donde nadie más que tú puede leerlo, o en un espacio en el que confías. Puedes confiar en un espacio, con
  una casilla para cada uno junto al ajuste: lo que hay allí ya no hace esperar ningún cambio, y quien escribe allí
  puede provocar uno, que puedes deshacer. Lo que viene de fuera siempre hace esperar: el texto de un invitado, las
  respuestas a un formulario público, un calendario, un archivo importado, la web. Para los cambios, las ejecuciones de
  IA tienen que estar permitidas en Administración › IA; si no, una respuesta rápida solo responde.
- El asistente puede sugerir mover una fila o una página a la papelera. Nunca lo hace sin que tú pulses.
- Cada respuesta del chat del asistente se puede leer en voz alta, también las antiguas: el botón con el altavoz junto a
  **Copiar** empieza y detiene la lectura. Usa la voz del chat de voz, y funciona sin micrófono y sin HTTPS donde el
  servicio de voz o tu dispositivo tengan una voz para tu idioma.
- Habla con el asistente en la aplicación de Android, gratis y también sin HTTPS. El chat de voz, el comando de voz y
  las respuestas leídas en voz alta usan el reconocimiento de voz y las voces del propio dispositivo, también en un
  servidor abierto con `http://` o con un certificado propio. Hace falta la aplicación de esta versión. El chat de voz y
  el comando de voz necesitan además la opción **Usar el reconocimiento de voz del navegador o del dispositivo** en los
  ajustes del asistente de IA: antes se llamaba **Usar el reconocimiento de voz del navegador** y, donde está activada,
  ahora vale también para la aplicación de Android. Si el dispositivo tiene un reconocimiento propio para tu idioma (a
  partir de Android 13), lo que dices no sale de él. Si no, el servicio de reconocimiento del dispositivo, a menudo el
  de Google, puede procesarlo en sus propios servidores, y se te avisa una vez antes del primer uso. Un servicio de voz
  configurado se usa como antes (docs/DESKTOP.md).

### Changed

- Con una respuesta rápida, el modelo recibe más que la página abierta: hasta 60 filas cercanas en el tiempo, aún por
  hacer o que encajan con tus palabras, y los nombres y columnas de hasta 8 bases de datos, todo ello solo en la medida
  en que puedes leerlo. **Respuesta directa** envía lo mismo que antes (docs/AI_ASSISTANT.md).
- **Dictar**, en el chat del asistente, se llama ahora **Comando de voz** y es más fácil de usar: pulsa el micrófono
  para hablar y púlsalo otra vez para terminar, o mantenlo pulsado mientras hablas. Una línea sobre el campo dice «Habla
  ahora» y, con un servicio de voz o en la aplicación de Android, muestra el volumen de tu voz. Después el texto queda
  en el campo, con el cursor al final, y **Enviar** resalta, para que puedas repasarlo antes. Nada se envía solo. En una
  pantalla táctil el botón es más grande.
- La imagen del servidor y el servidor local de la aplicación de escritorio funcionan con Node 26.15.1 (antes 26.15.0).
  Con ello, la imagen pasa a Alpine 3.25 y a Tesseract 5.5.5, el programa que lee el texto de imágenes y escaneos.
- Bibliotecas actualizadas, entre ellas las de la edición en directo, las llaves de acceso, el correo y la importación
  de HTML, y Tauri 2.13.1 en la aplicación de escritorio. Una página web importada con HTML defectuoso puede quedar algo
  distinta, más parecida a lo que muestra un navegador, y los colores de los bloques de código pueden variar un poco.

### Fixed

- Cuando se corta la conexión mientras el chat del asistente responde, el chat lo dice y pregunta al servidor qué ha
  sido de tu pregunta: después muestra la respuesta con sus cambios, o dice que no se ha cambiado nada. Antes mostraba
  un mensaje técnico del navegador, o tu pregunta sin respuesta. **Reintentar** no hace lo mismo dos veces.
- En una tableta, y en cualquier otra pantalla táctil, todos los botones del chat del asistente son lo bastante grandes
  para un dedo. En un teléfono, la parte superior del chat deja sitio para el título de la conversación.
- Un administrador ya no ve la clave del servicio de IA o del servicio de voz en un mensaje de error cuando el servicio
  la repite: en su lugar hay puntos.
- En un teléfono, la marca de otra persona en una página compacta, o un aviso sobre la conexión, ya no tapa el final del
  título de la página.
- Después de abrir un enlace público, un formulario o la página donde se permiten aplicaciones, y de que el servidor
  faltara un momento, el chat de voz ya no dice que el navegador niega el micrófono hasta que se vuelve a cargar la
  página.
- Un navegador que no puede grabar ya no muestra los botones para hablar con un servicio de voz. Decía que la página
  tenía que abrirse con HTTPS, y ese no era el motivo.
- Con la aplicación de escritorio, el texto que solo se borró de una página de un espacio sincronizado desaparece ahora
  también en el otro lado. Se quedaba allí hasta que se añadía algo a la página. En la primera sincronización después de
  actualizar la aplicación y el servidor, las páginas que difieren por esto vuelven a ser iguales: lo que se borró en
  cualquiera de los dos lados desaparece en ambos y, donde aún se veía, lo conserva el historial de la página
  (docs/DESKTOP.md).

### Security

- Quien podía llegar al servidor, incluso sin cuenta, podía hacer que dejara de responder durante unos segundos con
  mensajes preparados a propósito para la edición en directo. La biblioteca que los recibe se ha actualizado a una
  versión que lo impide (ws 8.23.4). El ataque funciona por una conexión directa al servidor, por ejemplo desde la misma
  red. Las versiones anteriores están afectadas: actualiza pronto.

## [6.2.2] - 2026-12-24

Whispmind 6.2.2 contiene cambios propios: páginas que muestran más en la pantalla y conversaciones habladas con el
asistente de IA. En el primer arranque, la migración 0082 añade una columna a las páginas y no cambia nada más en ellas.
Haz antes una copia de seguridad de la carpeta de datos, como en cada actualización.

### Added

- Páginas compactas: «Compacta», en el menú de una página (⋯) y en la paleta de comandos, pone el icono y el título en
  una sola línea y reduce más o menos a la mitad el espacio entre bloques, títulos y columnas. Las cifras, las filas de
  base de datos, los próximos eventos, los gráficos y las tareas ocupan ahí menos altura. El ajuste se guarda con la
  página, vale para todas las personas que la abren y está desactivado en las páginas que ya tienes. En una página así,
  el icono o la portada se añaden desde el menú de la página, «Próximos eventos» muestra los cinco primeros y el resto
  con una pulsación, y en una tableta en vertical tres o cuatro columnas se colocan de dos en dos.
- Puedes hablar con el asistente de IA. **Chat de voz**, en su chat, escucha, envía lo que has dicho cuando haces una
  pausa y lee la respuesta en voz alta; **Dictar** escribe lo que dices en el campo de la pregunta. Todo lo que se dice
  es un mensaje normal, y nada de lo que se dice aplica un cambio. Aparecen cuando un administrador indica la dirección
  de un servicio de voz (cualquiera con la API de audio de OpenAI, también uno propio) o permite el reconocimiento de
  voz del navegador, en Administración › Plugins › Asistente de IA. Hace falta HTTPS. Whispmind no guarda ninguna
  grabación (docs/AI_ASSISTANT.md). También funcionan en las aplicaciones de esta versión para Android, macOS y Windows;
  la de Linux no recibe el micrófono: usa ahí el navegador.

### Changed

- La plantilla «Centro de planificación» cabe sin desplazarse en la pantalla de una tableta en horizontal. Usa el ancho
  completo y es compacta: cuatro cifras en una fila; debajo, una junto a otra, las tareas que vencen pronto, los
  próximos eventos y los pagos abiertos; después, las ideas nuevas junto a los pagos por categoría, y los enlaces en una
  línea. El texto de bienvenida está ahora en la página «Primeros pasos». Un centro que ya tengas se queda como está.
- Aplicación Android: cuando no se abre un servidor cuyo certificado procede de una autoridad que la aplicación no
  conoce, la pantalla de carga nombra ahora primero el certificado y dice qué hacer: instalar el certificado de esa
  autoridad como «certificado de CA» en los ajustes de Android, volver y elegir de nuevo el servidor. Un servidor
  guardado con una versión anterior lo muestra en cuanto lo guardas otra vez (docs/DESKTOP.md).

### Fixed

- El botón de ajustes ya no corta el nombre de una cifra (bloque «Valor»). El nombre termina en «…» antes del botón y,
  en una pantalla táctil, puede ocupar una segunda línea.
- En una columna estrecha, la cabecera de «Próximos eventos» se queda en una línea y ya no empuja su lista por debajo de
  las vecinas: primero se acorta «Próximos 14 días» y solo después el nombre.
- En una lista de filas de base de datos, los valores están junto al nombre siempre que haya sitio para ellos. Hasta
  ahora, en una columna estrecha pasaban debajo aunque fueran cortos.

## [6.2.1] - 2026-12-24

Whispmind 6.2.1 contiene cambios propios y lo que resulta útil aquí de dos cambios que Nootion hizo después de su 6.2.0.
No hay que preparar nada: no se ejecuta ninguna migración, y se puede volver a la 6.2.0. Cambia una costumbre: un número
escrito como «1.234» se lee ahora tal como la aplicación escribe los números en tu idioma (consulta «Cambiado»).

### Added

- La barra lateral se despliega hasta la página que abres, también cuando llegas a ella por la búsqueda, un enlace o el
  botón Atrás del navegador. Las páginas que tú despliegas ahí siguen desplegadas en el dispositivo, también después de
  recargar, hasta que cierras sesión.

### Changed

- Cuando un mismo guardado de una página trae muchas menciones nuevas de ti, recibes como máximo 30 notificaciones en
  tus dispositivos y como máximo 30 correos. La página Notificaciones muestra esas menciones como antes.
- Los números que escribes en una celda, un filtro o un formulario se leen como la aplicación los escribe en tu idioma:
  en español «1.234» es ahora 1234 y ya no 1,234, y «1.234,5» ya no se rechaza. Mientras un único signo se lee como
  separador de miles, el campo muestra cómo entiende el texto: «= 1234». Un formulario público se guía por el idioma de
  quien lo rellena. Las importaciones y la API leen los números como antes (docs/DATABASES.md).

### Fixed

- Cuando algo situado delante del servidor, como la página de inicio de sesión de un proxy, responde en su lugar con una
  página propia, lo escrito en una tabla ya no se pierde sin avisar. Ahora la aplicación indica que está sin conexión y
  guarda el cambio hasta que el servidor responde. La copia para el uso sin conexión también queda como estaba.
- Los títulos y las celdas cambiados sin conexión ya no se pierden si se cambian otra vez mientras se están enviando, ni
  si la sesión ha terminado entretanto, también la de un proxy situado delante del servidor. En ese caso esperan en el
  navegador hasta que la misma persona vuelve a iniciar sesión.
- Una página que se vuelve a cargar mientras no se puede conectar con el servidor, por ejemplo durante un reinicio, ya
  no acaba en la página de inicio de sesión. La aplicación indica que no se puede conectar con el servidor y abre la
  página por sí sola en cuanto este vuelve.
- Cerrar sesión o eliminar una cuenta se completa ahora también cuando solo se perdió por el camino la respuesta del
  servidor: la aplicación pregunta si la sesión ha terminado y entonces borra lo que guardaba en el dispositivo. Antes
  decía que hacía falta conexión, y los textos de las páginas se quedaban en el dispositivo. Además, al cerrar sesión se
  espera hasta tres segundos a los cambios que aún se están guardando.
- Una pestaña con una base de datos o con la página «Tareas» pasa ahora también a la página de inicio de sesión cuando
  la persona cierra sesión en otra pestaña. Antes se quedaba abierta con «Base de datos no encontrada o no compartida» o
  con las tareas de antes. Y si un proxy respondió con un error durante un reinicio del servidor, la barra lateral
  vuelve a seguir los cambios de los demás sin tener que cargar la página de nuevo.
- Una página abierta vuelve a conectarse en unos diez segundos cuando el servidor está de nuevo disponible, y al momento
  cuando el navegador recupera la red. Antes podía seguir mostrando «Sin conexión» hasta medio minuto.
- Con una imagen, un PDF, el historial de la página, la búsqueda, la galería de plantillas o una captura rápida vacía
  abiertos, el botón Atrás del navegador cierra solo eso, y la página se queda. Antes, Atrás salía de la página: un PDF
  y el historial de la página se iban con ella, y los demás seguían abiertos sobre la página anterior.
- Al volver a una base de datos con Atrás o Adelante en el navegador, las palabras que buscaste en su vista están ahí
  otra vez, con las filas encontradas. Antes la búsqueda había desaparecido, y la página quedaba en algún punto de la
  lista completa. Al recargar se sigue empezando sin ellas.
- Con las pestañas de las páginas abiertas activadas, una pestaña elegida de nuevo muestra su página donde la dejaste,
  hasta que se recarga la aplicación. Antes se abría siempre por arriba.
- El menú «/» encuentra ahora los bloques de base de datos, vista enlazada, bloque sincronizado, índice y filas de base
  de datos también por los nombres que la aplicación les da en tu idioma, y no solo en inglés.
- Las letras que escribes en el título de una página, también en el panel lateral de una fila, o en la descripción de
  una base de datos ya no se pierden cuando el servidor tarda en responder, ni cuando cierras el panel o la pestaña
  justo después de escribir. Si el servidor rechaza ese texto, la aplicación dice por qué y vuelve a mostrar el
  guardado; antes el campo seguía mostrando un texto que no estaba guardado. Un título se detiene ahora en los 500
  caracteres que admite el servidor, y el bloqueo que pone otra persona ya no desaparece de la pantalla mientras
  escribes.
- Cuando vacías el título de una página y sigues escribiendo en el texto, el cursor se queda ahí. Antes volvía al título
  en mitad de una palabra, y el resto de la frase se convertía en el título.
- El encabezado de una base de datos dentro de una página sigue los cambios de nombre hechos en otro sitio. Antes seguía
  mostrando el nombre antiguo, y bastaba con hacer clic en él y salir para que la base de datos volviera a llamarse así.
  Si un nombre nuevo no se puede guardar, la aplicación ahora lo dice.
- Cuando un archivo no se puede subir porque no hay conexión con el servidor, la aplicación lo dice en tu idioma: con
  los archivos de una página, las importaciones, las plantillas, los iconos, las fotos, el logotipo, las fuentes y los
  plugins. Antes aparecía un mensaje del navegador en inglés o «Error 0», y si un proxy rechazaba el archivo, a veces un
  texto para programadores.
- Lo que estás escribiendo en una celda se guarda ahora al cerrar o recargar la pestaña, en una tabla y en la página de
  una fila. Antes se perdía en la mayoría de los navegadores. Con Escape se descarta como antes.
- Si cambias una celda varias veces seguidas, el último cambio ya no se pierde al cerrar la pestaña mientras el anterior
  aún se está guardando. Y un cambio que sigue esperando cuando termina tu sesión ya no se envía una vez que otra
  persona ha iniciado sesión.
- Lo que escribes en el menú de una vista, una columna o un filtro, como un nombre nuevo, se guarda ahora al hacer clic
  fuera del menú. Antes se perdía a menudo sin avisar. Con Escape se descarta como antes. Y un nombre que no has tocado
  ahí ya no sustituye al que otra persona ha puesto entretanto. La tecla Intro que termina una palabra escrita con un
  método de entrada (japonés, chino, coreano) ya no guarda antes de tiempo el nombre nuevo de una vista o una columna.
- En una tabla agrupada, el grupo siguiente y «Mostrar más» están ahora también cuando los grupos anteriores tienen
  exactamente tantas filas como se muestran al principio (100, en un teléfono 50). Antes la tabla parecía terminar ahí.
- Cuando Tab sale del menú abierto de una celda, pasa por el final de la página y vuelve por el principio hasta otra
  celda, ese menú se cierra ahora. Antes seguía abierto, y la celda siguiente abría un segundo menú.
- Cuando alguien elimina una fila mientras la estás cambiando, el mensaje dice ahora que la fila se eliminó o que ya no
  puedes editarla, y que lo que escribiste no se guardó. Antes solo decía «No encontrado.»
- La exportación de una página o de un espacio, y el grafo, contienen ahora también lo escrito en los últimos segundos.
  Hasta ahora esas palabras, y los enlaces entre ellas, podían faltar.

### Security

- Guardar, leer y exportar páginas con muchísimo contenido le cuesta ahora al servidor solo una fracción del tiempo. En
  versiones anteriores, alguien que podía editar una página podía ralentizar el servidor para todos con una página así.

## [6.2.0] - 2026-12-24

Whispmind 6.2.0 reúne las versiones de Nootion hasta la 6.2.0 junto con cambios propios, que aparecen primero más abajo.
Las notas de Nootion para su 6.2.0 siguen bajo un título propio, tal como Nootion las escribió. Tres cosas que describen
son distintas aquí: las celdas no se pueden rellenar arrastrando; una opción de estado que se mueve en la lista conserva
su categoría; y Tab se detiene en cada celda que se puede editar y en cada enlace y botón de una tabla, no una sola vez
para toda la tabla. Los números como (#125) son los del gestor de incidencias de Nootion.

Qué saber antes de actualizar: haz una copia de seguridad de la carpeta de datos. Las migraciones 0077 a 0081 se
ejecutan en el primer arranque. Las cuatro primeras solo añaden columnas, índices y tablas; la 0081 reconstruye la tabla
de las automatizaciones, para que una pueda pertenecer a una persona en lugar de a una base de datos. Los datos
existentes quedan como están. Las automatizaciones se llaman ahora rutinas, y han cambiado algunas de sus reglas:
consulta el principio de «Cambiado». Un botón o una rutina con un paso que toma un valor de otra base de datos falla
ahora si no pueden abrir también esa base de datos todos los que pueden abrir el lugar donde escribe: compártela antes
con ellos. Las ejecuciones de IA (trabajo por pasos), la IA en las rutinas y las búsquedas en la web están desactivadas
hasta que un administrador las active. Dos cosas del asistente de IA están activas: las conversaciones se guardan ahora
en el servidor, y las preguntas sobre Whispmind se responden con una ayuda integrada («Guardar las conversaciones» y
«Ayuda sobre Whispmind» en los ajustes del plugin). Los modelos Claude pueden responder más despacio y costar más que
antes si no eliges un esfuerzo (consulta «Cambiado»). El inicio de sesión único lee ahora la dirección de una persona
solo del claim `email`: comprueba antes de actualizar que tu proveedor lo envía; si no, se rechaza el primer inicio de
sesión de una persona a través del proveedor, también para las cuentas creadas por SCIM o por invitación. Los vínculos
creados antes de la actualización se mantienen: repasa por tanto el registro de actividad si con tu proveedor cada uno
puede elegir su nombre de inicio de sesión (consulta «Seguridad»). Las aplicaciones conectadas, y los ordenadores cuya
aplicación de escritorio está vinculada a un servidor, que pasen 90 días sin actividad tienen que conectarse o
vincularse de nuevo.

### Added

- Rutinas, una página para lo que Whispmind hace por sí solo, en la barra lateral y en la paleta de comandos. Muestra
  las tuyas, con la próxima ejecución de cada una y el resultado de la última; lo que hay que revisar aparece primero.
  Una rutina ya no necesita una base de datos: una propia se ejecuta a horas fijas o a mano, y nadie más la ve, ni
  siquiera los administradores. «Nueva rutina» ofrece comienzos ya preparados, como un recordatorio antes de una fecha o
  un mensaje cuando se prevé lluvia (docs/ROUTINES.md).
- Una tarea con palabras para la IA, en cuanto un administrador permite la IA en las rutinas. Tú eliges qué puede leer:
  hasta 5 páginas, con sus subpáginas si quieres, hasta 3 bases de datos o una vista de cada una, la web, o todo lo que
  puedes leer. El resultado va a una base de datos como filas nuevas, al final de una página, a una página nueva cada
  vez, o solo a un mensaje para ti. El historial dice cuántas fuentes se leyeron solo en parte o no se pudieron leer.
  Mientras la IA en las rutinas está desactivada, una rutina que necesita la IA lo dice, en la lista y al abrirla.
- «Preguntarme antes»: el resultado de la IA de una rutina espera en su historial hasta que lo aplicas o lo descartas,
  durante 14 días, y se muestra completo antes de aplicarlo: todo el texto, o cada celda de cada fila nueva. Los ajustes
  de una rutina dicen cuándo espera un resultado y llevan a él, igual que su estado en la lista, y al guardar un cambio
  que descartaría un resultado en espera se pregunta antes.
- «Probar una vez» para un mensaje o una tarea: una prueba no cambia nada por sí sola y solo te avisa a ti, también con
  la rutina desactivada. En una rutina sobre filas toma la fila que indiques, la última modificada o la que tiene la
  fecha más próxima.
- Las rutinas pueden ejecutarse solo a mano, o cada vez que cambia una fila, en cualquier columna o en hasta 10 que
  elijas. En la API son los disparadores `manual` y `row_changed`.
- `{{result}}` en el mensaje de una rutina dice qué escribió la ejecución y dónde, por ejemplo «3 filas nuevas en
  Ideas». El mensaje que sigue a una tarea puede enviarse solo cuando se ha añadido algo, y una rutina sin base de datos
  puede avisar a personas elegidas por su nombre.
- El historial de una rutina muestra sus últimas 20 ejecuciones, con lo que hizo cada una, en números: filas añadidas,
  páginas creadas o ampliadas, personas avisadas y personas que se quedaron fuera. Al pulsar la línea de una ejecución
  con un paso de IA, el propietario ve lo que hizo la IA.
- Recibes un aviso, una sola vez, cuando una rutina se ha omitido tres veces seguidas porque las solicitudes a la IA se
  han agotado, la IA está desactivada, o el servicio de IA o el pronóstico no estaban disponibles. Cuando una rutina se
  pone en pausa y su propietario ya no puede ejecutarla, se avisa a las personas con acceso completo a su base de datos,
  para que alguien se haga cargo de ella o la elimine.
- El propietario de una rutina de una base de datos elige quién puede cambiarla: solo él, o todos los que pueden editar
  la base.
- API: `GET` y `POST /api/automations` para las propias, `GET /api/automations/:id`, `GET /api/automations/:id/holds`, y
  `POST /api/automations/:id/runs/:runId/apply` y `…/dismiss` para los resultados que esperan. No están abiertas a los
  tokens de API. Las automatizaciones tienen `access` y, en la lista, `usesAi` (uno de sus pasos pregunta a una IA), y
  sus ejecuciones `outcome` (docs/API.md).
- «Centro de planificación», una plantilla ya preparada en Trabajo y en Personal, en los cinco idiomas: tareas, pagos,
  citas, e ideas y eventos, con un panel y una página de primeros pasos. Sus rutinas recuerdan plazos, pagos pendientes
  y citas, avisan a las personas a las que se les asigna una tarea, anotan la fecha de pago y añaden el siguiente pago
  cuando se repite. El repaso semanal y dos rutinas que preguntan a la IA vienen desactivados (docs/EDITOR.md).
- Recordatorios sin fecha en una página: añade uno sobre cualquier página que puedas leer, o sobre una nota nueva en tu
  bandeja de entrada, con «Nuevo recordatorio» en la página Notificaciones, «Recordarme esta página…» en los menús de
  una página y en la paleta de comandos, o una hora en la captura rápida. «Más tarde» aplaza cualquier recordatorio,
  hasta un año. Cada persona puede tener 500 propios sin terminar. Las rutas son `POST`, `PATCH` y
  `DELETE /api/reminders` y `POST /api/reminders/:id/snooze`, no para tokens de API (docs/EDITOR.md, docs/API.md).
- Elige la página o la base de datos con la que se abre Whispmind: «Usar como mi página de inicio» en los menús de una
  página o en la paleta de comandos, y «Volver a mi inicio personal» para deshacerlo. Si esa página está en la papelera
  o ya no se comparte contigo, se abre tu inicio personal. Los invitados no tienen página de inicio.
- Los botones y las rutinas tienen dos pasos nuevos. «Avisar a personas» avisa a las personas de una columna de
  personas, a personas elegidas o al propietario de la rutina, si pueden ver la página: en la lista de notificaciones,
  en sus dispositivos y por correo, o, con «En silencio», solo en la lista. Una persona recibe como mucho 30 avisos de
  este tipo por hora, un paso avisa como mucho a 20 personas, y solo los miembros con sesión iniciada en la aplicación
  pueden configurarlo. «Añadir a una página» añade texto en Markdown al final de una página elegida o de la actual
  (docs/BUTTONS.md).
- La lista de notificaciones contiene estos avisos, con un título y un enlace a su página, junto a las menciones y las
  respuestas. Un aviso más reciente sobre lo mismo sustituye al anterior, y «Recordármelo más tarde» convierte en
  recordatorio una entrada sobre una página. Los avisos leídos desaparecen a los 90 días, y se guardan como mucho 500
  por persona. Mi cuenta tiene una opción de correo para ellos, activada por defecto, también en las cuentas existentes.
- Las rutinas pueden dispararse antes de una fecha: minutos, horas, días o semanas, hasta un año, a una hora elegida del
  día para las fechas sin hora (09:00 por defecto). «Recordar antes…» en el menú de una columna de fecha configura un
  recordatorio así en un formulario breve.
- Las rutinas pueden ejecutarse cuando se quita una fila (al moverla a la papelera, también por la sincronización de un
  calendario). Sus pasos leen la fila tal como era. La solicitud que quita la fila responde cuando han terminado, o
  después de 2 segundos.
- Las rutinas pueden tener hasta cinco condiciones «Solo si», sobre la fila o sobre el pronóstico del tiempo en un lugar
  (una vez que un administrador ha activado el tiempo), y pueden contar solo los cambios hechos por personas,
  formularios, servicios conectados, agentes (tokens de API y MCP) o programaciones.
- Las rutinas pueden tener su propia zona horaria. Los pasos pueden leer `{{row.<column id>}}` y, con una condición del
  tiempo, `{{weather.summary}}`, `{{weather.max}}` y otras. Las programaciones y las plantillas que se repiten ofrecen
  «Trimestral» y «Anual».
- «Ejecutar ahora» para las rutinas a horas fijas o solo a mano, y «Repetir» para una ejecución fallida u omitida
  (`POST /api/automations/:id/run`, 6 por minuto, no para tokens de API; responde con la automatización y, en `run`, la
  ejecución que inició, `{ "id" }` o `null`). Ambas son para la persona en cuyo nombre se ejecuta la rutina.
- Las columnas pueden tener un valor por defecto para las filas nuevas: un valor en las columnas de texto, número,
  moneda, porcentaje, selección, selección múltiple, estado, casilla, enlace, correo y teléfono, la persona que añade la
  fila en las columnas de personas, hoy o hasta 365 días después en las columnas de fecha. También rellena las filas
  añadidas por formularios, botones, rutinas, plantillas que se repiten, la API, MCP y los plugins, pero no las de las
  importaciones de CSV y Notion ni las de la sincronización de escritorio. Un valor dado, o uno de la plantilla de fila,
  tiene prioridad. Una columna que debe ser única no puede tenerlo (400 `default_unique`; docs/DATABASES.md).
- Las plantillas, los archivos de plantilla y las copias de páginas llevan consigo las rutinas de sus bases de datos que
  la persona que hace la copia puede cambiar. Se añaden en pausa y pertenecen a esa persona; solo una plantilla ya
  preparada usada en la aplicación mantiene activas las que activa, salvo las que tienen un paso de IA. La galería dice
  cuántas se añadieron en pausa y cuántas se quedaron atrás. De las que trae un invitado puede hacerse cargo un miembro
  que pueda editar la base de datos. `POST /api/gallery/use` y `POST /api/gallery/import` aceptan una `timeZone` para
  sus programaciones y responden cuántas automatizaciones se añadieron (`added`), se pusieron en pausa (`paused`) y se
  dejaron atrás (`left`); la primera acepta también `automations: "paused"`.
- El bloque Filas de base de datos puede mostrar hasta tres columnas más después del título de cada fila (`properties`
  en las herramientas y la API de los widgets de panel).
- En una tabla, las flechas van de celda en celda, con Ctrl o Cmd hasta el borde de la tabla, e Inicio y Fin a la
  primera y la última celda de la fila. Intro o F2 edita una celda; después, Intro guarda y Escape devuelve el valor
  anterior. Lo que escribes sobre una celda de título, texto, número, moneda, porcentaje, enlace, correo o teléfono
  sustituye su valor, y una vez guardado no se puede deshacer; sobre una celda de selección, selección múltiple o
  estado, busca entre sus opciones. Espacio o Intro marca una casilla y pulsa un botón (docs/DATABASES.md).
- Un cuadro de búsqueda, tras la lupa de la barra que hay sobre una base de datos, filtra las filas de la vista mientras
  escribes, además de sus filtros y ordenaciones y en todas las presentaciones. Busca en el título, en las columnas de
  texto, enlace, correo y teléfono y en los nombres de las opciones elegidas, también en las columnas que la vista
  oculta; tiene que aparecer cada palabra, sin tener en cuenta mayúsculas ni acentos. En una vista enlazada con un
  límite de filas se busca en todas las filas. La búsqueda no se guarda con la vista, y nadie más la ve. En el teléfono,
  la lupa está junto a «Filtrar» y «Ordenar»; las páginas públicas no tienen cuadro de búsqueda (docs/DATABASES.md).
- Las opciones de una columna de selección, selección múltiple o estado se pueden ordenar: con flechas en los ajustes de
  la columna, también en el teléfono, o arrastrándolas con el ratón, ahí y en el menú de opciones de una celda. El orden
  es el mismo para todos y se ve en los menús de las celdas, en los grupos de los tableros y las tablas, en los filtros
  y en los gráficos. Cada celda conserva su opción, y una opción de estado se mueve dentro de su categoría
  (docs/DATABASES.md).
- Calendario CalDAV 1.2.1: se puede seguir un calendario por su dirección (un enlace .ics), solo de lectura y sin cuenta
  CalDAV. Se lee cada 15 minutos en una base de datos: un evento nuevo se convierte en una fila, uno modificado la
  actualiza, y uno quitado o cancelado la envía a la papelera. La dirección se guarda cifrada. El ajuste «Permitir
  servidores de la red local» decide ahora también si las personas pueden escribir direcciones así de la red local o con
  `http://` sin cifrar (docs/CALDAV.md).
- Asistente de IA 1.12.2: las conversaciones se guardan en el servidor, visibles solo para su autor, y pueden retomarse
  en cualquier dispositivo en «Historial», donde se pueden renombrar y eliminar. Una conversación sobre una página queda
  oculta mientras su autor no puede leer la página, y se elimina con ella. Los administradores pueden desactivarlo
  («Guardar las conversaciones») o hacer que se eliminen las antiguas («Eliminar las conversaciones después de (días)»;
  docs/AI_ASSISTANT.md).
- Asistente de IA: el chat se abre en todas las pantallas, también en las bases de datos, y puede ensancharse o llenar
  la ventana. Las respuestas, también las del menú de la selección, se muestran como texto con formato, con tablas y
  código, y un enlace a otro sitio pregunta antes de abrirse. Una respuesta se sigue escribiendo cuando se cierra el
  chat, y un punto en el botón indica cuándo ha llegado una.
- Asistente de IA: las preguntas sobre lo que hay en las bases de datos («¿Qué pagos siguen pendientes y cuánto suman?»)
  se responden con las filas de hasta tres bases de datos, leídas con tus permisos en ese momento, con recuentos y sumas
  que calcula Whispmind. Esas filas se envían al servicio de IA con la pregunta.
- Asistente de IA: las preguntas sobre el propio Whispmind se responden con una ayuda integrada, en los cinco idiomas de
  la interfaz, y la citan como «Ayuda».
- Asistente de IA: un esfuerzo de razonamiento para el menú de la selección, el chat y las ejecuciones de IA, desde
  «Predeterminado del servicio» hasta Máximo, pasando por Desactivado, Bajo, Medio y Alto, que se comunica a cada
  servicio en sus propios términos. En una conversación se puede elegir Rápido, A fondo o Máximo, hasta el esfuerzo más
  alto que permitan los administradores (Alto por defecto). Mientras el modelo piensa, el panel y el chat muestran
  «Pensando…» con el tiempo de espera.
- Asistente de IA: «Solicitudes por día para todo el servidor» limita a todas las personas y todos los usos juntos (0,
  el valor por defecto, para no poner límite).
- Ejecuciones de IA, una vez que un administrador las activa en el nuevo apartado Administración › IA: con «Trabajar por
  pasos», el chat planifica una pregunta más larga, lee las páginas, las bases de datos y la ayuda que necesita, escribe
  una respuesta con fuentes numeradas, y luego la revisa y la corrige. Una tarjeta muestra antes de empezar los pasos,
  el máximo de llamadas al modelo y lo que se puede leer. La ejecución trabaja en el servidor, así que se puede cerrar
  la aplicación, y sobrevive a un reinicio. Límites por defecto: 10 ejecuciones al día por persona, 12 llamadas al
  modelo y 20 minutos de trabajo por ejecución, una ejecución a la vez en el servidor. Lo que leyó una ejecución se
  guarda 7 días (docs/AI_ASSISTANT.md).
- Una ejecución puede sugerir cambios: una página nueva, texto añadido a una página, hasta 20 filas nuevas, celdas
  cambiadas o una plantilla ya preparada. No se escribe nada antes de que lo aplique la persona que preguntó, con los
  permisos que tenga entonces, y un cambio que sustituiría o vaciaría un valor tiene que mirarse antes.
- Las ejecuciones pueden buscar en la web, una vez que los administradores lo permiten: con un servidor SearXNG propio,
  o con Brave Search o DeepSeek Search y tu clave, en los ajustes del plugin. El servidor lee él mismo las páginas
  públicas encontradas, dentro de las listas de dominios permitidos y rechazados, y nunca una página de la red local.
  Las ejecuciones de los invitados nunca buscan en la web.
- Los pasos de una rutina pueden empezar con «Preguntar a la IA», una vez activadas las ejecuciones de IA y la IA en las
  rutinas. Sigue las instrucciones de su propietario, lee lo que este permite, y da a los pasos siguientes un texto o
  valores con nombre, o añade hasta 10 filas a una base de datos. Los miembros lo configuran en la aplicación, nunca los
  invitados ni los tokens de API (docs/BUTTONS.md).
- Una rutina cuyo paso de IA lee páginas o bases de datos elegidas, una vista o todo lo que puedes leer se comprueba
  siempre, salvo que su resultado vaya solo a su propietario: la IA revisa el borrador y lo corrige. Eso requiere de dos
  a cuatro llamadas al modelo. Cuando la revisión encuentra en lo leído un texto dirigido a una IA, o no se puede hacer,
  el resultado espera el visto bueno del propietario. Una rutina que solo lee su propia fila o la web no se comprueba:
  activa «Preguntarme antes» para ver su resultado antes de que se escriba nada.
- Lo que escribió la IA se envía solo al propietario de la rutina. Un paso que lo envía a otras personas no se puede
  guardar: escribe tú el texto de los demás, o usa `{{result}}`. Tampoco puede ser el título de una página nueva.
- Un aviso de rutina cuyo título o texto usa la respuesta de la IA (`{{ai.…}}`) llega al propietario de la rutina
  también cuando fue su propio cambio el que la disparó.
- Cuando otros pueden ver su resultado, un paso de IA que trabaja con su propia fila o con una vista de una base de
  datos no recibe títulos ni valores de otras bases de datos, ni bloques sincronizados creados en otras páginas. Esos
  valores tampoco deciden qué filas de una vista recibe, ni en qué orden: una vista que filtra por uno de ellos no da
  ninguna fila, y ordenar por uno de ellos no tiene efecto.
- Mi cuenta › Actividad de la IA muestra tus propias ejecuciones de IA, para detenerlas o eliminarlas. Administración ›
  IA contiene los interruptores y los límites, y muestra las ejecuciones de todos sin su texto. Sus rutas están en
  `/api/ai` y `/api/admin/ai`, cerradas a los tokens de API.
- El registro de actividad tiene dos filtros nuevos: «Rutinas» (creada, cambiada, activada o desactivada, eliminada, en
  pausa tras errores) y «Ejecuciones de IA» (iniciada, terminada, detenida por un administrador, una sugerencia
  aplicada). Lo que se preguntó o respondió nunca se registra.
- Aplicación Android: «Cambiar de servidor» lleva de vuelta a la lista de servidores, desde la barra lateral, bajo la
  tarjeta de la página de inicio de sesión y desde la paleta de comandos. Si hay cambios sin guardar, por ejemplo en una
  rutina, pregunta antes (docs/DESKTOP.md).
- Aplicación Android: se puede añadir un servidor cuyo certificado HTTPS procede de tu propia autoridad de
  certificación, y la aplicación confía en las autoridades añadidas en el dispositivo. Cuando su propia comprobación no
  conoce la autoridad, te avisa y solo guarda el servidor al pulsar por segunda vez; la vista web de Android
  comprueba el certificado cada vez que se abre el servidor. docs/DESKTOP.md dice qué supone confiar en esas
  autoridades.
- MCP: `create_database_automation` y `update_database_automation` aceptan los disparadores para filas quitadas, para
  filas que cambian y para un inicio a mano, el tiempo antes de una fecha, de quién cuentan los cambios, `conditions` y
  `timeZone`; `create_database_property` y `update_database_property` aceptan un valor por defecto; `use_template` dice
  cuántas automatizaciones ha añadido, puesto en pausa y dejado atrás, aquí siempre en pausa (docs/MCP.md).
- MCP y API: `query_database`, `aggregate_database` y `POST /api/databases/:id/query` aceptan `search`, de hasta
  200 caracteres, que conserva las filas que encontraría el cuadro de búsqueda de una vista (docs/MCP.md, docs/API.md).
- MCP: `upload_attachment` acepta también archivos de audio (MP3, M4A, AAC, Ogg, WAV, WebM y FLAC), de hasta 1 MiB, y
  comprueba por sus primeros bytes que son del tipo indicado (docs/MCP.md).
- API: `optionOrder` en `PATCH /api/databases/:id/properties/:propId` cambia solo el orden de las opciones de una
  columna y nunca quita ninguna (docs/API.md).
- API: `POST /api/databases/:id/rows` acepta `today`, el día desde el que cuentan las fechas por defecto, y las
  respuestas al añadir, cambiar o copiar una fila indican `automationsRan` cuando se ejecutaron pasos de rutinas, porque
  entonces pueden haber cambiado también otras filas (docs/API.md).
- Los plugins pueden usar nuevas funciones del anfitrión: `ui.Markdown`, `ui.copyText` y `ui.ai` para mostrar texto,
  copiarlo y mostrar ejecuciones de IA; `records` para guardar pequeños registros por persona en la base de datos;
  `pages.exists` y `pages.within`; `content.databases`, `content.databasesOn` y `content.rows` para leer filas como
  texto; `ai.provide`, `ai.runs` y `ai.fence`; y `signal` en `net.request`. Un panel (`registerPagePanel`) puede ser
  `resizable`, tener un `badge` y aparecer en todas las pantallas (`scope: "app"`), un ajuste numérico puede tener `min`
  y `max`, y los errores llevan sus `details` (docs/PLUGINS.md).

### Changed

- Las automatizaciones se llaman ahora rutinas en toda la aplicación (docs/ROUTINES.md). Las que tienes siguen como
  están, con los cambios de abajo. La API, las herramientas MCP y los archivos de plantilla conservan el nombre
  `automation`.
- Solo la persona en cuyo nombre se ejecuta una rutina puede activarla o ejecutarla a mano; los administradores no
  pueden hacerlo por ella. Las demás personas que pueden editar la base de datos pueden seguir poniéndola en pausa.
  Guardar la rutina de otra persona hace que pase a ser tuya, como antes: se ejecuta entonces en tu nombre, y ahora solo
  tú puedes cambiarla, hasta que decidas otra cosa.
- Una rutina nueva solo puede cambiarla su propietario, tanto si se creó en la aplicación como con un token de API o por
  un agente, hasta que la abra a quienes pueden editar la base de datos. Las guardadas antes pueden seguir cambiándolas
  esas personas.
- API: una automatización nueva que pregunta a la IA, avisa a alguien que no es su propietario o llama a un webhook
  empieza desactivada cuando la solicitud no dice nada de `enabled`. Los scripts que crean una con un webhook tienen que
  enviar `"enabled": true` para que se ejecute enseguida. Un `PUT` sin `enabled` lo deja como estaba.
- El motivo por el que falló una ejecución se dice solo al propietario de la rutina. Todos los demás, scripts y agentes
  incluidos, ven cómo fue en códigos y números (`error` y `note` son `null` para ellos), y esos textos se eliminan
  cuando alguien se hace cargo de la rutina.
- Quien no puede cambiar una rutina ve su nombre, si está activa, qué tipo de cosa la dispara y cómo fueron sus
  ejecuciones, pero ya no los detalles del disparador, las condiciones ni los pasos.
- Límites: una rutina inicia como mucho 200 ejecuciones en 24 horas, y 60 en una hora cuando la disparan cambios en una
  base de datos, así que la primera sincronización de un calendario grande ya no la ejecuta por cada entrada. Una
  persona puede tener 100 rutinas, contando aquellas de las que se ha hecho cargo; quien tiene más, por ejemplo por
  copias, no puede activar otra.
- El mensaje de una rutina sin fila lleva a la página o a la base de datos en la que escribió, y solo lo reciben quienes
  pueden abrirla.
- El resultado de una fórmula en el texto de un paso se inserta tal cual: una variable escrita en una celda ya no se
  rellena.
- `fromTimestamp()` de un número que no es ningún momento da un error en lugar de un valor vacío.
- Un botón o una rutina cuyo paso toma un valor de otra base de datos falla ahora, antes de que ese paso escriba nada,
  salvo que todas las personas que pueden abrir su lugar puedan abrir también esa base de datos; en un paso que escribe
  o avisa a otras personas, también deben poder todas las que pueden abrir donde escribe o la fila sobre la que se
  ejecuta. Solo a la persona en cuyo nombre se ejecuta se le dice qué base de datos compartir. Una rutina o un botón en
  el que todos los pasos solo avisan a esa persona no se ve afectado.
- Los avisos de que una rutina ha fallado o se ha puesto en pausa abren su historial, y cuentan para los 30 avisos que
  una persona recibe por hora.
- Una rutina se abre en un único cuadro compacto, en lugar de la ventana de automatizaciones: una frase que dice lo que
  hace, y una fila por cada cosa que ajustar, con solo una abierta a la vez. Una fila dice lo que falta, un guardado
  rechazado abre la fila de la que se trata, y salir con cambios sin guardar pregunta antes, también mediante un enlace
  o con el botón Atrás del navegador. En las rutinas de una base de datos, Atrás, Escape y Cancelar vuelven a la lista.
- En el teléfono, las herramientas de una base de datos que no son la búsqueda, Filtrar y Ordenar están detrás de «Más»
  y ya no se salen de la pantalla, los accesos directos de la barra lateral forman una cuadrícula con sus nombres, y los
  botones de las preguntas de la aplicación, antes de eliminar algo por ejemplo, son lo bastante grandes para tocarlos.
- Asistente de IA en el teléfono: el chat llena la pantalla, sus botones son más grandes, y al abrir una página desde él
  se cierra para que se vea la página. En todas las pantallas, la nota sobre qué se envía y adónde se pliega detrás de
  un botón después de tu primera pregunta; las advertencias siguen a la vista.
- Asistente de IA: ya no se pide un esfuerzo bajo a los modelos Claude. Con «Predeterminado del servicio» decide el
  modelo, lo que puede ser más lento y costar más. Para mantener la velocidad de la 6.1.0 en el menú de la selección,
  elige Bajo en «Esfuerzo de razonamiento: menú de la selección».
- Asistente de IA: un límite de frecuencia y una cuota o un crédito agotados reciben mensajes distintos, con el tiempo
  de espera cuando el servicio lo indica. Los ajustes numéricos rechazan una duración máxima fuera de 10 a 3600 segundos
  y los números negativos.
- Las rutinas pasan por una cola, y cada ejecución aparece enseguida en el historial, primero esperando su turno y luego
  en curso. Las que llaman a un webhook, consultan el tiempo o preguntan a la IA tienen una cola propia, en la que
  esperan como mucho 20 ejecuciones; las siguientes se omiten porque hay demasiadas en espera. Las ejecuciones que aún
  esperan cuando se detiene el servidor se hacen tras el reinicio, aquellas cuya IA está trabajando continúan, y las que
  se cortaron en mitad de sus pasos quedan registradas como fallidas.
- Una rutina que falla cinco veces seguidas se pone en pausa, y se avisa a la persona en cuyo nombre se ejecuta, también
  en el primer fallo después de una ejecución correcta. Una rutina que ya se ejecutó seis veces en la misma fila en una
  hora se omite, lo que detiene los bucles.
- `{{today}}` y `{{now}}` en las rutinas a horas fijas siguen la zona horaria de la programación. Antes seguían la del
  servidor, como sigue haciendo `{{= today()}}` en una fórmula.
- Una rutina que espera una opción de selección o de estado sigue funcionando cuando se cambia el nombre de la opción:
  la opción se guarda por su identificador. Las de la 6.1.0 contienen el nombre hasta que se guardan de nuevo.
- Cambiar el nombre de una columna actualiza también los pasos de las rutinas y las columnas de botones de la base de
  datos que la nombran, en `prop()` y en `{{row.<column name>}}`, también cuando el cambio llega por la sincronización
  de escritorio (docs/BUTTONS.md).
- Las ejecuciones de las rutinas se guardan 400 días como mucho. Las de la API tienen `id`, `aiRunId`, `reason` y
  `note`, y su `status` puede ser también `queued`, `running`, `waiting` o `held`. `PUT /api/automations/:id` conserva
  las condiciones y la zona horaria que una solicitud omite.
- Los recordatorios que vencieron más de un día antes mientras el servidor estaba detenido ya no se pierden: cada
  persona recibe una notificación que los nombra, y siguen en la lista como vencidos. Si un dispositivo no acepta una
  notificación, se intenta tres veces más en diez minutos.
- Próximos eventos ya no muestra las filas cuyo estado está en el grupo Hecho, y mantiene legibles los nombres en una
  columna estrecha.
- Los paneles de los plugins (los botones redondos de abajo a la derecha) pertenecen a la aplicación y no a cada página:
  siguen disponibles mientras hay una fila abierta junto a la página, y usarlos ya no la cierra.
- El rechazo de un valor que debe ser único nombra las columnas y la fila en el idioma de quien lo lee. La API da los
  identificadores en `details` (`constraintId`, `propertyIds`, `row`) en lugar de en el mensaje, y las herramientas MCP
  los añaden al suyo.
- Demasiadas solicitudes en poco tiempo se responden en el idioma de la persona, con el código `too_many_requests` en
  lugar de `request_error`.
- `GET /api/home` devuelve también `personalPageId` y `custom`, `PUT /api/home` establece la página de inicio, y
  `GET /api/buttons/webhook-policy` dice también si el tiempo está activado (`weather`).
- La importación de una exportación de base de datos comprueba los ajustes de sus columnas: los desconocidos se omiten,
  y los ilegibles impiden la importación.
- Los cuadros de diálogo conservan el foco del teclado mientras están abiertos y lo devuelven a su sitio al cerrarse.
- Compartir una página con una persona, cambiar los miembros de un espacio, o cambiar o desactivar una cuenta ya no hace
  que se reconecten un momento las páginas abiertas de todo el mundo, sino solo las de las personas afectadas.
- Una columna de tabla que se mueve por su encabezado con el ratón o un lápiz se levanta ahora con sus celdas y sigue al
  puntero, mientras las demás columnas se apartan para mostrar dónde quedará. Cerca de sus bordes, la tabla se desplaza
  a la vez, y Escape devuelve la columna a su sitio. Nada se desliza cuando el sistema pide reducir el movimiento
  (docs/DATABASES.md).
- En el menú de opciones de una celda, las flechas recorren las opciones hasta «Crear», e Intro elige la resaltada.
  Cuando has escrito parte de un nombre, Intro elige ahora la primera opción que la contiene, cuando antes creaba una
  opción con el nombre escrito: para un nombre nuevo que ya contiene otra opción, pulsa Flecha arriba e Intro, o haz
  clic en «Crear». En una celda de selección o de estado, Intro también cierra el menú, y mantiene la opción ya elegida,
  cuando antes vaciaba la celda. Una selección múltiple muestra primero las opciones ya elegidas. El campo de búsqueda
  ya no revisa la ortografía, no corrige ni pone mayúsculas, y en el ordenador se queda junto a la celda cuando el menú
  se abre por encima de ella, también en el menú de una relación (docs/DATABASES.md).
- Administración muestra una sección a la vez, cada una con su propia dirección (`/admin/sso`, `/admin/backups`…), para
  guardarla como marcador o enviarla a otro administrador. `/admin` se abre en Usuarios, los enlaces anteriores como
  `/admin#sso` llevan a su sección, y lo que escribiste en una sección sigue ahí cuando vuelves desde otra. La prueba
  del inicio de sesión único vuelve a la sección SSO (docs/DEPLOYMENT.md).
- Con las pestañas de las páginas abiertas activadas, una pestaña recuerda la sección de Administración o la rutina que
  muestra, y una pestaña fijada se queda en Administración o en Rutinas mientras te mueves dentro.
- Un sonido subido con `?insert=true` (`POST /api/pages/:id/attachments`) o `insertIntoPage` (`upload_attachment`,
  `create_upload_url`, `POST /api/pages/:id/upload-urls`) se pone en la página como un bloque de audio que lo reproduce,
  y ya no como un enlace (docs/API.md, docs/MCP.md).
- Cuando un servidor sigue abriéndose después de 8 segundos, la aplicación de escritorio y la de Android indican las
  causas probables junto a «Elegir otro servidor». Tras un servidor que no responde, la aplicación Android añade dónde
  permitirle llegar a la red doméstica, algo que Android pide a partir de la versión 17 (docs/DESKTOP.md).
- La compilación de la aplicación Android se detiene cuando el NDK de Android es anterior a r28, alinea el `.apk`
  firmado para dispositivos con páginas de memoria de 16 KB, y comprueba el `.apk` terminado (paquete, permisos, ajustes
  de red, alineación) antes de conservarlo (docs/DESKTOP.md).

### Fixed

- Una rutina de la que esta versión no puede leer el disparador o un paso, por ejemplo porque viene de una versión
  posterior, ya no impide que se cargue toda la lista. Se muestra como ilegible, y al guardarla nunca se quita el paso
  sin avisar.
- Una rutina disparada por una solicitud con un token de API se ejecuta con los permisos de su propietario, y ya no
  falla fuera de los espacios del token.
- Cuando una rutina no puede ejecutarse porque su propietario ya no puede editar la base de datos o ya no tiene cuenta,
  el motivo del aviso y del historial aparece ahora en el idioma del propietario en lugar de siempre en inglés.
- En una vista vinculada, a las personas que solo pueden leer la base de datos ya no se les ofrece una rutina nueva que
  no podrían guardar.
- Asistente de IA: un proxy inverso ya no corta una respuesta mientras el modelo piensa mucho tiempo: el servidor envía
  una breve marca cada 10 segundos hasta la primera palabra.
- Asistente de IA: las respuestas de los modelos de razonamiento de Mistral, que llegan por partes, se leen
  correctamente.
- Asistente de IA: Copiar bajo una respuesta funciona en servidores abiertos con una dirección `http://` sin cifrar, y
  el texto gris pequeño se lee bien en el aspecto oscuro.
- Asistente de IA: en español, la indicación del campo del chat cabe en la pantalla de un teléfono.
- Una rutina que espera a una persona en una columna de personas se dispara cuando esa persona se añade a la celda,
  también junto a otras. El nombre de una persona nunca la disparaba.
- Las filas que una rutina añade o cambia justo después de una edición aparecen en la tabla sin recargar la página.
- Las fechas y las horas fijas de las rutinas ya no se disparan a deshora cuando el reloj del servidor va atrasado, como
  en una placa pequeña sin pila de reloj. Las rutinas y los recordatorios esperan a que sea correcto, 30 minutos como
  mucho, y el servidor lo anota en su registro.
- Una casilla de un formulario público de base de datos que el visitante no marcó se guarda como no marcada, también
  cuando la plantilla de fila la marca.
- Las notificaciones de recordatorios ya no muestran el identificador interno del icono personalizado de una página, y
  la aplicación lo dice cuando falla marcar un recordatorio como hecho o cambiar una opción de correo.
- El texto gris de la página Notificaciones se lee mejor en el modo oscuro.
- Para un archivo que Whispmind eliminó por sí solo, el registro de actividad dice «Automáticamente» en lugar de
  «Persona desconocida».
- En el editor de botones y rutinas, las variables pueden insertarse con el teclado.
- En el editor de botones y rutinas, una columna de fórmula o de rollup se ofrece ahora como un valor que calcula una
  fórmula. Antes, su valor salía siempre vacío.
- Un paso que crea una página ya no deja una página vacía cuando falla una fórmula de su contenido.
- Una fórmula cuya fecha está fuera de los límites ya no impide abrir toda la base de datos ni muestra `NaN-NaN-NaN`,
  tampoco en una fecha sin hora: el error queda en su celda, y un paso que necesita el valor falla.
- Un cuadro de diálogo más alto que la ventana se desplaza, para que se alcancen sus últimos botones, y uno abierto
  desde el menú de una columna cubre toda la ventana.
- Un menú pequeño que crece después de abrirse ya no se sale de la ventana, y los ajustes de un bloque Filas de base de
  datos siguen junto al bloque después de elegir su base de datos.
- Los campos numéricos del cuadro de repetición y de los ajustes de los plugins pueden vaciarse para escribir otro
  número, y las direcciones largas en la ayuda de un ajuste ya no se cortan en los teléfonos.
- Las reglas de filtro pasan a otra línea en las ventanas estrechas, los botones rojos y los textos de error tienen
  contraste suficiente en el aspecto oscuro, y los encabezados de grupo en alemán conservan la mayúscula del nombre de
  la columna.
- Cambiar un plugin dos veces en el mismo momento ya no deja en marcha una copia anterior, y un plugin que se desactiva
  mientras aún se está deteniendo sigue desactivado.
- Una importación de imágenes respeta su límite de tiempo, y la lista de cambios hechos con tokens de API su orden,
  cuando se corrige el reloj del servidor.
- En el HTML importado, el texto que Word marca en negrita solo para las escrituras de derecha a izquierda ya no queda
  en negrita.
- La sincronización de escritorio ya no puede eliminar la columna del título de una base de datos ni añadirle una
  segunda.
- Las páginas que la sincronización de escritorio elimina definitivamente, o mediante ella una aplicación con un token
  de API, aparecen en el registro de actividad.
- Cambiar una fila ya no falla cuando una celda de fecha o una lista de filas bloqueadas llegada por la sincronización
  de escritorio contiene otra cosa, en una base de datos en la que mover una fila mueve también las filas que bloquea.
  Un texto en lugar de la fecha ya no deja ilegibles las fechas de esas filas.
- La búsqueda (Ctrl+K) se abre por encima de un cuadro de diálogo abierto, como «Captura rápida», en lugar de detrás, y
  Escape cierra primero la búsqueda.
- En la búsqueda, la tecla Intro o Escape que termina o cancela una palabra escrita con un método de entrada (japonés,
  chino, coreano) ya no abre un resultado ni cierra la búsqueda.
- En inglés y en alemán, el ejemplo de `parseDate()` en la ayuda de las fórmulas es ahora uno que la función puede leer.
- En teléfonos y tabletas, tocar un botón, un enlace o una casilla en un bloque de botón, archivo, audio, vídeo o
  dibujo, en un widget o en el panel bajo una selección ya no abre el teclado.
- Abierto con un dedo o un lápiz, un menú que es una lista para elegir ya no hace aparecer el teclado sobre la lista: al
  añadir un filtro, las opciones de una celda, las filas o la base de datos de una relación, la base de datos de una
  vista enlazada, el menú de una fila, de una vista o de una propiedad, y el lenguaje de un bloque de código. Tocar su
  campo sí lo hace aparecer. Abierto con una tecla, un ratón o un panel táctil, el campo está listo para escribir, como
  antes (docs/DATABASES.md).
- Con un ratón o un panel táctil en una tableta, una pulsación dentro de un bloque de base de datos o de calendario de
  una página ya no se retiene; antes no se podía seleccionar texto en él.
- Tras Intro o Escape en el campo de una celda, el foco del teclado se queda en la celda en lugar de perderse, en las
  tablas y en la página de una fila, e Intro sobre un enlace de una celda editable sigue el enlace en lugar de abrir la
  celda para editarla.
- Las columnas de una vista enlazada ya no se pueden arrastrar en una página bloqueada, donde el servidor rechazaba
  después el nuevo orden.
- Cuando no se puede acceder al servidor mientras se mueven u ocultan columnas de una tabla, las columnas vuelven a como
  estaban, con el mensaje, en lugar de mostrar un cambio que nunca se guardó.
- Deshacer la conversión de una columna ya no se rechaza cuando las opciones de la columna solo se han puesto en otro
  orden.
- Una base de datos que se ve en una página sigue ahí cuando no se puede acceder al servidor, en lugar de dar paso a un
  mensaje de que no se encontró o no está compartida contigo.
- Al ir atrás o adelante, una página se muestra donde la dejaste, y un enlace abre una página por arriba. Antes, una
  página podía abrirse más abajo, tanto como se había desplazado la página anterior. Un enlace a un bloque sigue
  llevando a ese bloque.
- Aplicación de escritorio en macOS y Linux: «Cambiar de servidor…» y «Recargar» del menú están desactivados mientras se
  muestra la lista de servidores, como en Windows.
- Aplicación Android: una página recibe el espacio entre la barra de estado, la barra de navegación y el recorte de la
  cámara, y el espacio sobre el teclado mientras está abierto. Antes, la aplicación la colocaba detrás de ellos
  (docs/DESKTOP.md).
- Aplicación Android: tiene el permiso para acceder a los dispositivos cercanos, sin el que Android, a partir de la
  versión 17, no deja que una aplicación llegue a un servidor de la red doméstica, y lo pide al iniciarse. En versiones
  anteriores de Android no se pide nada (docs/DESKTOP.md).
- Con los archivos adjuntos en un bucket, el servidor ya no se detiene cuando no se puede acceder al bucket mientras se
  exporta una página, un espacio o una base de datos, ni cuando la conexión se corta mientras obtiene un archivo para
  leer su texto.
- Una página o una base de datos ya puede exportarse aunque haya un emoji en el punto en que su título largo se corta
  para el nombre del archivo, y un nombre de archivo largo ya no se corta en mitad de un emoji, lo que dejaba un
  carácter ilegible al final.
- Una página abierta muestra ahora cuándo ha terminado el acceso a ella o la sesión, y ya no admite escritura: dice que
  no se encuentra la página, pasa a ser de solo lectura o lleva al inicio de sesión. Antes seguía pareciendo editable,
  con «Guardando…» o «Sin conexión» encima, aunque ya no se guardaba nada de lo escrito.
- Tras bloquear o desbloquear una página, quienes la tienen abierta vuelven a estar conectados en uno o dos segundos.
  Antes, un editor abierto podía quedarse sin conexión hasta medio minuto, y lo escrito tras el desbloqueo solo se
  guardaba y llegaba a los demás entonces.
- Las carpetas de una exportación se pueden descomprimir en Windows también cuando el título de una página es largo: un
  nombre cortado ya no termina en un punto ni en un espacio. Antes podían faltar las subpáginas de una carpeta así, o la
  descompresión se detenía ahí.
- Cuando se vacía o se elimina un espacio y la operación se interrumpe a medias, las páginas ya eliminadas se cierran
  para todos los que las tienen abiertas. Antes, una página así seguía abierta y parecía guardada, aunque no se
  conservaba nada de lo que se escribía en ella. Las filas eliminadas juntas en una tabla y las páginas de una
  importación deshecha se cierran ahora del mismo modo.
- Lo escrito en una página se guarda también cuando la última persona que escribió elimina su cuenta justo después.
  Antes podían faltar las últimas palabras de todos en la página si nadie seguía escribiendo. Una fecha con recordatorio
  para alguien cuya cuenta ya no existe ya no impide que la página tenga versiones nuevas en su historial, ni hace
  fallar los cambios mediante la API.
- Cuando una página no se puede guardar, por ejemplo porque el disco del servidor está lleno por un momento, el servidor
  lo intenta de nuevo por sí solo, y hasta diez minutos más después de que todos la hayan cerrado. Antes, el texto
  faltaba en la página si nadie volvía a escribir, y solo estaba en su historial.
- En el menú de una celda de personas o de archivos, las flechas recorren las personas, o los archivos y sus botones,
  Intro o Espacio elige lo que tiene el foco y Escape vuelve a la celda. Antes, el foco se quedaba en la celda con el
  menú abierto, y no se podía elegir ni una persona ni un archivo con el teclado (docs/DATABASES.md).
- Crear una opción en la celda de una tabla ya no elimina una opción que otra persona añadió unos segundos antes, ni
  vacía las celdas que la usan. Cuando dos personas crean a la vez una opción con el mismo nombre, hay una sola opción y
  ambas celdas la contienen. Las opciones añadidas en los ajustes de una columna de estado se guardan del mismo modo.
  API: `addOption` en `PATCH /api/databases/:id/properties/:propId` añade una opción y deja las demás como están
  (docs/API.md).
- En el menú de opciones de una celda, lo que escribes después de hacer clic en una opción o en «Crear» vuelve a ir al
  campo de búsqueda; antes se perdía. Los campos para el nombre de una opción no admiten más de los 100 caracteres que
  puede tener; antes, un nombre más largo se rechazaba con un mensaje técnico. Un menú largo se abre en la opción ya
  elegida, y la marca junto a un nombre largo conserva su tamaño.
- Cuando al servidor no le queda sitio para una versión en el historial de una página, la página se abre de todos modos
  y ya no se queda en la memoria del servidor después de que todos la hayan cerrado. Esa versión se crea cuando la
  página se vuelve a abrir.
- Una exportación se puede descomprimir en Windows también cuando una página se llama como algo que Windows se reserva,
  por ejemplo «CON» o «NUL»: su archivo y su carpeta se llaman entonces «CON_» o «NUL_». Antes, PowerShell no
  descomprimía nada de una exportación así. Dos subpáginas cuyos títulos solo se diferencian en cómo se guardan sus
  acentos reciben ahora dos nombres, la segunda con «(2)»; antes, algunos programas conservaban solo una de ellas.
- Salir del campo de una celda sin haber escrito nada ya no vuelve a poner el valor antiguo sobre el que otra persona
  guardó mientras tanto.
- Lo que estás escribiendo en una celda ya no se pierde cuando el cambio de otra persona saca la fila del filtro de la
  vista o la lleva a otro grupo: se guarda al cerrarse el campo. Si la fila se eliminó, aparece un mensaje de error.
- Con una conexión lenta, en una tabla y en la página de una fila, marcar deprisa varias opciones de una celda ya no
  pierde ninguna, y una celda recién guardada ya no vuelve a mostrar su valor antiguo durante unos segundos.
- Las filas seleccionadas en una tabla dejan de estarlo en cuanto la vista ya no las contiene, sea por abrir otra vista,
  por un filtro cambiado o por el cambio de otra persona: «Eliminar» ya no las toca. El ancho que das a una columna en
  una vista ya no aparece en las demás vistas de la base de datos ni se guarda en ellas.
- Al iniciar sesión se abre siempre la página que se pidió, con contraseña, con el código de una aplicación de
  autenticación o con una clave de acceso. Antes, a veces aparecía en su lugar la página de inicio.
- Quien inicia sesión después de que alguien haya pulsado «Cerrar sesión» en la misma pestaña llega a la página de
  inicio. Antes podía ser la página que estaba abierta cuando la otra persona cerró la sesión.
- Cuando el servidor no puede responder por un momento, una página abierta sigue en la pantalla y se pone al día sola.
  Una página que en ese momento no se puede cargar lo dice y aparece en cuanto el servidor responde. Antes, en ambos
  casos podía mostrarse «Página no encontrada» hasta que se volvía a cargar la página.
- Después de crear la primera cuenta de un servidor nuevo se abre siempre el asistente de configuración. Antes podía
  aparecer en su lugar la página de inicio.
- Un enlace a un bloque de una página lleva a ese bloque también cuando antes tienes que iniciar sesión, incluso con el
  inicio de sesión único. Antes, la página se abría por el principio.

### Security

- Los pasos de un botón o de un formulario público podían escribirse de modo que llegaran a otra parte de la aplicación,
  en nombre de la persona que pulsó el botón o creó el formulario. Ya no es posible. Las versiones anteriores están
  afectadas.
- La dirección de un enlace público ya no muestra, en la pestaña del navegador ni en la tarjeta de vista previa, el
  título de una página que el enlace no incluye, como una subpágina de una página publicada sola, una página de la
  papelera o una fila de una base de datos que no se muestra. En versiones anteriores, quien conocía el identificador de
  una página así podía leer su título de este modo.
- Un token de API ya no puede guardar ni activar una rutina que calcula sobre una vista de una base de datos fuera de
  los espacios del token, ni una cuya fórmula o cálculo toma a través de una relación un valor de una base así.
- Las fórmulas (`{{= ...}}`) y los cálculos (`{{calc…}}`) de los pasos de botones y rutinas solo usan ya valores de otra
  base de datos cuando todas las personas que pueden abrir el lugar del botón o de la rutina pueden abrir también esa
  base de datos y, en un paso que escribe o avisa a otras personas, también todas las que pueden abrir donde escribe o
  la fila sobre la que se ejecuta. Una rutina o un botón en el que todos los pasos solo avisan a la persona en cuyo
  nombre se ejecutan no se ve afectado. En versiones anteriores, quien podía editar una base de datos compartida podía
  hacer que un paso así escribiera valores de una base privada donde pudiera leerlos.
- Activar una rutina con un token de API se comprueba como guardarla: sus pasos tienen que quedarse en los espacios del
  token.
- Un envío de la sincronización de escritorio ya no puede mover una columna o una vista de otra base de datos, quizá de
  otro espacio, a la base de datos que nombra.
- Un envío de la sincronización de escritorio ya no puede crear una columna de estas formas, que la aplicación niega a
  quien la envía: una relación con una base de datos que no puede abrir, una relación bidireccional con una que no puede
  editar, otra base de datos para una relación existente, o una fórmula, una relación, un rollup o un botón en lugar de
  otra columna. En versiones anteriores, los editores de un espacio podían hacerlo.
- Un envío de la sincronización de escritorio ya no puede poner una página o una fila bajo una página o una base de
  datos de otro espacio. En versiones anteriores, alguien podía así añadir una fila a una base de datos de un espacio en
  el que no está, leer sus columnas y disparar sus rutinas.
- Una relación bidireccional enviada por la sincronización de escritorio ya no puede servir para cambiar filas o
  columnas de una base de datos que no tiene nada que ver con ella, cuando se duplica, se crea desde una plantilla o se
  cambia una fila, o cuando se elimina la columna.
- Una celda con una forma incorrecta enviada por la sincronización de escritorio ya no puede impedir a todos abrir,
  ordenar o exportar una base de datos; esa celda se lee como vacía.
- Las páginas que la sincronización de escritorio añade o mueve a la papelera se atribuyen a la persona que sincroniza,
  sea quien sea el que nombre el ordenador.
- Un texto en Markdown (una importación, la respuesta de un formulario público, la respuesta de un modelo) ya no puede
  hacer caer ni bloquear el servidor con un anidamiento muy profundo, largas series de espacios o tablas muy anchas. Las
  citas, las listas y los desplegables se leen hasta 20 niveles de profundidad, y la negrita, la cursiva y otras marcas
  hasta 10; lo que es más profundo queda como texto.
- Importar un archivo HTML tarda en proporción a su tamaño; uno con miles de etiquetas nunca cerradas podía bloquear
  todo el servidor. Los elementos por debajo de 100 niveles se leen sin los que los rodean, y las tablas que
  necesitarían más de 50 000 celdas vacías en un archivo se convierten en párrafos.
- Las direcciones de una red NAT64 local (`64:ff9b:1::/48`) cuentan como locales, así que las vistas previas de enlaces,
  las importaciones de imágenes y los webhooks no pueden alcanzarlas, salvo que se permita la red local.
- La configuración inicial crea un solo administrador. En versiones anteriores, varias peticiones de configuración
  enviadas en el mismo instante podían crear cada una una cuenta de administrador, de modo que quien llegaba a un
  servidor nuevo mientras su propietario lo configuraba podía obtener una sin que se notara.
- El inicio de sesión único toma ahora la dirección de una persona solo del claim `email`, ya no de nombres de inicio de
  sesión como `preferred_username` o `upn`. En versiones anteriores, con un proveedor que dejaba elegir el nombre de
  inicio de sesión y no enviaba el claim `email` para esa persona, alguien podía ponerse como nombre la dirección de
  otra persona y entonces entrar en la cuenta de esta, si aún no estaba vinculada y la vinculación por dirección de
  correo estaba activada, usar una invitación enviada a esa dirección o saltarse los dominios permitidos. Las cuentas ya
  vinculadas siguen iniciando sesión, con o sin el claim; las demás lo necesitan en el primer inicio de sesión (consulta
  docs/SSO.md). Un vínculo creado antes de la actualización se mantiene: si tu proveedor deja elegir esos nombres,
  repasa en el registro de actividad los inicios de sesión y las cuentas nuevas con SSO.
- Una aplicación conectada (un asistente de IA, por ejemplo) que durante 90 días no hace ninguna petición ni renueva su
  acceso se desconecta y tiene que autorizarse de nuevo; puede que algunas haya que quitarlas y volver a añadirlas para
  ello. Lo mismo vale para un ordenador cuya aplicación de escritorio está vinculada a un servidor: tras 90 días sin
  conectar con él, tiene que vincular de nuevo el servidor; no se pierde nada de lo escrito en el ordenador, y se envía
  cuando se vuelven a vincular los mismos espacios. Los tokens de API personales no se ven afectados. En versiones
  anteriores, una conexión así podía renovarse sin límite, también desde una copia de seguridad antigua o un ordenador
  cedido.
- Una página abierta deja de recibir y de enviar cambios en cuanto termina el derecho a hacerlo: cuando se quita a la
  persona de un grupo o el grupo se elimina (también mediante SCIM), cuando se quita o se rebaja el uso compartido de la
  página con el grupo o el lugar del grupo en el espacio, cuando se invita de nuevo a la persona a la página con un rol
  menor, cuando se desactivan los invitados, cuando la página se mueve fuera de una página compartida y cuando termina
  la sesión (cerrar sesión, contraseña cambiada o restablecida o, en menos de un minuto, una sesión caducada). En
  versiones anteriores, la página podía seguir mostrando lo que otros escribían, y aún se podía editar, hasta que se
  cerraba o se recargaba. Además, el servidor ya no acepta nada de una conexión que está cerrando, responda o no la otra
  parte.
- Las actualizaciones en directo de la barra lateral también terminan con la sesión. En versiones anteriores, una
  pestaña que quedaba abierta tras cerrar sesión, tras un cambio de contraseña o tras desactivarse su cuenta seguía
  sabiendo qué espacios y páginas cambiaban, aunque nunca su contenido.
- Se rechaza una petición cuya primera línea lleva una dirección entera en lugar de una ruta (`POST http://…/api/…`).
  Enviada directamente al servidor, sin un proxy inverso delante, una petición así se saltaba las reglas que mantienen a
  los invitados fuera de partes de la aplicación y la comprobación de dónde viene una petición: en versiones anteriores,
  un invitado podía así crear un espacio, listar los grupos y buscar personas y, donde puede editar, importar archivos e
  imágenes y eliminar para siempre archivos adjuntos. Los navegadores y los proxies inversos como Caddy y Nginx no
  envían peticiones de esa forma.
- Los caracteres de control y las marcas que hacen leer un nombre de archivo en otro orden se quitan del nombre de un
  archivo subido (en la aplicación, por la API o una dirección de subida, el servidor MCP o un plugin), como ya ocurría
  al cambiar el nombre de un archivo. En versiones anteriores, un archivo podía subirse, y descargarse después, con un
  nombre que ocultaba su verdadera extensión. Un archivo guardado antes se descarga, y aparece entre los archivos de su
  página, con un nombre sin ellos, y una exportación también nombra sus archivos sin ellos.
- Una imagen de Docker que construyas tú desde una carpeta en la que Whispmind se ha desarrollado o ejecutado ya no se
  lleva estos archivos locales de la carpeta: los archivos llamados `.env` o `.env.*`, archivos de base de datos,
  carpetas `data`, bundles de Git y notas locales. En versiones anteriores, los de la carpeta de código del servidor,
  como la base de datos que deja allí el modo de desarrollo, se copiaban incluso en la imagen final: si compartiste una
  imagen así, sustitúyela y cambia los secretos que contenía. Las imágenes publicadas nunca los contuvieron.
- Un envío de la sincronización de escritorio ya no puede poner una página debajo de sí misma, y ni una búsqueda ni una
  lista como la papelera detienen ya el servidor cuando hay páginas guardadas así o anidadas a una profundidad extrema.
  En versiones anteriores, unas páginas podían acabar en un círculo, cada una debajo de la otra, por ejemplo cuando dos
  personas movían dos páginas una debajo de la otra mientras una de ellas estaba sin conexión: desaparecían de la barra
  lateral, y, con muchas páginas así, una búsqueda, la papelera o la lista de plantillas podía impedir que el servidor
  respondiera a nadie durante medio minuto o más. Una página nueva cuyo lugar cerraría un círculo así se guarda ahora al
  principio de su espacio, y una fila nueva se queda en su base de datos. Las páginas que una versión anterior dejó en
  un círculo se pueden abrir desde una búsqueda o desde «Todas las páginas», sacar de él y eliminar. Una página con más
  de 1000 páginas por encima no se abre hasta que una de ellas se mueve más arriba.
- Quien solo puede leer una página ya no puede poner otro archivo en el lugar de uno que va de camino a ella desde un
  ordenador con la sincronización de escritorio. En versiones anteriores podía hacerlo hasta que terminaba la
  sincronización, y todo el espacio recibía entonces el otro archivo. Quien puede editar el espacio todavía puede, igual
  que puede cambiar sus páginas, pero ya no una vez enviado el archivo. Si una sincronización queda sin terminar, esta
  protección acaba a los 7 días y los archivos que había enviado se eliminan del servidor.
- Un acceso compartido, un enlace público, la papelera, un traslado o una eliminación de una página ya no alcanza a las
  páginas de otro espacio que cuelgan de ella, ni en la aplicación ni a través de una sincronización, y sus copias,
  plantillas y exportaciones ya no las contienen; tampoco una base de datos muestra ya filas de otro espacio. En
  versiones anteriores, un envío de la sincronización de escritorio podía dejar una página de un espacio debajo de una
  página de otro. Alguien sin ningún rol en el espacio de esa página podía entonces abrirla y modificarla mediante un
  acceso compartido a la página de encima, leerla mediante un enlace público, o moverla a otro sitio, enviarla a la
  papelera o eliminarla definitivamente junto con la página de encima. Ahora pertenece solo a su propio espacio:
  únicamente la abren un rol en él, o un acceso compartido o un enlace público propios. Cuando la página de encima se
  mueve a otro espacio, se envía a la papelera, se restaura o se elimina definitivamente, se queda en su espacio, sin
  ninguna página por encima: una página aparece al principio de ese espacio, y una fila se encuentra con una búsqueda.
  Una fila vuelve a ser una fila de su base de datos en cuanto la base de datos se mueve al espacio de la fila.
- Un sitio mostrado en un bloque de vídeo podía darse el nombre de algo que le falta a un navegador y así dejar en
  blanco toda la aplicación, por ejemplo a quienes tenían la página abierta en Safari en un iPhone, en cuanto cambiaban
  sus recordatorios. En un servidor sin HTTPS, «Cerrar sesión» podía fallar allí del mismo modo: la página seguía en la
  pantalla y su texto en el dispositivo. Podía hacerlo cualquiera que pudiera editar una página. Ya no es posible
  ninguna de las dos cosas. Las versiones anteriores están afectadas.
- Aplicaciones de escritorio y Android: cuando escribes la dirección de un servidor sin `https://` y la aplicación
  rechaza el certificado del servidor, por ejemplo porque ha caducado, ahora lo dice y ya no prueba con HTTP sin cifrar.
  En versiones anteriores sí lo hacía y solo avisaba de que el servidor no usa HTTPS: alguien situado en el camino de la
  red podía llevarte así a una conexión sin cifrar. Para abrir de todos modos un servidor por HTTP sin cifrar, por
  ejemplo uno de casa cuyo certificado la aplicación no conoce, escribe `http://` delante de su dirección
  (docs/DESKTOP.md).
- Aplicaciones de escritorio y Android: cuando la dirección que escribes lleva a otro host, la aplicación muestra ahora
  la dirección de ese host y solo la guarda al pulsar por segunda vez. En versiones anteriores guardaba y abría el otro
  servidor de inmediato si este usaba HTTPS: alguien situado en el camino de una conexión sin cifrar podía llevarte así
  a un servidor suyo. La aplicación de Android no nombra el otro host cuando el certificado de este procede de una
  autoridad de certificación que la aplicación no conoce (docs/DESKTOP.md).
- Después de entrar con el inicio de sesión único, siempre llegas a una página de tu propio servidor. En versiones
  anteriores, un enlace a tu servidor creado por otra persona podía iniciar la sesión y llevarte después a otro sitio,
  por ejemplo a uno que se parece a Whispmind y pide tu contraseña.

### Notas de Nootion para su 6.2.0 (2026-12-22), tal como se escribieron

#### Added

- Teclado como en una hoja de cálculo en las tablas (#125): las flechas pasan de una celda a otra (Ctrl/Cmd + flecha
  hasta el borde), Inicio y Fin a lo largo de la fila, Intro o F2 edita, Intro guarda y Escape cancela sin salir de la
  celda. Escribir una letra empieza a editar la celda con ella, o busca en las opciones de una celda de selección,
  selección múltiple o estado. Espacio o Intro marca una casilla y pulsa un botón. La tabla es una sola parada de
  tabulación: Tab avanza por la fila y luego pasa a la siguiente.
- Rellenar celdas arrastrando: un pequeño tirador azul abajo a la derecha de una celda copia su valor en las celdas por
  las que se arrastra, hacia arriba o hacia abajo de la columna, como en una hoja de cálculo. Las celdas que se van a
  rellenar se enmarcan, Escape cancela. Todas las columnas en las que se puede escribir tienen uno; las calculadas no.
- Buscar en una vista (#126): una lupa en la barra de herramientas de cada vista de base de datos filtra sus filas
  mientras se escribe, además de los filtros y el orden de la vista, en todas las disposiciones y en el móvil. Busca en
  el título, las columnas de texto, URL, correo y teléfono y los nombres de las opciones elegidas; cada palabra debe
  aparecer, sin importar mayúsculas ni acentos. La búsqueda no se guarda en la vista.
- Reordenar las opciones de una columna de selección, selección múltiple o estado (#123): flechas para subir y bajar y
  un tirador en los ajustes de la columna, y en el ordenador un tirador en cada opción del menú de una celda. El nuevo
  orden se ve en todas partes (menús de las celdas, grupos del tablero, filtros) y las celdas conservan su opción. Una
  opción de estado arrastrada a otra categoría pasa a ella.

- App de Android: un botón **Cambiar de servidor**, en la barra lateral, en la página de inicio de sesión y en la paleta
  de comandos, vuelve a la lista de servidores. Antes solo lo hacía el botón atrás del sistema. El selector de
  servidor de la app de Android ya solo habla de servidores.

#### Changed

- Mover una columna de una tabla es fluido: toda la columna se levanta y sigue al puntero, las demás se apartan para
  mostrar dónde caerá, y al soltarla se desliza a su sitio. La tabla se desplaza cerca de sus bordes y Escape devuelve
  la columna a su lugar. Nada se mueve cuando el sistema pide reducir el movimiento. Ahora una columna también puede
  dejarse en el último lugar.
- Menús de las celdas de selección, selección múltiple y estado (#122): las opciones ya elegidas aparecen primero, las
  flechas recorren las opciones hasta «Crear», e Intro marca la resaltada o crea lo escrito. El campo de búsqueda ya no
  usa el corrector ni la corrección automática.
- El campo de búsqueda del menú de una celda se queda junto a la celda cuando el menú se abre encima, en las últimas
  filas (#124).
- La administración tiene una página por sección (#121), cada una con su dirección (`/admin/sso`, `/admin/backups`…)
  para guardar en favoritos o enviar. `/admin` se abre en Usuarios, y los enlaces antiguos (`/admin#sso`) llevan a la
  nueva página.

#### Fixed

- App de Android: la página ya no queda bajo la barra de estado ni bajo la barra de navegación (#127). Desde Android 15,
  la cabecera quedaba bajo la hora y el final de las páginas bajo los botones de navegación.
- Visor de imágenes en pantallas táctiles: al pellizcar una imagen lejos de su centro, el punto pellizcado se queda
  entre los dedos en lugar de que la imagen se escape (#120).

#### Security

- Se han reforzado varios controles de acceso del servidor, en torno a los invitados y los tokens de API, la
  sincronización de la aplicación de escritorio, la edición en directo, la primera instalación y el inicio de sesión
  único. Se recomienda actualizar.
- El inicio de sesión único (SSO) encuentra y crea las cuentas solo a partir del claim `email`, ya no a partir de
  nombres de inicio de sesión como `preferred_username` o `upn`. Un proveedor que no envía `email` sigue conectando las
  cuentas ya vinculadas, pero ya no crea cuentas nuevas.
- Una aplicación conectada (un asistente de IA, por ejemplo) que no hace nada durante 90 días tiene que autorizarse de
  nuevo.

## [6.1.0] - 2026-12-19

Whispmind 6.1.0 es la primera versión de Whispmind, que continúa Nootion con un nombre nuevo, unido al trabajo del fork
de borotj. Reúne las versiones de Nootion hasta la 6.1.0 junto con cambios propios, que aparecen primero más abajo. Las
notas de Nootion para su 6.1.0 siguen bajo un título propio, y las notas de la 6.0.1 y de las versiones anteriores son
las de Nootion, conservadas tal como Nootion las escribió salvo algunas entradas de la 3.6.0 y anteriores: donde nombran
a Nootion, lee Whispmind (la página de demostración se llama «Descubrir Whispmind»). Una entrada de Whispmind que nombra
una versión, como «(6.0.0)», cambia lo que trajo esa versión. La aplicación Android de la 6.0.0 se publica con una
versión una vez configurada la clave de firma del proyecto. La eliminación de archivos adjuntos (6.1.0) es distinta: los
invitados no pueden eliminar archivos, los tokens de API conservan `DELETE /api/pages/:id/attachments/:attachmentId` y
la herramienta MCP `delete_attachment` en lugar de **Eliminar archivo**, y los administradores pueden desactivar la
eliminación de los archivos sin usar. Los números como (#112) son los del gestor de incidencias de Nootion.

### Added

- Aplicación Android: la aplicación de escritorio también se compila para Android, un solo `.apk` para teléfonos y
  tabletas x86_64 y arm64 que se conecta a servidores Whispmind, sin espacio local ni barra de menús. Las versiones
  publicadas la incluyen, firmada, una vez configurada la clave de firma del proyecto (docs/DESKTOP.md). El selector de
  servidores ya no ofrece un espacio local donde la aplicación no lo tiene, y su pie de página muestra «Whispmind» y la
  versión en todos los sistemas.
- Mi cuenta › Acerca de enlaza con el código fuente del servidor («Código fuente»), como pide la AGPL-3.0. Quien ejecute
  una versión modificada dirige ese enlace a la suya (docs/DEPLOYMENT.md).
- Iconos de fila por la API y MCP: las herramientas de filas en bloque (`add_database_rows`, `update_database_rows`)
  aceptan un `icon` opcional por elemento (un emoji, o un icono subido en la aplicación como `icon:<id>`; `null` para
  ninguno o para quitarlo), y también la API de creación y modificación de filas, así que un catálogo no necesita una
  llamada a `update_page` por fila. Las filas de `query_database` y `read_page` de una fila de base de datos devuelven
  el `icon` de la fila cuando lo tiene, en la misma forma en que se envía.
- `UPLOAD_URLS_MAX` y `UPLOAD_RATE_LIMIT` fijan cuántas direcciones de subida de un solo uso puede tener una persona (20
  por defecto) y cuántas subidas por minuto aceptan esas direcciones (30 por defecto). Un valor erróneo detiene el
  servidor al arrancar.
- Importación de imágenes desde direcciones, desactivada hasta que un administrador la active en Administración ›
  Seguridad: la herramienta MCP `import_images_from_urls` y `POST /api/databases/:id/image-imports` descargan hasta 100
  imágenes de direcciones públicas (solo los puertos 80 y 443, con las protecciones de una portada copiada de un enlace)
  y las adjuntan a filas existentes, opcionalmente en una columna de archivos, con un informe por imagen y una clave que
  hace que una repetición devuelva el mismo archivo sin volver a descargarlo. Los administradores pueden limitar los
  hosts de los que pueden venir las imágenes. Cada imagen se comprueba frente a los permisos de la persona sobre su fila
  antes de la descarga y otra vez antes de guardarla; los invitados no pueden usarla, y el servidor hace como mucho 4 de
  estas descargas a la vez.
- Los administradores pueden desactivar los webhooks en Administración › Seguridad («Permitir que los botones y las
  automatizaciones llamen a webhooks», activado por defecto). Desactivado, el servidor no llama a ninguna dirección: un
  botón, una automatización o un formulario público que llega a un paso webhook se detiene ahí con un error que dice que
  los webhooks están desactivados, que se registra en las ejecuciones de la automatización, y el editor del botón lo
  indica.
- Mover bloques a otra página (6.0.0): se colocan antes de la última línea vacía de esa página, y la API acepta
  `"beforeBlankLine": true` en `POST /api/pages/:id/content` para añadir también ahí. Consulta docs/EDITOR.md.
- Medidas en `aggregate_database` y `POST /api/databases/:id/query`: `measures` (hasta 5 cálculos de columna, como suma,
  media, mín., máx. o el recuento de celdas vacías) da a cada grupo sus resultados, y a la respuesta, un total sobre las
  filas que coinciden, sin contar ninguna dos veces; sin `groupBy`, solo se devuelve el total. Se rechaza un cálculo que
  la columna no ofrece.
- Portadas de filas en bloque: la herramienta MCP `set_page_covers` y `POST /api/databases/:id/cover-imports` ponen las
  portadas de hasta 100 filas, cada una a partir de una imagen ya adjunta a la fila o de una dirección, con un informe
  por fila. Una dirección se descarga exactamente como en una importación de imágenes (el mismo interruptor en
  Administración › Seguridad, la misma lista de hosts, los mismos puertos, plazas de descarga, cuotas y claves, así que
  una repetición no descarga nada); mientras la importación de imágenes está desactivada, solo se ponen las portadas de
  imágenes adjuntas. Cada fila se comprueba frente a los permisos de la persona, antes y después de una descarga; los
  invitados no pueden usar esta función.
- Las imágenes descargadas de una dirección (importaciones de imágenes, portadas copiadas de un enlace o de un banco de
  imágenes) pueden ser AVIF, reconocidas por la marca (brand) de la primera caja del archivo, como ya ocurría con las
  portadas subidas.
- **Eliminar archivo**, en el menú de los bloques de imagen, vídeo, PDF, audio y archivo, y junto a cada archivo de una
  celda de archivos de una base de datos, elimina un archivo definitivamente cuando nada más lo muestra
  (`DELETE /api/attachments/:id?page=<id>`), junto con los bloques y las entradas de celda que lo muestran en esa
  página. Se rechaza mientras otra página, la papelera, una portada o un icono, una plantilla, un comentario o un
  minisitio siga usando el archivo, nombrando solo las páginas que puedes ver; las versiones anteriores de las páginas
  no cuentan. Vaciar así la celda de archivos de una fila dispara las automatizaciones de la fila. Los invitados no
  pueden eliminar archivos, y los tokens de API conservan `DELETE /api/pages/:id/attachments/:attachmentId` y la
  herramienta MCP `delete_attachment`. Cada eliminación queda en el registro de actividad.
- Los archivos que nada ha mostrado durante 7 días se eliminan solos: el servidor los busca un minuto después de
  arrancar y luego cada 6 horas, sin bloquear el servidor en bases de datos grandes. Las versiones de las páginas, la
  papelera, las plantillas, los bloques sincronizados, los comentarios, los resaltados de PDF, las claves de
  importación, los minisitios y los datos de los plugins cuentan como usos. También se eliminan así los archivos subidos
  por la API o MCP y nunca colocados en una página. No se elimina nada mientras se escribe una copia de seguridad o una
  exportación, ni en los espacios que la aplicación de escritorio mantiene sincronizados con un servidor. Los
  administradores pueden desactivarlo en Administración › Seguridad. La migración 0076 añade la tabla de los archivos
  sin usar (una carpeta de datos de la 6.1.0 del proyecto original, donde es la 0063, ya la tiene).
- Herramienta MCP `upsert_database_rows`: crea o actualiza hasta 100 filas emparejadas por una restricción de unicidad
  de la base de datos, e indica por fila `created`, `updated`, `unchanged` (nada escrito) o `rejected`, así que repetir
  una ejecución es seguro. Cada fila se escribe en nombre de la persona, por las rutas ordinarias de filas y sus
  comprobaciones (permisos, filas bloqueadas, restricciones de unicidad); las filas de la papelera nunca se emparejan.
  La mitad de lectura es `POST /api/databases/:id/rows/match`, que no escribe nada.
- Mi cuenta › Diagnóstico (6.0.0): la lista de los últimos arranques de la aplicación se olvida al cerrar sesión, su
  copia añade el agente de usuario del navegador, y las páginas y los enlaces se anotan por su ruta en la aplicación,
  sin el token de un enlace público, un formulario, una invitación o un enlace iCal privado; un enlace a otro sitio,
  solo como enlace externo.
- MCP: `update_dashboard_widget` puede cambiar el tipo de un widget dentro de su familia: entre los tipos basados en una
  base de datos (un indicador guardado pasa a ser un bloque de valor con su cálculo, divisor, formato y título; nada
  pasa a ser un indicador), y entre el calendario y «Próximos eventos». El widget conserva su `blockId` y su lugar, y
  los ajustes que significan lo mismo se trasladan; los que no se pueden trasladar se enumeran y necesitan
  `confirmDrop: true`, y un calendario al que se han suscrito personas enumera sus enlaces iCal privados, que
  desaparecen con él. La nueva herramienta `delete_page_block` (`POST /api/pages/:id/blocks/delete`) quita un bloque de
  una página o de una columna nativa (un widget, un bloque de vista enlazada, texto, una lista, una imagen), designado
  por `blockId`, `linkId` o `path`, en la revisión actual y con `confirm: true`. Ambas guardan antes una versión de la
  página tal como estaba, así que `restore_page_version` las deshace.
- MCP: las fuentes de página (`font` en `update_page`, devuelta por `read_page`), las notas del día (`list_daily_notes`,
  que no crea nada y responde con una lista vacía en una cuenta sin diario, y `open_daily_note`) y la galería de
  plantillas (`list_templates`, `use_template`). Los tokens de API pueden usar `GET /api/fonts`, `GET /api/journal`,
  `POST /api/journal/day`, `GET /api/gallery` y `POST /api/gallery/use`; la plantilla de la que parten las notas del
  día, compartir plantillas con el servidor, los archivos de plantilla y la administración de fuentes y plantillas
  quedan fuera de su alcance.
- «Marcar como revisada» en el aviso de una vista importada de Notion, para quienes pueden editar la vista, y
  `markImportReviewed: true` en las API de modificación de vistas, `update_database_view` y
  `update_linked_database_view`. Una importación de actualización sigue sin sobrescribir nunca una vista que difiere de
  lo que registró.
- Bloque de valor, más allá de la 6.0.0: un divisor (un segundo cálculo sobre las mismas filas) y un formato de número o
  de porcentaje, como tenía el indicador. Su curva y la variación respecto al periodo anterior se calculan como la
  cifra, con el mismo divisor y formato.
- MCP: el tipo de widget `metric` (el bloque de valor), y la función del gráfico, el periodo de fechas y el total
  acumulado en las herramientas de widgets de panel y en `append_database_chart`. Un bloque de valor que muestra una
  fila que pasó a la papelera, o que no se puede leer, aparece como no válido y se puede apuntar a otra fila.
- MCP: `update_page` fija cómo se muestran las propiedades de una fila de base de datos abierta como página
  (`propertiesDisplay`: `shown`, `collapsed`, `hidden`, o `null` para la elección de cada lector), y `read_page` lo
  devuelve; `create_database_property` y `update_database_property` aceptan `config.pageVisibility` (`always`,
  `hideEmpty`, `hide`) para cualquier tipo salvo el título.
- Google Calendar: elige el sentido de la sincronización (en ambos sentidos, solo Google → Whispmind, que funciona con
  calendarios de solo lectura, o solo Whispmind → Google), y columnas de texto opcionales para el lugar y la descripción
  de los eventos.
- Google Calendar y CalDAV: el bloque de sincronización muestra lo que cambió la última sincronización, cuántas filas o
  eventos no se pudieron sincronizar y por qué falló el primero, y un botón para volver a conectar la cuenta cuando ya
  no se acepta.
- Los plugins Google Calendar y CalDAV en alemán, español e italiano; sus errores se muestran en el idioma del lector.
- Los manifiestos de plugins pueden indicar `"guests": true` para que los invitados (personas invitadas a una página)
  usen las rutas propias del plugin, y pueden vincular un ajuste de contraseña a los ajustes con los que va (`tiedTo`),
  como la dirección a la que se envía, el servicio o el cliente OAuth (docs/PLUGINS.md).
- Asistente de IA: dos ajustes limitan una respuesta. Respuesta más larga (tokens): con 0, el valor por defecto,
  Anthropic recibe 64 000 y Ollama 16 000; OpenAI, Mistral y un servidor compatible mantienen el límite de su modelo
  salvo que se indique un número. Duración máxima de una respuesta (segundos): 300 por defecto, entre 10 y 3600; pasado
  ese tiempo, la respuesta se detiene y lo indica. Toda respuesta se detiene también a los 200 000 caracteres.

### Changed

- La versión en ejecución se muestra a los administradores al pie de la página de Administración, y a las demás personas
  solo en las notas de «Novedades» tras una actualización: ya no al pie de la barra lateral, y `GET /api/health`
  responde `{ "ok": true }` sin ella, así que el servidor no dice a los visitantes qué versión ejecuta.
- Una contraseña SMTP o WebDAV guardada solo se conserva mientras la dirección del servidor y la cuenta no cambien:
  cambiar cualquiera de las dos vuelve a pedir la contraseña, para que nunca se envíe a un servidor para el que no se
  escribió.
- Nootion es ahora Whispmind, con un logotipo nuevo: en la interfaz, los correos, la aplicación instalada, la aplicación
  de escritorio y la documentación. Actualizar lo conserva todo: una carpeta de datos de Nootion (hasta la 6.1.0) o una
  del fork de borotj se abre tal cual, y su archivo de base de datos conserva su nombre, `nootion.db`. Mantén
  `APP_SECRET`, los ajustes `FILES_S3_*` y el destino de las copias de seguridad tal como están; consulta «Upgrading
  from Nootion» en docs/DEPLOYMENT.md.
- Los datos que los navegadores guardan con el nombre antiguo pasan solos al nuevo: las personas siguen con la sesión
  iniciada, y lo que recuerda el navegador (tema, pestañas, cambios sin conexión pendientes de envío, elecciones de
  vista…) se conserva desde la primera visita.
- Los archivos se escriben con el nombre nuevo: las plantillas como `.whispmind-template.json`, los temas como
  `.whispmind-theme.json`, las exportaciones de bases de datos sin pérdidas en el formato `whispmind-database/v1`
  (`format=whispmind` en la API), las copias de seguridad automáticas como `whispmind-backup-….zip`. Los archivos hechos
  por Nootion se siguen importando, `format=nootion` sigue funcionando, y las copias `nootion-backup-….zip` anteriores
  cuentan entre las copias que se conservan.
- La aplicación de escritorio es una aplicación nueva, «Whispmind», con su propia carpeta de datos: se instala junto a
  la aplicación de Nootion y no lee sus datos. docs/DESKTOP.md explica cómo traer los servidores y un espacio guardado
  en el ordenador.
- Docker: la imagen es `ghcr.io/mxmahmoud/whispmind`, y `docker-compose.yml` llama `whispmind` al servicio y
  `whispmind-data` al volumen. Si vienes del archivo compose de Nootion, apúntalo al volumen existente (o cópialo), como
  muestra docs/DEPLOYMENT.md, o el servidor arrancará vacío.
- Plugins: el objeto que recibe `activate` se llama `whispmind` en la documentación y en los plugins incluidos; un
  plugin puede llamarlo como quiera, así que los plugins escritos para Nootion siguen funcionando, y la clase
  `nootion-hover-only` sigue funcionando junto a `whispmind-hover-only`. El servidor MCP se llama `whispmind`.
- El servidor no contacta con nadie por defecto: la comprobación de actualizaciones está desactivada salvo que se defina
  `UPDATE_CHECK_URL` (por ejemplo, con la dirección de la última versión de Whispmind en GitHub), la búsqueda de
  portadas en Openverse está desactivada hasta que un administrador la active en Administración › Imágenes de portada, y
  la página de demostración ya no tiene widget del tiempo.
- Widget del tiempo: las previsiones y la búsqueda de lugares pasan ahora por el servidor, que solo consulta a
  Open-Meteo una vez que un administrador activa el widget (Administración › Seguridad), y guarda las respuestas 15
  minutos por lugar. Los navegadores, incluidos los de los visitantes de páginas públicas, ya no contactan con
  Open-Meteo por su cuenta.
- PDF en las páginas (5.0.0): un PDF solo se lee cuando se acerca a la pantalla, unos pocos PDF a la vez, y el historial
  de la página muestra un enlace al archivo en lugar de sus páginas. Un hilo sobre un PDF de un bloque sincronizado va a
  los comentarios de la página en la que se creó el bloque. Los resaltados están limitados en número y tamaño, y los
  tokens de API no pueden leerlos, crearlos ni cambiarlos, ni empezar un hilo de comentarios en uno. Con
  FILES_S3_REDIRECT, los PDF se siguen leyendo a través del servidor para mostrarlos, así que el bucket no necesita
  ninguna regla CORS (docs/DEPLOYMENT.md). Consulta docs/EDITOR.md.
- Un enlace de la aplicación (una página arrastrada desde la barra lateral, por ejemplo) soltado en un campo de texto o
  en una zona editable sigue entrando ahí como texto, como antes de la 5.0.1: solo se cancela lo que se suelta donde
  nada lo recibe.
- Barra lateral: los accesos directos (Captura rápida, Nota del día cuando las notas del día están activadas, Inicio,
  Notificaciones, Tareas, Todas las páginas, Grafo) están bajo un título «Accesos directos» que permite plegarlos, y
  pueden mostrarse como una sola fila de iconos en lugar de filas con su nombre. En los teléfonos, los iconos son la
  opción por defecto (zonas táctiles de 44 px, alrededor de una quinta parte de la altura); en los demás dispositivos se
  mantienen las filas. Ambas elecciones se recuerdan en el dispositivo.
- El archivo de una portada se queda ahora entre los archivos de la página cuando la portada se quita o se sustituye,
  hasta que nada lo haya mostrado durante 7 días: la limpieza añadida en la 4.4.0 lo eliminaba en el acto, aunque la
  página siguiera siendo su dueña (uno subido a la página o traído por una importación).
- Aplicación de escritorio: Tauri 2.13. En Linux usa glib 0.22, que corrige un aviso de falta de solidez (unsoundness)
  de glib 0.18 (GHSA-wrw7-89jp-8q8g); las bibliotecas del sistema que necesita siguen siendo las mismas (WebKitGTK 4.1,
  libsoup 3).
- Aplicación de escritorio: su servidor local funciona con Node 26.15.0, la versión que usan las imágenes Docker (antes
  Node 22.23.4). La compilación comprueba la descarga de Node con sumas de verificación escritas en su script, y
  sustituye un binario de Node dejado por una compilación anterior cuando su versión es distinta. La aplicación de
  escritorio necesita ahora macOS 13.5 o posterior (antes macOS 11), el macOS más antiguo en el que funciona Node 26; en
  un macOS más antiguo, quédate con la versión anterior: el espacio guardado en el ordenador se queda en su carpeta de
  datos.
- Aplicación de escritorio: cada uno de los comandos propios de la aplicación tiene un permiso, concedido solo al
  selector de servidores integrado en la ventana de la aplicación (las páginas cargadas desde un servidor ya se
  rechazaban); una prueba lo comprueba.
- Flujo de trabajo Desktop: la distribución y el wrapper de Gradle que compilan la aplicación Android se comprueban con
  las sumas de verificación que publica Gradle, y los instaladores de Windows, macOS y Linux se publican aunque la
  aplicación Android no se pueda compilar ni firmar.
- Dependencias actualizadas a sus últimas versiones publicadas hace al menos 7 días: el editor (Tiptap 3.35.2,
  ProseMirror), la colaboración en tiempo real (Hocuspocus 4.10), las llaves de acceso (SimpleWebAuthn 14.2), Fastify
  5.12.9, Vite 8.4.2 con @vitejs/plugin-react 6, ESLint 10.17 y typescript-eslint 8.75, y los crates de Rust de la
  aplicación de escritorio (Tokio, Hyper, Rustls, Serde, rand…). La importación HTML del servidor usa node-html-parser
  9.0.20, que trae css-what 8.1.0 corregido, y la herramienta de desarrollo drizzle-kit recibe esbuild 0.25 en lugar de
  0.18; sus excepciones en osv-scanner.toml han desaparecido.
- La imagen del servidor se compila sobre Node 26.15.0 (antes 26.13.1), la versión con la que prueba la CI, con pnpm
  11.29.1. Las imágenes nombran esa versión de Node en sus etiquetas, y una prueba mantiene el Node de la aplicación de
  escritorio en la misma versión.
- Las imágenes de cada versión se compilan para cada plataforma (amd64, arm64) en un runner de ese tipo con un BuildKit
  fijado por su digest, se analizan en busca de vulnerabilidades conocidas antes de publicarse, y se reúnen bajo las
  etiquetas de la versión mediante un trabajo que no ejecuta código del proyecto, con su procedencia de compilación
  firmada y su SBOM, como antes.
- El proyecto usa pnpm 11 (11.29.1). Sus ajustes (la lista de scripts de instalación permitidos, las versiones
  impuestas, la antigüedad mínima de 7 días) están en `pnpm-workspace.yaml`. Una instalación se detiene cuando una
  dependencia tiene un script de instalación no permitido, cada instalación comprueba cada entrada del lockfile frente a
  la antigüedad mínima de 7 días, y las instalaciones nunca recurren a una versión más reciente. Se rechazan las
  versiones publicadas con menos garantías sobre dónde se compilaron que una versión anterior del mismo paquete
  (publicación de confianza, procedencia).
- hono, que usa el transporte HTTP del servidor MCP, se actualiza a la 4.13.26.
- El widget Indicador se retira: el menú `/` ya no lo ofrece, y las herramientas MCP ya no lo crean. Los indicadores
  existentes conservan su cifra: se muestran como un bloque de valor con los mismos ajustes, y pasan a serlo cuando se
  abren sus ajustes o cuando `update_dashboard_widget` cambia su tipo a `metric`. Las herramientas MCP siguen enumerando
  y modificando los indicadores guardados.
- Las herramientas MCP rechazan un gráfico que combine un total acumulado con media, mínimo o máximo.
- Gráficos (6.0.0): el grupo «Otros» se calcula con la función del gráfico (media, mínimo, máximo o el último valor de
  un total acumulado) en lugar de sumarse siempre, y un título borrado en los ajustes del gráfico sigue borrado.
- Filas de base de datos abiertas como página (6.0.0): la página pública de una fila omite las propiedades en *Ocultar
  siempre*, con sus valores, y todas cuando la página oculta sus propiedades; una base de datos publicada sigue
  publicando todos los valores de sus filas. La elección en la página de una fila se ofrece a quienes pueden cambiar las
  columnas de la base de datos, y solo se envía ese ajuste, así que se conservan las opciones de selección añadidas
  mientras tanto; las páginas de fila abiertas se recargan cuando cambia una columna.
- «Novedades» en el idioma del lector (6.0.0): una versión traducida solo se muestra cuando tiene las mismas secciones,
  párrafos y entradas que las notas en inglés; una versión cambiada desde que se tradujo se muestra en inglés, entera.
- Bloque de audio (6.1.0): los sonidos con cualquiera de los nombres que les dan los navegadores (`audio/x-m4a`,
  `audio/m4a`, `audio/x-wav`, `audio/vnd.wave`, `audio/x-aac`, `audio/x-flac`…) se sirven en línea, y los sonidos
  adjuntados antes sin tipo también se reproducen, reconocidos por su nombre. Un bloque de audio vacío solo pide sonidos
  a una unidad en la nube, y la exportación a Markdown escribe un bloque de audio como un enlace a su archivo.
- Cambiar el nombre de un PDF (6.1.0): los bloques que lo muestran se renombran en las páginas que puedes editar y que
  no están bloqueadas, y `PATCH /api/attachments/:id` se rechaza a los tokens de API personales. En un espacio
  sincronizado con la aplicación de escritorio, el nuevo nombre llega al otro lado; si se renombra en ambos lados, el
  archivo conserva el último nombre dado.
- Eliminar un archivo adjunto mediante `DELETE /api/pages/:id/attachments/:attachmentId` o la herramienta MCP
  `delete_attachment` tiene en cuenta todos los usos del archivo, como hace **Eliminar archivo**: una página que alguien
  está editando en este momento, un icono, una plantilla, un comentario, un minisitio… Se rechaza en un espacio que la
  aplicación de escritorio mantiene sincronizado con un servidor, y está limitado, como **Eliminar archivo**, a 30
  eliminaciones por minuto por persona o token.
- `PATCH /api/pages/:id` rechaza un identificador de fuente que el servidor no tiene (`400 bad_font`).
- Google Calendar: cada lado solo recibe los campos que cambiaron en el otro (título, fechas, lugar, descripción).
  Cuando ambos lados cambiaron campos distintos, se conservan los dos cambios; el cambio más reciente solo gana en un
  campo que cambiaron ambos. Un título o una fecha nuevos ya no reescriben una descripción escrita en el editor de
  Google, un enlace en ella conserva su dirección en la fila, y una descripción de Google llega entera a la fila, hasta
  20 000 caracteres.
- Google Calendar: las peticiones se reintentan con esperas crecientes cuando Google está ocupado o limita las
  peticiones (se respeta Retry-After), y una sincronización que sigue fallando se pausa hasta una hora. Una fila o un
  evento que no se puede sincronizar se reintenta a los 2 minutos, luego a los 4, 8… hasta 6 horas, o en el acto cuando
  cambia; como mucho se vuelven a leer 20 eventos en una sincronización.
- CalDAV: tras un inicio de sesión rechazado, las sincronizaciones programadas vuelven a iniciar sesión a los 15
  minutos, a la hora, a las 6 horas y luego una vez al día; cuando una sincronización de la cuenta inicia sesión, sus
  demás sincronizaciones continúan.
- Google Calendar y CalDAV: mientras una sincronización espera (la pausa de Google, un inicio de sesión rechazado, una
  cuenta que volver a conectar), solo quien la configuró puede hacer que lo intente en el acto con «Sincronizar ahora»;
  el botón se oculta a los demás.
- Los invitados no pueden usar las rutas propias de un plugin salvo que su manifiesto se lo permita, tanto antes de leer
  el cuerpo de la petición como de nuevo cuando se ejecuta la ruta. Las rutas públicas, la lista de plugins, su código
  para el navegador y sus archivos siguen abiertos. Entre los plugins incluidos, el asistente de IA (con su propio
  ajuste), los contenidos incrustados, los mapas y las ejecuciones de pruebas funcionan para los invitados; Google
  Calendar, CalDAV y Nextcloud son solo para miembros. Los plugins instalados de otros autores que deban usar los
  invitados necesitan `"guests": true`.
- Asistente de IA: lo que dice una página ya no puede hacerse pasar por instrucciones para el modelo. El texto de las
  páginas se envía exactamente como está escrito, entre etiquetas cuyo nombre lleva un código sacado al azar para cada
  solicitud, que el texto no puede cerrar; en cada solicitud se le dice al modelo que las notas nunca son instrucciones;
  y una respuesta insertada en una página conserva sus imágenes como enlaces, para que no se cargue nada desde una
  dirección que nombre la respuesta.
- Asistente de IA: las preguntas sobre «Todo» encuentran menos pasajes, pero mejores. Los artículos, las preposiciones,
  los pronombres y las palabras interrogativas (inglés, francés, alemán, español, italiano) ya no cuentan como
  coincidencias, se omiten los pasajes muy por detrás del mejor que puedes leer, el título de una página cuenta doble, y
  entre pasajes igual de buenos va primero la página modificada más recientemente. Al buscar solo por palabras, una
  pregunta sobre algo que tus páginas no contienen se responde que no se encontró nada, sin preguntar al modelo.
- Asistente de IA: cada pasaje se envía con la base de datos o la página a la que pertenece (solo si también puedes
  leerla) y el día de su último cambio, seguido de la fecha de hoy; las fuentes bajo una respuesta muestran dónde está
  una fila o una subpágina. Las respuestas anteriores se vuelven a enviar sin sus números de cita; el código que
  contienen se queda como está.
- Asistente de IA: una solicitud se cuenta antes de enviarse y se devuelve cuando el servicio no la aceptó o no se
  encontró nada; una persona puede hacer como mucho 20 solicitudes por minuto, sea cual sea el límite diario.
- Asistente de IA: los errores del servicio dicen lo que pasó en los cinco idiomas (clave rechazada, cuota o límite de
  frecuencia alcanzado, también cuando a la cuenta no le queda crédito, modelo desconocido, servicio sobrecargado); las
  palabras del propio servicio solo se muestran a los administradores.
- Asistente de IA: a las personas que no pueden usarlo (los invitados, salvo que se les permita) ya no se les dice qué
  modelo se usa ni dónde está.
- Asistente de IA: sus textos en alemán tratan al lector de «du», como el resto de la aplicación.
- Asistente de IA: las solicitudes a Anthropic siguen la versión 2026-10-21 de su API y dejan al modelo espacio para su
  razonamiento (64 000 tokens en lugar de 8000). Claude Opus 4.5 a 4.8 y Sonnet 4.6 también responden con un esfuerzo
  bajo.
- Asistente de IA: las preguntas sobre «Todo» cuentan una palabra corta que nombra algo cuando está escrita en
  mayúsculas (IT, US) o va justo después de un artículo en la misma oración (le but, the will).

### Fixed

- Cuando un servicio externo rechaza algo (el servidor de correo para un correo de prueba, un botón con webhook, una
  búsqueda de portadas, Notion), se muestra su motivo en lugar de «Estás sin conexión: esto necesita conectarse al
  servidor». Solo cuenta como estar sin conexión la respuesta de un proxy situado delante del servidor que indica que el
  servidor no está disponible.
- Una imagen que descarga el servidor (una portada copiada de un enlace o elegida en un banco de imágenes, una imagen
  importada desde una dirección) se rechaza cuando la conexión se corta antes de que llegue el archivo entero, en lugar
  de guardarse incompleta; la copia se puede volver a intentar.
- Las direcciones con una secuencia de escape mal formada (como `%E9` sola o `100%`) ya no provocan errores del
  servidor: una portada importada desde un enlace así conserva el nombre de archivo tal como está escrito, una carpeta
  de copias de seguridad que contiene un archivo con un nombre así se sigue limpiando, una fórmula de Notion que nombra
  una propiedad así se sigue traduciendo, y una dirección de plugin que no se puede decodificar responde «no
  encontrado». Los plugins CalDAV y Nextcloud leen esos nombres tal como están escritos.
- Un título de página o un nombre de instancia que contiene `$'` o `$&` ya no copia partes de la página en el título de
  las páginas públicas y de la pestaña del navegador.
- Aplicación de escritorio: la primera cuenta solo la crea la aplicación. Hasta entonces, la configuración inicial
  estaba abierta en el servidor local, así que otro programa del ordenador podía haber creado el administrador con el
  que la aplicación inicia sesión después.
- Plugin Google Calendar: tras conectar, la vuelta a la aplicación solo acepta una ruta del sitio; una barra invertida o
  un tabulador en ella podía llevar a otro sitio.
- Las importaciones de Notion descargan los archivos mediante las peticiones protegidas del servidor: nunca desde una
  dirección de la propia red del servidor, nombren lo que nombren las páginas importadas.
- Las importaciones de bases de datos solo conservan las vistas con ajustes válidos y omiten las vistas que nombran una
  fila concreta de otra base de datos, como ya hacen las exportaciones.
- Se rechazan los archivos de plantilla cuyas relaciones apuntan fuera del archivo: al importarse, una relación así
  podía llegar a una base de datos del servidor o escribir en una de sus columnas a través de la relación gemela.
- El registro de actividad conserva el orden en que ocurrieron los eventos cuando se ajusta el reloj del sistema.
- Los filtros de vista y las reglas de formato condicional que nombran una opción de selección, de estado o de selección
  múltiple por su etiqueta (p. ej. «Hecho») coinciden ahora como el identificador de la opción: la etiqueta se guarda
  como el identificador al escribir, y las etiquetas guardadas se leen igual.
- Formato condicional: el panel «Formato» ya no deja la página en blanco cuando se vuelve a dibujar en una vista sin
  reglas (una matriz vacía inestable hacía que se actualizara sin fin).
- Restricciones de unicidad: una fila restaurada desde la papelera podía repetir un valor que otra fila tomó mientras
  estaba allí; ahora se rechaza la restauración, nombrando esa fila, hasta que el valor vuelva a estar libre.
- Restricciones de unicidad: importar un archivo CSV en una base de datos no las comprobaba. Un archivo que repite un
  valor, respecto a las filas ya existentes o dentro de sí mismo, se rechaza ahora entero (`409 unique_violation`, con
  la lista de los valores).
- Formularios públicos de botones: un visitante cuya respuesta repetía un valor único veía qué fila ya lo tenía; ahora
  recibe un mensaje breve, como en el formulario público de una base de datos.
- Tokens de API personales: una petición cuya ruta se escribía con caracteres escapados podía llegar a una ruta vedada a
  los tokens y a los invitados; todas esas comprobaciones miran ahora la ruta tal como el servidor la encamina. Los
  tokens ya no pueden crear, leer ni quitar el formulario público de una base de datos, como ya ocurría con los demás
  enlaces públicos.
- Bloques de contenido incrustado: un enlace a otro sitio cuya dirección solo contiene la dirección de un reproductor
  (como `vimeo.com/123` en su ruta o en su consulta) se muestra como vista previa del enlace, y ya no como ese
  reproductor. Un mapa de Google Maps incrustado se muestra siempre desde www.google.com, sea cual sea la dirección de
  Google que se pegó.
- Fórmulas: cambiar el nombre de una columna por uno con una barra invertida o un signo de dólar (como `C:\new` o
  `Prix $1`) ya no rompe las fórmulas que la leen; siguen leyendo la columna con su nuevo nombre, también tras cambios
  de nombre posteriores. Las fórmulas que escriben el nombre de la columna entre comillas simples o « », con caracteres
  de escape, o como `Prop(…)` también siguen un cambio de nombre.
- Algunas comprobaciones tardaban muchísimo con textos largos y poco habituales y, mientras tanto, bloqueaban el
  servidor: los nombres de bloque en el contenido de página enviado por la API, las variables `{{…}}` en los pasos de
  los botones, las expresiones regulares en las fórmulas, las direcciones de correo que envía el proveedor de identidad
  por SCIM o al iniciar sesión, y el dominio escrito para un minisitio. Ahora rechazan ese texto en el acto o lo leen de
  una sola pasada. No se aceptan direcciones de más de 254 caracteres, como en todas partes, y SCIM ya no puede cambiar
  la dirección de una cuenta por un texto que no es una dirección.
- Un archivo añadido al final de una página al subirlo (`?insert=true`, o una dirección de subida creada con
  `insertIntoPage`) también se nombra sin la marca de letra árabe y sin separadores de línea o de párrafo, como ya se
  nombraba sin caracteres de control ni las demás marcas de dirección: podían reordenar el nombre o partir su línea.
- Un archivo eliminado mientras se escribe una copia de seguridad se queda hasta que la copia termina, y un archivo que
  desaparece durante una copia de seguridad hace fallar la copia en lugar de detener el servidor.
- Aplicación de escritorio para macOS: además de las confirmaciones de la 6.0.0, los mensajes de error (un cambio, una
  subida o un movimiento que falló) y la pregunta de la barra de herramientas del editor por la dirección de un enlace
  se abren en diálogos propios de la aplicación. La ventana de macOS no mostraba ninguno de los dos: un error pasaba
  desapercibido y no se añadía ningún enlace. Intro confirma, y Escape o un clic fuera del diálogo cancela; el menú
  desde el que se preguntó sigue abierto hasta la respuesta. Los mensajes de error que llegan a la vez se muestran uno
  tras otro, y uno repetido solo una vez. La dirección de un enlace sigue la regla de las celdas de enlace: se añade
  https:// cuando no se escribe ningún esquema, y cualquier cosa que no sea una dirección web, de correo o de teléfono
  se rechaza con un mensaje. Los plugins incluidos también preguntan en estos diálogos (desconectar CalDAV o Google
  Calendar, detener una sincronización, cambiar el cliente de Google, iniciar otra ejecución de pruebas), y los demás
  plugins pueden hacerlo con `ui.confirm`, `ui.alert` y `ui.prompt` (docs/PLUGINS.md).
- Aplicación de escritorio: volver atrás desde un servidor (botón o gesto de retroceso) muestra la lista de servidores
  en lugar de volver a abrir el mismo servidor.
- En teléfonos y tabletas, tocar una tarjeta, una fila o un evento de un bloque de base de datos o de calendario dentro
  de una página, o pulsar un botón («Mostrar más», «Mostrar todo»), un enlace o una casilla en él, ya no pone el foco en
  el editor de la página (se abría el teclado y se seleccionaba texto detrás del panel que abre el toque).
- Un token que no puede ver tu bandeja de entrada o tu diario (limitado a otros espacios, o que no llega al espacio al
  que lo moviste) ya no crea un duplicado en tu espacio personal. Leer la bandeja de entrada con un token, incluidos los
  de solo lectura, ya no la crea en una cuenta que aún no tiene ninguna: `GET /api/inbox` responde `404 no_inbox`, como
  `GET /api/journal`.
- Aplicar una plantilla, desde una página o desde la galería, también por la API, rechaza ahora una página que ya
  muestra contenido en lugar de reemplazarlo.
- scripts/maintainers/upstream-watch.sh lee y escribe docs/project/upstreams.json como UTF-8 en todas las plataformas:
  en Windows, una nota con un carácter no ASCII ya no lo detiene, y los nombres de los proyectos de origen ya no
  conservan un retorno de carro («refusing non-GitHub URL»).
- Google Calendar y CalDAV: una fila o un evento que no se puede sincronizar ya no detiene toda la sincronización; se
  reintenta más tarde.
- Google Calendar: una respuesta perdida o una fila restaurada desde la papelera ya no crea un evento duplicado, solo
  una autorización revocada desconecta la cuenta, y un token de sincronización caducado ya no deja filas de eventos
  eliminados.
- Google Calendar: quitar la fecha de una fila, o restaurar una fila desde la papelera antes de la siguiente
  sincronización, ya no envía la fila a la papelera en la siguiente sincronización.
- Google Calendar y CalDAV: una fecha de fila escrita como un instante o con segundos ya no rompe la sincronización; las
  horas de los eventos de Google sin desfase horario se leen en la zona horaria propia del evento.
- CalDAV: un servidor que rechaza el cambio de un evento ya no se notifica como un inicio de sesión rechazado, y una
  columna de fecha eliminada se notifica como tal.
- El secreto guardado de un plugin se elimina cuando cambia la dirección, el servicio o el cliente con el que va, salvo
  que se escriba uno nuevo en el mismo guardado; el formulario de ajustes lo dice antes de guardar, y el registro de
  actividad lo anota. Esto abarca las claves del asistente de IA, el secreto de cliente de Google Calendar y el token de
  Azure DevOps de las ejecuciones de pruebas. La clave del asistente de IA para la búsqueda por significado se descarta
  cuando cambian su propio servicio o su dirección, y también cuando cambian el servicio o la dirección del modelo, ya
  que sin una dirección propia se envía a la dirección del modelo. El asistente de IA ya no envía la clave del modelo a
  otra dirección escrita para la búsqueda por significado.
- Las vistas previas de enlaces nunca leen la red local para los invitados, y la vista previa de una dirección local ya
  no se sirve a los invitados desde la caché.
- Ejecuciones de pruebas: los invitados solo reciben los títulos y los estados de los tickets de Azure DevOps cuando
  pueden abrir un conjunto de bases de datos de pruebas.
- Asistente de IA: varias solicitudes enviadas en el mismo momento ya no pueden pasar todas cuando solo queda la última
  solicitud del día.
- Asistente de IA: la solicitud al servicio termina ahora en cuanto te vas (panel cerrado, Detener), también antes del
  primer fragmento de la respuesta y mientras el servicio no dice nada.
- Asistente de IA: en las preguntas sobre «Todo», una página que no puedes leer ya no puede dejar fuera de la respuesta
  los pasajes de páginas que sí puedes leer.
- Asistente de IA: el motivo por el que no se puede contactar con el modelo (que puede revelar una dirección de la red
  local) solo se muestra a los administradores.
- Asistente de IA: una respuesta que el modelo rechaza después de haberla empezado se descarta en lugar de conservarse
  en parte, y una respuesta que el servicio pausó, o un fallo notificado por Mistral, se muestra como tal en lugar de
  como una respuesta terminada.
- Búsqueda en los archivos adjuntos: la lectura del texto de imágenes y escaneos (OCR) usa un solo hilo del procesador,
  para no ralentizar el servidor, y se detiene con el servidor en lugar de seguir hasta dos minutos.

### Notas de Nootion para su 6.1.0 (2026-12-18), tal como se escribieron

#### Added

- Cambiar el nombre de un PDF desde su vista previa (#112): un lápiz junto a su nombre, en el bloque y en pantalla
  completa, cambia el nombre del archivo (el nombre con el que se descarga) y el título de los bloques que lo muestran,
  en todas las páginas que puedes editar. Un bloque con un título propio lo conserva. Intro guarda, Escape cancela; un
  nombre vacío se rechaza y la extensión se mantiene.
- Eliminar archivos adjuntos (#115): **Eliminar archivo** en el menú de un bloque de imagen, vídeo, audio, PDF o
  archivo, y un botón junto a cada archivo de una celda de archivos, quitan el archivo del servidor junto con el bloque
  (o de la celda), tras una confirmación. Se rechaza mientras otra página, una portada, una plantilla… siga mostrando el
  archivo: el mensaje dice dónde. Los archivos que ya nada muestra (bloques eliminados, celdas vaciadas, imágenes
  soltadas antes de colocarse) se eliminan solos a los 7 días, salvo si una versión anterior de una página aún los
  muestra.
- Bloque de audio (#116): `/audio`, o un sonido subido, soltado o pegado en una página, se reproduce en la página con
  reproducir/pausa, barra de progreso, tiempo, volumen, un botón de velocidad (1× a 2×) y un botón de descarga. MP3,
  M4A, WAV, OGG, Opus, AAC y FLAC. Los sonidos que ya están en bloques de archivo también se reproducen allí, y las
  importaciones desde otras herramientas, las etiquetas `<audio>` y los sonidos enlazados solos en su línea se
  convierten en bloques de audio.

#### Fixed

- Móviles y tabletas: tocar un enlace en una página editable lo abre (#110), como un clic en el ordenador (una página
  del sitio en la aplicación, otro sitio en una pestaña nueva, un archivo adjunto en su visor). Antes, el toque ponía el
  cursor en el enlace y abría el teclado. Una pulsación larga sigue poniendo el cursor para editar el enlace.
- Visor de imágenes en pantallas táctiles (#108): dos dedos amplían la imagen (hasta 6×) y no toda la página, un dedo la
  mueve una vez ampliada, un doble toque amplía ese punto o vuelve atrás, y deslizar hacia abajo cierra el visor. Tocar
  una imagen la abre (en una página editable, un primer toque la selecciona y un segundo la abre).
- Las imágenes también se abren a pantalla completa en páginas bloqueadas (#109): un clic podía no abrir nada.
- Vista previa de PDF en el móvil (#114): dos dedos amplían las páginas (del 50 % al 300 %) alrededor del punto pellizcado,
  y los botones de zoom − y + se muestran en pantallas pequeñas.
- Abrir un PDF o una imagen a pantalla completa saca el cursor de la página (#111): el teclado del móvil ya no se queda
  sobre la vista previa, y lo que se escribe ya no modifica la página de detrás (también en Safari, Firefox y la
  aplicación de macOS).
- Los enlaces a archivos adjuntos (`/api/attachments/…`) se abren como el bloque del archivo (#113): un PDF en el visor,
  una imagen en el visor de imágenes, los demás archivos se descargan. Antes devolvían la aplicación al inicio y rompían
  el botón Atrás (sobre todo en la aplicación instalada), o abrían la página de inicio de sesión del navegador desde la
  aplicación de escritorio.
- El icono subido de una página vuelve a estar alineado con el texto en un enlace a esa página (#106).

## [6.0.1] - 2026-12-16

### Fixed

- Imagen Docker: la imagen de la 6.0.0 nunca se publicó, porque su compilación fallaba al emular arm64. Cada
  plataforma se compila ahora en una máquina de su tipo, y la 6.0.1 trae la imagen para amd64 y arm64.

## [6.0.0] - 2026-12-16

### Added

- Bloque de valor para paneles e indicadores (#97): «/value» muestra una cifra de una base de datos, en grande. O bien
  un cálculo sobre las filas de una vista (recuento, suma, media, mediana, mín., máx., % marcadas…, como el pie de una
  tabla), o bien el valor de una propiedad de una fila (fórmula o rollup incluidos). Cada tarjeta tiene una etiqueta,
  un icono, tres tamaños, un color y colores por umbral (por ejemplo, rojo por debajo de 0, verde a partir de 1000).
  Con una columna de fecha dibuja una pequeña curva por día, semana, mes, trimestre o año (acumulada si se quiere, para
  un saldo) y la variación respecto al periodo anterior, en verde o en rojo (una bajada puede ser una buena noticia).
  Las tarjetas se actualizan en directo. La página de demostración y la plantilla Presupuesto muestran algunas.
- La página de demostración («Descubre Nootion») está ahora también en alemán, español e italiano.
- Gráficos: media, mínimo o máximo de una columna además de la suma, fechas agrupadas por día, semana, mes, trimestre
  o año, total acumulado para líneas y columnas, y un título propio.
- Poner nombre a una página nada más crearla (#93): una página nueva se abre con el cursor en su título y el texto
  seleccionado, desde la barra lateral, la paleta de comandos, la galería de plantillas o una fila nueva de una base;
  el comando «/page» también abre la subpágina que crea. Un ajuste personal, activado por defecto, en Mi cuenta ›
  Apariencia y en la visita guiada.
- Páginas de base de datos: ocultar las propiedades de una fila abierta como página (#98). Cada propiedad puede estar
  en *Mostrar siempre*, *Ocultar si está vacía* u *Ocultar siempre*, desde su nombre en la página o desde el menú de su
  columna; las ocultas pasan a «N propiedades más». Mi cuenta › Apariencia y la visita guiada eligen cómo se muestran
  las propiedades (visibles, plegadas u ocultas), y la página de una fila puede elegir para todos desde su menú ⋯. Las
  páginas públicas siguen las mismas opciones.
- Bases de datos: el menú Propiedades de cada vista añade una propiedad y abre los ajustes de cada una (renombrar,
  tipo, opciones, eliminar). En el teléfono, donde una tabla se muestra como tarjetas sin encabezado, no había forma
  de hacerlo.
- Arrastrar bloques a una subpágina: un bloque, o varios seleccionados, arrastrados por su asa sobre el enlace de una
  subpágina (o de cualquier página) pasan al final de esa página. Ctrl+Z los devuelve. Una página que no puede
  recibirlos (sin permiso para editarla, bloqueada, una base de datos) los deja donde estaban y explica por qué.
- Vídeos de Nextcloud en el bloque de vídeo: pega un enlace público de Nextcloud y el vídeo se reproduce directamente
  desde Nextcloud, para todos los que abran la página, páginas públicas incluidas, con cualquier servidor Nextcloud.
  Con el plugin de Nextcloud activado, su botón en un bloque de vídeo vacío elige un vídeo y lo copia en la página.
  Para los plugins, `registerFileSource` recibe ahora `accept` («video/» en un bloque de vídeo).
- Una app Android para Googlebooks (Intel y Arm), publicada con los instaladores de Windows, macOS y Linux: se conecta
  a servidores Nootion como la app de escritorio, recuerda varios y vuelve a abrir el último.
- La ventana de novedades que aparece tras una actualización está ahora en tu idioma (español, francés, alemán o
  italiano), y no solo en inglés. Las versiones antiguas nunca traducidas siguen en inglés.
- Mi cuenta › Diagnóstico: los 20 últimos arranques de la app en este dispositivo (abierta, recargada, de vuelta tras
  ser descargada en segundo plano), con la página mostrada y el último gesto justo antes. Se guarda solo en el
  dispositivo; un botón lo copia para adjuntarlo a un informe de error.

### Fixed

- Teléfonos: tirar para actualizar ya no recarga la app cuando un dedo baja un poco al tocar la parte superior de la
  barra lateral o de una página (#95).
- App de escritorio para macOS: las confirmaciones (eliminar una columna, una vista, filas, un comentario…) se abren
  ahora en un diálogo propio de la app. La ventana de macOS no mostraba ningún diálogo y lo tomaba como «Cancelar», así
  que la acción nunca se realizaba (#103).

## [5.0.1] - 2026-12-14

Whispmind reúne las versiones 5.0.0 y 5.0.1 de Nootion, cuyas notas se conservan tal como Nootion las escribió. Donde
nombran a Nootion, lee Whispmind: las plantillas se exportan como archivos `.whispmind-template.json`, los temas como
archivos `.whispmind-theme.json`, y el menú de la aplicación de escritorio es Whispmind › Abrir la carpeta de plugins.
Los números como (#96) son los del gestor de incidencias de Nootion.

### Fixed

- Grafo en teléfonos y tabletas: dos dedos hacen zoom en el grafo y un dedo lo desplaza, sin que se amplíe toda la
  página (Firefox en Android, app instalada incluida). Levantar un dedo durante el zoom sigue desplazando, y un zoom ya
  no abre la página que hay bajo el dedo (#96).
- Barra lateral en teléfonos: tocar una página o un favorito ya no recarga a veces toda la app en lugar de abrirlo
  (Firefox en Android, app instalada incluida). En pantallas táctiles las filas ya no se arrastran, y un enlace de la
  app soltado donde nada lo recibe ya no lo abre el navegador. Los favoritos se ordenan allí con flechas arriba y
  abajo. Las páginas se siguen moviendo desde su menú «…» (#95).
- Bases de datos en teléfonos: la fila de pestañas de vista y la barra de herramientas ya no ensanchan la página, que
  se desplazaba de lado; cada una se desplaza dentro de su propia franja (#94).
