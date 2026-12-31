# Fotiki
App web: subes una foto y un video, acomodas el video encima y lo publicas. El escáner reconoce la foto con la cámara y reproduce el video sobre ella; al quitar la foto se detiene.

- Se entra con cuenta. **Admin** crea, edita y publica; **usuario** solo escanea y ve lo publicado, sea de quien sea. El admin agrega usuarios en Ajustes.
- Las fotos y los videos se guardan en Supabase (tabla y carpeta privada `fotoviva`). Los permisos están en `supabase/1_fotoviva.sql` y los cuida el servidor.
- El reconocimiento de la foto corre en el celular; la imagen de la cámara no se envía.
- La versión se cambia en `js/config.js`, en los `?v=` de `index.html` y en `sw.js` (el mismo número en los tres).
- El reconocimiento de imágenes usa MindAR 1.2.5 (licencia MIT, en `vendor/`).

## Preparar el video (0.4)

Al elegir un video, `js/preparar.js` deja cortar el pedazo que se repite y bajar la resolución (1080p, 720p o 480p, nunca lo agranda). El pedazo dura 60 segundos como máximo. Todo se convierte en el propio aparato y sale un MP4 (H.264 + AAC). Usa [Mediabunny](https://mediabunny.dev) y su codificador AAC (MPL-2.0, con partes de FFmpeg LGPL-2.1); están en `vendor/video/` con sus licencias.

El escáner baja el video completo antes de tocarlo (con una animación sobre la foto) y guarda una copia en el celular. Con Wi-Fi adelanta hasta 3 videos (40 MB); con datos solo baja el que se escanea.

El nombre de la app se cambia en `<title>` y `window.INSTALAR` de `index.html` y en `manifest.webmanifest`. La dirección, la tabla y la carpeta siguen llamándose `fotoviva`.

MindAR solo encuentra la foto; para seguirla sin temblar, `js/firme.js` la alinea completa contra cada cuadro de la cámara (usa la copia en grises que ya viene en la marca, así que sirve con lo ya publicado). Si no logra alinearla, el escáner sigue solo con MindAR.

## Instalar como app (0.8)

`manifest.webmanifest`, los `icono-*.png` y `sw.js` permiten instalarla. `js/instalar.js` muestra el botón **Instalar la app** (Entrar, inicio y Ajustes): instala donde el navegador deja y, si no, enseña los pasos para Android o iPhone. `sw.js` solo borra copias que empiezan con `fotiki-`, porque todas las apps de este sitio comparten el almacén.

## Foto para imprimir (0.9)

Al elegir la foto, `js/hoja.js` la acomoda en el papel de la HP Sprocket (5 × 7.6 cm, 800 × 1200 px, igual que el editor de fotos). Esa misma imagen es la que se publica y la que reconoce la cámara. La orilla roja y las líneas punteadas solo salen en la vista previa.
