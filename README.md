# Foto Viva
App web: subes una foto y un video, acomodas el video encima y lo publicas. El escáner reconoce la foto con la cámara y reproduce el video sobre ella; al quitar la foto se detiene.

- Todo corre en el navegador. Hoy las fotos y los videos se guardan solo en el navegador donde se crean (`js/almacen.js`).
- La versión se cambia en `js/config.js` y en los `?v=` de `index.html`.
- El reconocimiento de imágenes usa MindAR 1.2.5 (licencia MIT, en `vendor/`).
