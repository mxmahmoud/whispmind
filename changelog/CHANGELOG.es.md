# Registro de cambios (español)

Traducción de las notas de versión de [CHANGELOG.md](../CHANGELOG.md), mostrada en la ventana «Novedades de Whispmind»
tras una actualización. Una versión que falta aquí se muestra en inglés.

## [5.0.1] - 2026-12-14

Whispmind 5.0.1 reúne las versiones 5.0.0 y 5.0.1 de Nootion, cuyas notas se conservan tal como Nootion las escribió.
Donde nombran a Nootion, lee Whispmind: las plantillas se exportan como archivos `.whispmind-template.json`, los temas
como archivos `.whispmind-theme.json`, y el menú de la aplicación de escritorio es Whispmind › Abrir la carpeta de
plugins. Los números como (#96) son los del gestor de incidencias de Nootion.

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
