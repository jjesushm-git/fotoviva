// Utilidades de fotos y videos, y el acomodo del video que comparten el editor y el escáner.
(function () {
  const ANCHO = 1000; // la foto siempre mide 1000 de ancho en su propio plano

  function imagen(blob) {
    return new Promise((ok, mal) => {
      const u = URL.createObjectURL(blob); const i = new Image();
      i.onload = () => { URL.revokeObjectURL(u); ok(i); };
      i.onerror = () => { URL.revokeObjectURL(u); mal(new Error('foto')); };
      i.src = u;
    });
  }
  const aBlob = (c, tipo = 'image/jpeg', q = .92) => new Promise((ok, mal) => c.toBlob(b => b ? ok(b) : mal(new Error('foto')), tipo, q));

  // Baja la foto a un tamaño cómodo, ya derecha.
  async function prepararFoto(archivo, max = 1800) {
    const i = await imagen(archivo);
    const k = Math.min(1, max / Math.max(i.naturalWidth, i.naturalHeight));
    const c = document.createElement('canvas');
    c.width = Math.round(i.naturalWidth * k); c.height = Math.round(i.naturalHeight * k);
    const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height);
    x.drawImage(i, 0, 0, c.width, c.height);
    return { blob: await aBlob(c), w: c.width, h: c.height };
  }
  async function miniatura(blob) {
    const i = await imagen(blob); const k = 240 / Math.max(i.naturalWidth, i.naturalHeight);
    const c = document.createElement('canvas'); c.width = Math.round(i.naturalWidth * k); c.height = Math.round(i.naturalHeight * k);
    c.getContext('2d').drawImage(i, 0, 0, c.width, c.height);
    return c.toDataURL('image/jpeg', .8);
  }
  function abrirVideo(v, url) {
    return new Promise((ok, mal) => {
      const fin = () => { v.removeEventListener('loadeddata', bien); v.removeEventListener('error', malo); clearTimeout(t); };
      const bien = () => { fin(); v.videoWidth ? ok({ w: v.videoWidth, h: v.videoHeight, dur: isFinite(v.duration) ? v.duration : 0 }) : mal(new Error('video')); };
      const malo = () => { fin(); mal(new Error('video')); };
      const t = setTimeout(malo, 25000);
      v.addEventListener('loadeddata', bien); v.addEventListener('error', malo);
      v.src = url; v.load();
    });
  }
  const irA = (v, s) => new Promise(ok => {
    if (Math.abs(v.currentTime - s) < .001 && v.readyState >= 2) return ok();
    const t = setTimeout(ok, 3000);
    v.addEventListener('seeked', () => { clearTimeout(t); ok(); }, { once: true }); v.currentTime = s;
  });

  // Pone la caja del video en su lugar dentro del plano de la foto.
  function acomodar(caja, video, pub) {
    const alto = ANCHO * pub.foto.h / pub.foto.w; const e = caja.style;
    if (pub.ajuste === 'llenar') {
      e.left = e.top = '0px'; e.width = ANCHO + 'px'; e.height = alto + 'px'; e.transform = 'none';
      video.style.objectFit = 'cover'; video.style.objectPosition = `${pub.encuadre.x * 100}% ${pub.encuadre.y * 100}%`;
    } else {
      const w = pub.pos.w * ANCHO, h = w * pub.video.h / pub.video.w;
      e.width = w + 'px'; e.height = h + 'px';
      e.left = pub.pos.x * ANCHO - w / 2 + 'px'; e.top = pub.pos.y * alto - h / 2 + 'px';
      e.transform = `rotate(${pub.pos.rot || 0}deg)`;
      video.style.objectFit = 'fill'; video.style.objectPosition = '50% 50%';
    }
    return { ancho: ANCHO, alto };
  }
  window.Medios = { ANCHO, imagen, aBlob, prepararFoto, miniatura, abrirVideo, irA, acomodar };
})();
