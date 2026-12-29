// Escáner: la cámara busca las fotos publicadas y les pone su video encima.
(function () {
  const CORTO = 480;          // lado corto de la imagen que se analiza
  const SEGUIR_DONDE_IBA = 2500; // ms: si la foto regresa pronto, el video sigue donde iba
  const $ = (id) => document.getElementById(id);
  let e = null;               // estado del escáner abierto
  let pase = 0;               // cancela arranques viejos

  // Matriz CSS que lleva un rectángulo ancho×alto a cuatro puntos de la pantalla.
  function matriz(ancho, alto, [a, b, c, d]) {
    const dx1 = b[0] - c[0], dx2 = d[0] - c[0], sx = a[0] - b[0] + c[0] - d[0];
    const dy1 = b[1] - c[1], dy2 = d[1] - c[1], sy = a[1] - b[1] + c[1] - d[1];
    const den = dx1 * dy2 - dx2 * dy1; if (Math.abs(den) < 1e-6) return null;
    const g = (sx * dy2 - dx2 * sy) / den, h = (dx1 * sy - sx * dy1) / den;
    const m = [b[0] - a[0] + g * b[0], b[1] - a[1] + g * b[1], 0, g, d[0] - a[0] + h * d[0], d[1] - a[1] + h * d[1], 0, h, 0, 0, 1, 0, a[0], a[1], 0, 1];
    for (const i of [0, 1, 3]) m[i] /= ancho;
    for (const i of [4, 5, 7]) m[i] /= alto;
    return m;
  }
  // Un punto de la foto (en unidades de la marca) → pixel de la imagen analizada.
  function proyectar(mundo, proy, x, y, W, H) {
    const p = [0, 1, 2, 3].map(i => mundo[i] * x + mundo[4 + i] * y + mundo[12 + i]);
    const q = [0, 1, 3].map(i => proy[i] * p[0] + proy[4 + i] * p[1] + proy[8 + i] * p[2] + proy[12 + i] * p[3]);
    return [(q[0] / q[2] + 1) / 2 * W, (1 - q[1] / q[2]) / 2 * H];
  }

  function decir(txt) { const n = $('escTexto'); if (n.textContent !== txt) n.textContent = txt; }

  function mensajeCamara(err) {
    const n = err && err.name;
    if (n === 'NotAllowedError' || n === 'SecurityError') return 'No tengo permiso para usar la cámara. Toca el ícono a la izquierda de la dirección, entra a Permisos, permite la Cámara y vuelve a intentar.';
    if (n === 'NotFoundError' || n === 'OverconstrainedError') return 'No encontré una cámara en este aparato. Prueba desde tu celular.';
    if (n === 'NotReadableError' || n === 'AbortError') return 'Otra app está usando la cámara. Ciérrala y vuelve a intentar.';
    if (n === 'SinCamara') return 'Aquí no se puede abrir la cámara. Abre esta página directo en Chrome.';
    return 'No pude encender el escáner. Revisa tu internet y vuelve a intentar.';
  }

  async function abrir() {
    cerrar(); const mio = ++pase;
    // Dentro del toque: deja listo el video para que pueda sonar después.
    const vid = $('escVideo'); vid.muted = false; vid.play().catch(() => {}); vid.pause();
    $('escPortada').hidden = true; $('escVista').hidden = false; $('escError').hidden = true;
    decir('Encendiendo la cámara…');
    let flujo = null;
    try {
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) { const x = new Error(); x.name = 'SinCamara'; throw x; }
      const lib = window.Marca.cargar(); lib.catch(() => {});
      flujo = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } } });
      if (mio !== pase) return soltar(flujo);
      const cam = $('escCamara'); cam.srcObject = flujo; await cam.play();
      decir('Preparando el escáner…');
      // Sin fotos publicadas la cámara abre igual; simplemente no encuentra nada.
      const lista = await window.Almacen.publicadas();
      const { Controller } = lista.length ? await lib : {};
      const marcas = lista.length ? await window.Marca.juntar(lista.map(l => l.marca)) : null;
      if (mio !== pase) return soltar(flujo);
      e = { flujo, cam, vid, lista, marcas, Controller, ctl: null, activa: -1, cargada: -1, objetivo: null, perdidaEn: 0, urls: {}, bajando: {}, avances: {}, turno: 0, mudo: false, medidas: { cuadros: 0, desde: performance.now() } };
      $('escPlano').hidden = true; prepararControl();
      cam.onresize = () => { if (e) prepararControl(); };
      window.addEventListener('resize', recalcular);
      if (navigator.wakeLock) navigator.wakeLock.request('screen').then(w => { if (e && mio === pase) e.vela = w; else w.release(); }).catch(() => {});
      e.pinta = requestAnimationFrame(pintar);
      decir('Apunta a una foto');
      const yo = e; window.Almacen.adelantar(lista.map(l => l.pub), () => e === yo).catch(() => {});
    } catch (err) {
      if (flujo) soltar(flujo);
      if (mio !== pase) return;
      console.warn('escáner', err); cerrar();
      $('escError').textContent = mensajeCamara(err); $('escError').hidden = false;
    }
  }
  const soltar = (f) => f.getTracks().forEach(t => t.stop());

  // Crea (o rehace, si el celular se giró) el buscador para el tamaño actual de la cámara.
  function prepararControl() {
    if (!e.lista.length) return;
    const { cam } = e; const vw = cam.videoWidth, vh = cam.videoHeight; if (!vw) return;
    const k = Math.min(1, CORTO / Math.min(vw, vh)); const W = Math.round(vw * k), H = Math.round(vh * k);
    if (e.ctl && e.W === W && e.H === H) return;
    if (e.ctl) { e.ctl.dispose(); perder(); }
    e.W = W; e.H = H;
    const c = document.createElement('canvas'); c.width = W; c.height = H; const x = c.getContext('2d');
    x.drawImage(cam, 0, 0, W, H);
    const ctl = new e.Controller({ inputWidth: W, inputHeight: H, maxTrack: 1, warmupTolerance: 2, missTolerance: 4,
      onUpdate: (u) => {
        if (!e || e.ctl !== ctl) return;
        if (u.type === 'processDone') { e.medidas.cuadros++; x.drawImage(cam, 0, 0, W, H); }
        else if (u.worldMatrix) ver(u.targetIndex, u.worldMatrix); else if (u.targetIndex === e.activa) perder();
      } });
    e.ctl = ctl; e.lienzo = c;
    const { dimensions } = ctl.addImageTargetsFromBuffer(e.marcas); e.dims = dimensions;
    e.proy = ctl.getProjectionMatrix(); recalcular();
    ctl.dummyRun(c); ctl.processVideo(c);
  }
  // Cómo se ve la cámara en pantalla (llena todo y recorta lo que sobra).
  function recalcular() {
    if (!e || !e.W) return;
    const r = $('escVista').getBoundingClientRect(); const s = Math.max(r.width / e.W, r.height / e.H);
    e.vista = { s, x: (r.width - e.W * s) / 2, y: (r.height - e.H * s) / 2 };
  }

  function ver(i, mundo) {
    const [w, h] = e.dims[i];
    e.objetivo = [[0, h], [w, h], [w, 0], [0, 0]].map(([x, y]) => proyectar(mundo, e.proy, x, y, e.W, e.H));
    if (e.activa !== i) empezar(i);
  }

  // Mientras el video baja, la foto "despierta": luz, destellos y una barra con lo que lleva.
  function despertar(si, x) {
    const c = $('escCarga'); c.classList.toggle('va', si); if (si) c.style.setProperty('--va', x || 0);
    const t = $('escTexto'); if (si && x) t.dataset.va = ` ${Math.floor(x * 100)} %`; else delete t.dataset.va;
  }

  async function empezar(i) {
    const { pub } = e.lista[i]; const { vid } = e; const yo = e; const turno = ++e.turno;
    const vigente = () => e === yo && e.activa === i && e.turno === turno;
    e.activa = i; e.actual = null; decir(pub.nombre);
    $('escMarco').classList.add('visto');
    const med = window.Medios.acomodar($('escCaja'), vid, pub); e.plano = med;
    $('escPlano').style.width = med.ancho + 'px'; $('escPlano').style.height = med.alto + 'px';
    const inicio = pub.magica ? pub.inicio || 0 : 0;
    const seguir = e.cargada === i && performance.now() - e.perdidaEn < SEGUIR_DONDE_IBA && !vid.ended;
    $('escCaja').classList.remove('lista');
    if (e.cargada !== i) {
      vid.pause();
      if (!e.urls[i]) {
        decir('Despertando la foto…'); despertar(true, e.avances[i]);
        if (!e.bajando[i]) { // si la foto se pierde de vista, sigue bajando
          e.bajando[i] = window.Almacen.urlVideo(pub.id, x => { yo.avances[i] = x; if (e === yo && e.activa === i && !e.urls[i]) despertar(true, x); })
            .then(u => { if (e === yo) yo.urls[i] = u; else URL.revokeObjectURL(u); }).finally(() => { delete yo.bajando[i]; });
        }
        try { await e.bajando[i]; } catch (er) {
          console.warn('video', er); if (!vigente()) return;
          despertar(false); decir('No pude cargar el video. Revisa tu internet.');
          setTimeout(() => { if (vigente()) empezar(i); }, 5000); return;
        }
        if (!vigente()) return;
      }
      e.cargada = i;
      const listo = new Promise(ok => { vid.addEventListener('canplaythrough', ok, { once: true }); setTimeout(ok, 8000); });
      vid.src = e.urls[i]; await listo;
      if (!vigente()) return;
    }
    vid.muted = !pub.sonido || e.mudo; vid.loop = pub.loop;
    e.vuelta = 0;
    // Foto mágica sin repetir: da la vuelta completa y termina en el mismo cuadro de la foto.
    vid.onended = () => { if (pub.magica && !pub.loop && inicio > .15 && e && !e.vuelta) { e.vuelta = 1; vid.currentTime = 0; vid.play().catch(() => {}); } };
    vid.ontimeupdate = () => { if (e && e.vuelta && vid.currentTime >= inicio) { vid.pause(); e.vuelta = 2; } };
    if (!seguir) await window.Medios.irA(vid, inicio);
    if (!vigente()) return;
    tocar();
  }
  function tocar() {
    const yo = e; const i = e.activa;
    e.vid.play().catch((er) => {
      if (er.name !== 'NotAllowedError' || e !== yo) return;
      e.vid.muted = true; e.vid.play().catch(() => {}); // sin permiso de sonido, al menos que se vea
    }).then(() => { if (e === yo && e.activa === i) { $('escCaja').classList.add('lista'); despertar(false); decir(e.lista[i].pub.nombre); } });
  }
  function perder() {
    if (!e || e.activa < 0) return;
    const cargando = e.bajando[e.activa]; despertar(false);
    e.activa = -1; e.objetivo = null; e.actual = null; e.perdidaEn = performance.now();
    e.vid.pause(); $('escPlano').hidden = true; $('escCaja').classList.remove('lista');
    $('escMarco').classList.remove('visto'); decir(cargando ? 'Ya casi. Vuelve a apuntar a la foto' : 'Apunta a una foto');
  }

  function pintar() {
    if (!e) return;
    if (e.objetivo && e.activa >= 0 && e.vista) {
      // Se acerca al punto nuevo en vez de brincar; si se movió mucho, llega de una vez.
      const m = e.objetivo;
      if (!e.actual) e.actual = m.map(p => [...p]);
      else e.actual.forEach((p, i) => { const dx = m[i][0] - p[0], dy = m[i][1] - p[1]; const f = Math.min(1, .35 + Math.hypot(dx, dy) / 12); p[0] += dx * f; p[1] += dy * f; });
      const { s, x, y } = e.vista; const t = matriz(e.plano.ancho, e.plano.alto, e.actual.map(p => [p[0] * s + x, p[1] * s + y]));
      const pl = $('escPlano');
      if (t && t.every(isFinite)) { pl.style.transform = `matrix3d(${t.map(n => n.toFixed(9)).join(',')})`; pl.hidden = false; }
    }
    e.pinta = requestAnimationFrame(pintar);
  }

  function cerrar() {
    pase++;
    if (e) {
      cancelAnimationFrame(e.pinta); if (e.ctl) e.ctl.dispose();
      soltar(e.flujo); e.cam.srcObject = null; e.cam.onresize = null; window.removeEventListener('resize', recalcular);
      e.vid.pause(); e.vid.onended = e.vid.ontimeupdate = null; e.vid.removeAttribute('src'); e.vid.load();
      Object.values(e.urls).forEach(u => URL.revokeObjectURL(u));
      if (e.vela) e.vela.release().catch(() => {});
      e = null;
    }
    despertar(false); $('escCaja').classList.remove('lista'); $('escMarco').classList.remove('visto'); $('escPlano').hidden = true;
    $('escVista').hidden = true; $('escPortada').hidden = false;
  }

  $('escAbrir').onclick = abrir;
  $('escCerrar').onclick = () => cerrar();
  $('escSonido').onclick = () => {
    if (!e) return; e.mudo = !e.mudo; const b = $('escSonido'); b.setAttribute('aria-pressed', e.mudo); b.setAttribute('aria-label', e.mudo ? 'Activar sonido' : 'Quitar sonido');
    if (e.activa >= 0) e.vid.muted = !e.lista[e.activa].pub.sonido || e.mudo;
  };
  // Si sales de la página se apaga la cámara; al volver se enciende sola.
  let volver = false;
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) { if (e) { volver = true; cerrar(); } }
    else if (volver) { volver = false; if (location.hash === '#escanear') abrir(); }
  });
  window.Escaner = { cerrar, estado: () => e, matriz };
})();
