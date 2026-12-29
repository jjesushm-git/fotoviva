// Editor: foto + video + acomodo → publicar.
(function () {
  const M = window.Medios; const $ = (id) => document.getElementById(id);
  const SPROCKET = [800, 1200]; // 2×3 pulgadas a 400 puntos por pulgada
  let s = null; // trabajo abierto: { pub, foto, video, urlFoto, urlVideo, cambioFoto, cambioVideo, sucio }

  const nuevoId = () => (crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2));
  const avisar = (t) => { $('edAviso').textContent = t || ''; $('edAviso').hidden = !t; };

  function limpiar() {
    if (!s) return;
    const v = $('edVideo'); v.pause(); v.removeAttribute('src'); v.load(); $('edFoto').removeAttribute('src');
    if (s.urlFoto) URL.revokeObjectURL(s.urlFoto); if (s.urlVideo) URL.revokeObjectURL(s.urlVideo); s = null;
  }
  function nueva(magica) {
    limpiar();
    s = { pub: { id: nuevoId(), nombre: magica ? 'Mi fotiki mágica' : 'Mi fotiki', creado: new Date().toISOString(), publicada: false, magica, foto: null, video: null,
      ajuste: magica ? 'llenar' : 'libre', pos: { x: .5, y: .5, w: .8, rot: 0 }, encuadre: { x: .5, y: .5 }, girado: 0, loop: true, sonido: true, inicio: 0, formato: 'video' }, sucio: false };
    mostrar();
  }
  async function abrir(id) {
    limpiar(); const pub = await window.Almacen.cargar(id); if (!pub) return;
    s = { pub, sucio: false, foto: await window.Almacen.medio(id, 'foto'), video: await window.Almacen.medio(id, 'video') };
    mostrar(); ponerFoto();
    try { await ponerVideo(false); } catch (e) { avisar('No pude abrir el video de esta fotiki. Elige otro con Cambiar video.'); }
  }
  function mostrar() {
    avisar(''); $('edNombre').value = s.pub.nombre; $('arFoto').value = $('arVideo').value = '';
    location.hash = '#editar'; pintar();
  }

  function ponerFoto() {
    if (s.pub.magica) return;
    if (s.urlFoto) URL.revokeObjectURL(s.urlFoto);
    s.urlFoto = URL.createObjectURL(s.foto); $('edFoto').src = s.urlFoto;
  }
  async function ponerVideo(nuevo) {
    const yo = s; const v = $('edVideo');
    const url = URL.createObjectURL(s.video);
    let d; try { d = await M.abrirVideo(v, url); } catch (e) { URL.revokeObjectURL(url); if (s === yo && s.urlVideo) v.src = s.urlVideo; throw e; }
    if (s !== yo) return URL.revokeObjectURL(url);
    if (s.urlVideo) URL.revokeObjectURL(s.urlVideo);
    s.urlVideo = url; s.pub.video = d; if (nuevo) s.pub.girado = 0;
    if (nuevo && s.pub.magica) { s.pub.inicio = 0; s.pub.encuadre = { x: .5, y: .5 }; }
    if (nuevo && !s.pub.magica) { // que quepa completo dentro de la foto
      const f = s.pub.foto || { w: 1, h: 1 }; s.pub.pos = { x: .5, y: .5, rot: 0, w: Math.min(.8, .8 * (f.h / f.w) * (d.w / d.h)) };
    }
    if (s.pub.magica) { medirMagica(); $('cuadro').max = Math.max(.01, d.dur - .05); $('cuadro').value = s.pub.inicio; v.pause(); await M.irA(v, s.pub.inicio); }
    else v.play().catch(() => {});
    pintar();
  }
  // En la foto mágica la foto sale del video: aquí se decide su tamaño.
  function medirMagica() {
    const { formato } = s.pub; const video = M.medidas(s.pub); const acostado = video.w > video.h;
    const [w, h] = formato === 'sprocket' ? (acostado ? [SPROCKET[1], SPROCKET[0]] : SPROCKET) : [video.w, video.h];
    s.pub.foto = { w, h };
  }

  function pintar() {
    if (!s) return; const p = s.pub; const hayF = p.magica ? !!s.urlVideo : !!s.foto, hayV = !!s.urlVideo;
    $('edPlano').hidden = !hayF; $('edFoto').hidden = p.magica; $('edCaja').hidden = !hayV; $('edJugar').hidden = $('edGirar').hidden = !hayV;
    $('edVacio').hidden = hayF && hayV; $('lbFoto').hidden = p.magica || hayF; $('lbVideo').hidden = hayV || (!p.magica && !hayF);
    $('edVacio').classList.toggle('uno', !p.magica && hayF); $('lbVideoT').textContent = p.magica ? 'Elige el video' : '2. Elige el video';
    $('edPublicar').disabled = !(hayF && hayV);
    $('pMagica').hidden = !(p.magica && hayV); $('pAcomodo').hidden = p.magica || !hayV; $('pVideo').hidden = !hayV; $('cbFoto').hidden = p.magica;
    $('pLibre').hidden = p.ajuste !== 'libre'; $('edCaja').classList.toggle('fija', p.ajuste !== 'libre');
    document.querySelectorAll('#ajustes button').forEach(b => b.setAttribute('aria-pressed', b.dataset.a === p.ajuste));
    document.querySelectorAll('#formatos button').forEach(b => b.setAttribute('aria-pressed', b.dataset.f === p.formato));
    $('loop').checked = p.loop; $('sonido').checked = p.sonido;
    const mueve = hayV && p.ajuste === 'llenar' && sobra();
    $('pista').textContent = !hayV ? (p.magica ? 'Elige un video corto. Después escoges el momento que quieres imprimir.' : !hayF ? 'Funcionan mejor las fotos con muchos detalles y contraste.' : '')
      : p.ajuste === 'libre' ? 'Arrastra el video para moverlo. Con dos dedos lo agrandas y lo giras.' : mueve ? 'Arrastra el video para escoger qué parte se ve.' : p.magica ? 'La foto y el video coinciden exactos.' : 'El video cubre toda la foto.';
    $('pista').hidden = !$('pista').textContent;
    acomodar(); $('edJugar').textContent = $('edVideo').paused ? 'Ver video' : 'Pausar';
  }
  const sobra = () => { const f = s.pub.foto, v = M.medidas(s.pub); return Math.abs((f.w / f.h) / (v.w / v.h) - 1) > .01; };

  function acomodar() {
    if (!s || !s.pub.foto) return; const p = s.pub; const r = $('escena').getBoundingClientRect(); if (!r.width) return;
    const alto = M.ANCHO * p.foto.h / p.foto.w; const aire = p.ajuste === 'libre' && s.urlVideo ? .84 : .94;
    const k = Math.min(r.width * aire / M.ANCHO, r.height * aire / alto); s.k = k;
    const pl = $('edPlano').style; pl.width = M.ANCHO + 'px'; pl.height = alto + 'px';
    pl.transform = `translate(${(r.width - M.ANCHO * k) / 2}px,${(r.height - alto * k) / 2}px) scale(${k})`; pl.setProperty('--inv', 1 / k);
    if (s.urlVideo) M.acomodar($('edCaja'), $('edVideo'), p);
    $('tam').value = Math.round(p.pos.w * 100); $('tamO').textContent = Math.round(p.pos.w * 100) + '%';
    $('giro').value = Math.round(p.pos.rot); $('giroO').textContent = Math.round(p.pos.rot) + '°';
  }
  const cambio = () => { s.sucio = true; };

  // ---- Dedos y ratón ----
  const dedos = new Map(); let gesto = null;
  const lim = (n, a, b) => Math.min(b, Math.max(a, n));
  function empezarGesto() {
    const q = [...dedos.values()]; const p = s.pub;
    gesto = { q: q.map(d => ({ ...d })), pos: { ...p.pos }, enc: { ...p.encuadre } };
  }
  $('escena').addEventListener('pointerdown', ev => {
    if (!s || !s.urlVideo || ev.target.closest('button,label')) return;
    $('escena').setPointerCapture(ev.pointerId); dedos.set(ev.pointerId, { x: ev.clientX, y: ev.clientY }); empezarGesto();
    gesto.asa = ev.target === $('edAsa'); ev.preventDefault();
  });
  $('escena').addEventListener('pointermove', ev => {
    if (!s || !dedos.has(ev.pointerId) || !gesto) return; dedos.set(ev.pointerId, { x: ev.clientX, y: ev.clientY });
    const p = s.pub, q = [...dedos.values()], a = gesto.q; const W = M.ANCHO * s.k, H = W * p.foto.h / p.foto.w;
    if (p.ajuste === 'llenar') {
      const v = M.medidas(p); const e = Math.max(W / v.w, H / v.h); const sx = v.w * e - W, sy = v.h * e - H;
      if (sx > 1) p.encuadre.x = lim(gesto.enc.x - (q[0].x - a[0].x) / sx, 0, 1);
      if (sy > 1) p.encuadre.y = lim(gesto.enc.y - (q[0].y - a[0].y) / sy, 0, 1);
    } else if (gesto.asa) {
      const r = $('edPlano').getBoundingClientRect(); const cx = r.left + p.pos.x * W, cy = r.top + p.pos.y * H;
      p.pos.w = lim(gesto.pos.w * Math.hypot(q[0].x - cx, q[0].y - cy) / Math.max(8, Math.hypot(a[0].x - cx, a[0].y - cy)), .1, 2);
    } else {
      const c = (l) => ({ x: l.reduce((t, d) => t + d.x, 0) / l.length, y: l.reduce((t, d) => t + d.y, 0) / l.length }); const c1 = c(q), c0 = c(a);
      p.pos.x = lim(gesto.pos.x + (c1.x - c0.x) / W, -.5, 1.5); p.pos.y = lim(gesto.pos.y + (c1.y - c0.y) / H, -.5, 1.5);
      if (q.length > 1 && a.length > 1) {
        const v = (l) => [l[1].x - l[0].x, l[1].y - l[0].y]; const [x1, y1] = v(q), [x0, y0] = v(a);
        p.pos.w = lim(gesto.pos.w * Math.hypot(x1, y1) / Math.max(8, Math.hypot(x0, y0)), .1, 2);
        let g = gesto.pos.rot + (Math.atan2(y1, x1) - Math.atan2(y0, x0)) * 180 / Math.PI; g = ((g + 540) % 360) - 180;
        for (const i of [-180, -90, 0, 90, 180]) if (Math.abs(g - i) < 5) g = i; // se endereza solo
        p.pos.rot = g;
      }
    }
    cambio(); acomodar();
  });
  const soltar = ev => { if (dedos.delete(ev.pointerId) && s) { if (dedos.size) empezarGesto(); else gesto = null; } };
  $('escena').addEventListener('pointerup', soltar); $('escena').addEventListener('pointercancel', soltar);
  new ResizeObserver(() => acomodar()).observe($('escena'));

  // ---- Controles ----
  $('arFoto').onchange = async (ev) => {
    const a = ev.target.files[0]; ev.target.value = ''; if (!a || !s) return; const yo = s; avisar('');
    try { const f = await M.prepararFoto(a); if (s !== yo) return; s.foto = f.blob; s.pub.foto = { w: f.w, h: f.h }; s.cambioFoto = true; cambio(); ponerFoto(); nombrar(a); pintar(); }
    catch (e) { avisar('No pude abrir esa foto. Prueba con otra en JPG o PNG.'); }
  };
  $('arVideo').onchange = async (ev) => {
    const a = ev.target.files[0]; ev.target.value = ''; if (!a || !s) return; const yo = s; const antes = s.video; avisar(''); $('edVideo').pause();
    try {
      const r = await window.Preparar.abrir(a, { limite: window.Almacen.limite }); if (s !== yo) return; if (!r) { if (s.urlVideo && !s.pub.magica) $('edVideo').play().catch(() => {}); return; }
      s.video = r.archivo; await ponerVideo(true); if (s !== yo) return; s.cambioVideo = true; if (s.pub.magica) { s.cambioFoto = true; nombrar(a); } cambio();
      if (r.sinSonido) avisar('El sonido de ese video no se pudo convertir, así que quedó sin sonido.');
    } catch (e) { if (s === yo) { s.video = antes; avisar('Este navegador no puede abrir ese video. Prueba con uno en MP4.'); pintar(); } }
  };
  function nombrar(a) {
    if (!/^Mi fot(o|iki)( mágica)?$/.test($('edNombre').value)) return;
    const n = a.name.replace(/\.[^.]+$/, ''); if (/^[\p{L} ]{3,40}$/u.test(n)) { s.pub.nombre = n; $('edNombre').value = n; }
  }
  $('edNombre').oninput = () => { s.pub.nombre = $('edNombre').value; cambio(); };
  $('ajustes').onclick = (ev) => { const a = ev.target.dataset.a; if (a) { s.pub.ajuste = a; cambio(); pintar(); } };
  $('formatos').onclick = (ev) => { const f = ev.target.dataset.f; if (f) { s.pub.formato = f; s.cambioFoto = true; medirMagica(); cambio(); pintar(); } };
  $('tam').oninput = () => { s.pub.pos.w = $('tam').value / 100; cambio(); acomodar(); };
  $('giro').oninput = () => { s.pub.pos.rot = +$('giro').value; cambio(); acomodar(); };
  $('centrar').onclick = () => { Object.assign(s.pub.pos, { x: .5, y: .5, rot: 0 }); cambio(); acomodar(); };
  $('loop').onchange = () => { s.pub.loop = $('loop').checked; cambio(); };
  $('sonido').onchange = () => { s.pub.sonido = $('sonido').checked; cambio(); };
  function cuadro(t) { const v = $('edVideo'); v.pause(); s.pub.inicio = lim(t, 0, +$('cuadro').max); $('cuadro').value = s.pub.inicio; v.currentTime = s.pub.inicio; s.cambioFoto = true; cambio(); }
  $('cuadro').oninput = () => cuadro(+$('cuadro').value);
  $('cuAntes').onclick = () => cuadro(s.pub.inicio - 1 / 30); $('cuDespues').onclick = () => cuadro(s.pub.inicio + 1 / 30);
  // Un cuarto de vuelta por toque, en su mismo lugar.
  $('edGirar').onclick = () => {
    const p = s.pub, m = M.medidas(p); p.pos.w = lim(p.pos.w * m.h / m.w, .1, 2);
    p.girado = ((p.girado || 0) + 90) % 360; p.encuadre = { x: .5, y: .5 };
    if (p.magica) { s.cambioFoto = true; medirMagica(); }
    cambio(); pintar();
  };
  $('edJugar').onclick = () => {
    const v = $('edVideo'); if (v.paused) { v.muted = !s.pub.sonido; v.play().catch(() => {}); return; }
    v.pause(); if (s.pub.magica) v.currentTime = s.pub.inicio; // regresa al cuadro de la foto
  };
  for (const ev of ['play', 'pause']) $('edVideo').addEventListener(ev, () => { $('edJugar').textContent = $('edVideo').paused ? 'Ver video' : 'Pausar'; });

  $('edVolver').onclick = async () => {
    if (s && s.sucio && !(await window.UI.preguntar('¿Salir sin publicar?', 'Se pierden los cambios que hiciste.', [['Seguir editando', false, 'sol'], ['Salir', true]]))) return;
    location.hash = '#crear';
  };

  // ---- Foto que sale del video ----
  async function sacarFoto() {
    const v = $('edVideo'); const p = s.pub; v.pause(); await M.irA(v, p.inicio);
    const c = document.createElement('canvas'); c.width = p.foto.w; c.height = p.foto.h;
    const m = M.medidas(p); const e = Math.max(c.width / m.w, c.height / m.h); const w = m.w * e, h = m.h * e;
    const x = c.getContext('2d'); x.imageSmoothingQuality = 'high';
    x.translate((c.width - w) * p.encuadre.x + w / 2, (c.height - h) * p.encuadre.y + h / 2); x.rotate((p.girado || 0) * Math.PI / 180);
    x.drawImage(v, -p.video.w * e / 2, -p.video.h * e / 2, p.video.w * e, p.video.h * e);
    return M.aBlob(c, 'image/jpeg', .95);
  }
  const TEXTO = { alta: 'La cámara la reconoce muy bien.', media: 'La cámara la reconoce. Ayuda tener buena luz y acercarse.', baja: 'Tiene pocos detalles, así que puede costar trabajo reconocerla. Una foto con más contraste funciona mejor.' };

  $('edPublicar').onclick = async () => {
    const yo = s, p = s.pub; p.nombre = p.nombre.trim() || (p.magica ? 'Mi fotiki mágica' : 'Mi fotiki');
    const estaba = !$('edVideo').paused; $('edVideo').pause();
    window.UI.avance('Estudiando tu foto…', 0);
    try {
      const m = {};
      if (yo.cambioFoto || !p.calidad) {
        if (p.magica) yo.foto = await sacarFoto();
        const r = await window.Marca.crear(yo.foto, n => window.UI.avance('Estudiando tu foto…', n));
        if (r.calidad === 'nula') {
          await window.UI.preguntar('La cámara no la va a reconocer', p.magica ? 'Ese cuadro casi no tiene detalles. Elige otro momento del video, con más cosas o más contraste.' : 'La foto casi no tiene detalles. Cámbiala por una con más cosas o más contraste.', [['Entendido', true, 'sol']]);
          if (estaba) $('edVideo').play().catch(() => {}); return;
        }
        p.calidad = r.calidad; p.detalles = r.detalles; p.mini = await M.miniatura(yo.foto); m.foto = yo.foto; m.marca = r.marca;
      }
      if (yo.cambioVideo) m.video = yo.video;
      window.UI.avance('Guardando…', 100);
      p.publicada = true; await window.Almacen.guardar(p, m, window.UI.subiendo);
      yo.sucio = yo.cambioFoto = yo.cambioVideo = false;
    } catch (e) {
      console.warn('publicar', e);
      const lleno = e && e.name === 'QuotaExceededError';
      await window.UI.preguntar('No se pudo publicar', lleno ? 'No hay espacio en este aparato. Prueba con un video más corto o borra alguna fotiki.' : 'Tu acomodo sigue aquí. Revisa tu internet y toca Publicar otra vez.', [['Entendido', true, 'sol']]);
      if (estaba) $('edVideo').play().catch(() => {}); return;
    }
    const acc = [['Probar en el escáner', 'esc', 'sol'], ['Ver mis fotikis', 'lista']];
    if (p.magica) acc.splice(1, 0, ['Descargar la foto para imprimir', 'bajar']);
    let r; do { r = await window.UI.preguntar('Ya está publicada', TEXTO[p.calidad], acc); if (r === 'bajar') await descargarFoto(p, yo.foto); } while (r === 'bajar');
    if (r === 'esc') location.hash = '#escanear'; else if (r === 'lista') location.hash = '#crear';
  };

  async function descargarFoto(p, blob) {
    const nombre = p.nombre.normalize('NFD').replace(/\p{M}/gu, '').replace(/[^\p{L}\p{N} _-]/gu, '').trim() || 'fotiki';
    const archivo = new File([blob], nombre + '.jpg', { type: 'image/jpeg' });
    const puede = navigator.canShare && navigator.canShare({ files: [archivo] });
    const r = puede ? await window.UI.preguntar('Foto para imprimir', p.formato === 'sprocket' ? 'Sale en la medida exacta del papel Sprocket de 5 × 7.6 cm.' : 'Imprímela completa, sin recortarla.', [['Guardar en el celular', 'bajar', 'sol'], ['Compartir a otra app', 'comp'], ['Cancelar', null]]) : 'bajar';
    if (r === 'comp') return navigator.share({ files: [archivo] }).catch(() => {});
    if (r !== 'bajar') return;
    const a = document.createElement('a'); a.href = URL.createObjectURL(archivo); a.download = archivo.name; document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 60000);
  }
  window.addEventListener('beforeunload', ev => { if (s && s.sucio) ev.preventDefault(); });
  window.Editor = { nueva, abrir, descargarFoto, activo: () => !!s, salir: limpiar, trabajo: () => s };
})();
