# Registro de cambios (español)

Traducción de las notas de versión de [CHANGELOG.md](../CHANGELOG.md), mostrada en la ventana «Novedades de Whispmind»
tras una actualización. Una versión que falta aquí se muestra en inglés.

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
