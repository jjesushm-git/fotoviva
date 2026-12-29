# Foto Viva
App web: subes una foto y un video, acomodas el video encima y lo publicas. El escáner reconoce la foto con la cámara y reproduce el video sobre ella; al quitar la foto se detiene.

- Se entra con cuenta. **Admin** crea, edita y publica; **usuario** solo escanea y ve lo publicado, sea de quien sea. El admin agrega usuarios en Ajustes.
- Las fotos y los videos se guardan en Supabase (tabla y carpeta privada `fotoviva`). Los permisos están en `supabase/1_fotoviva.sql` y los cuida el servidor.
- El reconocimiento de la foto corre en el celular; la imagen de la cámara no se envía.
- La versión se cambia en `js/config.js` y en los `?v=` de `index.html`.
- El reconocimiento de imágenes usa MindAR 1.2.5 (licencia MIT, en `vendor/`).
