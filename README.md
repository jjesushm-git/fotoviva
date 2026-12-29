# Fotiki
App web: subes una foto y un video, acomodas el video encima y lo publicas. El escáner reconoce la foto con la cámara y reproduce el video sobre ella; al quitar la foto se detiene.

- Se entra con cuenta. **Admin** crea, edita y publica; **usuario** solo escanea y ve lo publicado, sea de quien sea. El admin agrega usuarios en Ajustes.
- Las fotos y los videos se guardan en Supabase (tabla y carpeta privada `fotoviva`). Los permisos están en `supabase/1_fotoviva.sql` y los cuida el servidor.
- El reconocimiento de la foto corre en el celular; la imagen de la cámara no se envía.
- La versión se cambia en `js/config.js` y en los `?v=` de `index.html`.
- El reconocimiento de imágenes usa MindAR 1.2.5 (licencia MIT, en `vendor/`).

## Preparar el video (0.4)

Al elegir un video, `js/preparar.js` deja cortar el pedazo que se repite y bajar la resolución (1080p, 720p o 480p, nunca lo agranda). El pedazo dura 60 segundos como máximo. Todo se convierte en el propio aparato y sale un MP4 (H.264 + AAC). Usa [Mediabunny](https://mediabunny.dev) y su codificador AAC (MPL-2.0, con partes de FFmpeg LGPL-2.1); están en `vendor/video/` con sus licencias.

El escáner baja el video completo antes de tocarlo (con una animación sobre la foto) y guarda una copia en el celular. Con Wi-Fi adelanta hasta 3 videos (40 MB); con datos solo baja el que se escanea.

El nombre de la app se cambia en `<title>` de `index.html`. La dirección, la tabla y la carpeta siguen llamándose `fotoviva`.

MindAR solo encuentra la foto; para seguirla sin temblar, `js/firme.js` la alinea completa contra cada cuadro de la cámara (usa la copia en grises que ya viene en la marca, así que sirve con lo ya publicado). Si no logra alinearla, el escáner sigue solo con MindAR.
