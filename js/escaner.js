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
      const cam = $('escCamara'); cam.srcObject = flujo; await cam.play(); enfocar(flujo);
      decir('Preparando el escáner…');
      // Sin fotos publicadas la cámara abre igual; simplemente no encuentra nada.
      const lista = await window.Almacen.publicadas();
      const { Controller } = lista.length ? await lib : {};
      const marcas = lista.length ? await window.Marca.juntar(lista.map(l => l.marca)) : null;
      if (mio !== pase) return soltar(flujo);
      e = { flujo, cam, vid, lista, marcas, Controller, ctl: null, activa: -1, cargada: -1, objetivo: null, perdidaEn: 0, urls: {}, bajando: {}, avances: {}, turno: 0, mudo: false, medidas: {}, fotos: {}, firme: -1, malos: 0, modo: '' };
      $('escPlano').hidden = true; prepararControl();
      cam.onresize = () => { if (e) prepararControl(); };
      window.addEventListener('resize', recalcular);
      if (navigator.wakeLock) navigator.wakeLock.request('screen').then(w => { if (e && mio === pase) e.vela = w; else w.release(); }).catch(() => {});
      decir('Apunta a una foto');
      const yo = e; window.Almacen.adelantar(lista.map(l => l.pub), () => e === yo).catch(() => {});
    } catch (err) {
      if (flujo) soltar(flujo);
      if (mio !== pase) return;
      console.warn('escáner', err); cerrar();
      $('escError').textContent = mensajeCamara(err); $('escError').hidden = false;
    }
  }
  // Que la cámara enfoque sola todo el tiempo, también de cerca.
  function enfocar(f) { try { const t = f.getVideoTracks()[0], c = t.getCapabilities ? t.getCapabilities() : {}; if (c.focusMode && c.focusMode.includes('continuous')) t.applyConstraints({ advanced: [{ focusMode: 'continuous' }] }).catch(() => {}); } catch (x) { /* así como está */ } }
  const soltar = (f) => f.getTracks().forEach(t => t.stop());

  // Crea (o rehace, si el celular se giró) el buscador para el tamaño actual de la cámara.
  function prepararControl() {
    if (!e.lista.length) return;
    const { cam } = e; const vw = cam.videoWidth, vh = cam.videoHeight; if (!vw) return;
    const k = Math.min(1, CORTO / Math.min(vw, vh)); const W = Math.round(vw * k), H = Math.round(vh * k);
    if (e.ctl && e.W === W && e.H === H) return;
    if (e.ctl) { e.ctl.dispose(); e.firme = -1; e.q = e.vel = null; perder(); }
    e.W = W; e.H = H;
    const c = document.createElement('canvas'); c.width = W; c.height = H; c.getContext('2d').drawImage(cam, 0, 0, W, H);
    const ctl = new e.Controller({ inputWidth: W, inputHeight: H, maxTrack: 1 });
    e.ctl = ctl; e.lienzo = c;
    const { dimensions, trackingDataList } = ctl.addImageTargetsFromBuffer(e.marcas); e.dims = dimensions; e.grises = trackingDataList.map(l => l[0]);
    e.proy = ctl.getProjectionMatrix(); medirLienzo(1); recalcular();
    ctl.dummyRun(c); buscar(ctl);
    const yo = e; let i = 0; (function alista() { if (e !== yo || i >= Math.min(12, e.grises.length)) return; plantilla(i++); setTimeout(alista, 60); })();
  }
  const plantilla = (i) => e.fotos[i] || (e.fotos[i] = window.Firme.preparar(e.grises[i]));
  // Lienzo donde se alinea la foto; en celulares lentos se hace más chico.
  function medirLienzo(k) {
    const c = document.createElement('canvas'); c.width = Math.round(e.W * k); c.height = Math.round(e.H * k);
    const r = e.fino ? k / e.fino.k : 1; for (const l of ['q', 'vel']) if (e[l]) e[l] = e[l].map(p => [p[0] * r, p[1] * r]);
    e.fino = { k, c, x: c.getContext('2d', { willReadFrequently: true }), cd: null }; e.lentos = [];
  }
  const aLienzo = (q, k) => q.map(p => [p[0] * k, p[1] * k]);

  // 1) MindAR busca la foto. En cuanto la encuentra y la alineación fina la confirma, MindAR descansa.
  async function buscar(ctl) {
    const yo = e; const vale = () => e === yo && e.ctl === ctl; const x = e.lienzo.getContext('2d'); const todas = e.lista.map((_, i) => i);
    let mv = null, i = -1, vistos = 0, fallas = 0; e.modo = 'buscar';
    while (vale()) {
      try {
        x.drawImage(e.cam, 0, 0, e.W, e.H); const entrada = ctl.inputLoader.loadInput(e.lienzo);
        try {
          if (!mv) { const r = await ctl._detectAndMatch(entrada, todas); if (r.targetIndex !== -1) { mv = r.modelViewTransform; i = r.targetIndex; } }
          if (mv && vale()) mv = await ctl._trackAndUpdate(entrada, mv, i);
        } finally { entrada.dispose(); }
        if (!vale()) return;
        if (mv) {
          const mundo = ctl.getWorldMatrix(mv, i), [w, h] = e.dims[i]; const q = [[0, h], [w, h], [w, 0], [0, 0]].map(([a, b]) => proyectar(mundo, e.proy, a, b, e.W, e.H));
          vistos++; fallas = 0;
          if (sujetar(i, q)) return;
          if (vistos > 2) { e.modo = 'mindar'; colocar(i, q, 3); } // si no se pudo afinar, al menos se ve como antes
        } else { vistos = 0; if (e.activa >= 0 && ++fallas > 4) { perder(); fallas = 0; } if (e.activa < 0) e.modo = 'buscar'; }
      } catch (er) { if (!vale()) return; console.warn('buscar', er); mv = null; }
      await new Promise(requestAnimationFrame);
    }
  }
  const BIEN = .35; // parte de la foto visible que debe coincidir para seguirla
  // Confirma lo que encontró MindAR en el mismo cuadro, y si coincide empieza a seguirla.
  function sujetar(i, q) {
    const f = e.fino; f.x.drawImage(e.lienzo, 0, 0, f.c.width, f.c.height);
    f.cd = window.Firme.cuadro(f.x.getImageData(0, 0, f.c.width, f.c.height).data, f.c.width, f.c.height, f.cd);
    const r = window.Firme.alinear(plantilla(i), f.cd, aLienzo(q, f.k), 6); if (!r || r.bien < .5 || r.parecido < .4) return false;
    if (e.activa !== i) perder();
    e.q = r.q; e.vel = null; e.malos = 0; e.bueno = r.bien; e.firme = i; e.modo = 'firme'; seguir(e.ctl, true); return true;
  }
  // 2) La alineación fina sigue la foto en cada cuadro de la cámara, y el video se mueve en ese mismo instante.
  function seguir(ctl, ya) {
    const yo = e, { cam } = e; let antes = -1;
    const cita = () => cam.requestVideoFrameCallback ? cam.requestVideoFrameCallback(paso) : requestAnimationFrame(paso);
    const paso = () => {
      if (e !== yo || e.ctl !== ctl || e.firme < 0) return;
      if (!cam.requestVideoFrameCallback) { if (cam.currentTime === antes) return cita(); antes = cam.currentTime; }
      const t0 = performance.now(); const f = e.fino, F = window.Firme, w = f.c.width, h = f.c.height;
      f.x.drawImage(cam, 0, 0, w, h); f.cd = F.cuadro(f.x.getImageData(0, 0, w, h).data, w, h, f.cd);
      const foto = plantilla(e.firme); const q0 = e.vel ? e.q.map((p, k) => [p[0] + e.vel[k][0] * .7, p[1] + e.vel[k][1] * .7]) : e.q;
      let r = F.alinear(foto, f.cd, q0, 0); // casi siempre basta con lo rápido
      if (!r || r.bien < Math.min(.8, e.bueno - .12)) { for (const [q, lejos] of [[q0, 6], [e.q, 8]]) { const o = F.alinear(foto, f.cd, q, lejos); if (o && (!r || o.bien > r.bien)) r = o; if (r && r.bien > .6) break; } }
      if (r && r.bien >= BIEN) {
        e.vel = e.malos ? null : r.q.map((p, k) => [p[0] - e.q[k][0], p[1] - e.q[k][1]]); e.q = r.q; e.malos = 0; e.bueno += (r.bien - e.bueno) * .2;
        colocar(e.firme, aLienzo(r.q, 1 / f.k), .8);
      } else if (++e.malos > 4) { e.firme = -1; perder(); buscar(ctl); return; }
      const ms = performance.now() - t0; e.medidas.ms = ms; e.lentos.push(ms);
      if (e.lentos.length >= 25) { const m = e.lentos.sort((a, b) => a - b)[12]; if (m > 15 && f.k > .55) medirLienzo(f.k * .75); else e.lentos = []; }
      cita();
    };
    if (ya) paso(); else cita();
  }
  // Cómo se ve la cámara en pantalla (llena todo y recorta lo que sobra).
  function recalcular() {
    if (!e || !e.W) return;
    const r = $('escVista').getBoundingClientRect(); const s = Math.max(r.width / e.W, r.height / e.H);
    e.vista = { s, x: (r.width - e.W * s) / 2, y: (r.height - e.H * s) / 2 }; pintar();
  }

  // Pone el video en las cuatro esquinas de la foto (en pixeles del cuadro analizado).
  function colocar(i, q, quieto) {
    if (e.activa !== i) empezar(i);
    e.objetivo = q; e.actual = window.Firme.suavizar(e.actual, q, e.W, e.H, quieto); pintar();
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
    if (!e.actual || !e.vista || !e.plano) return;
    const { s, x, y } = e.vista; const t = matriz(e.plano.ancho, e.plano.alto, e.actual.map(p => [p[0] * s + x, p[1] * s + y])); const pl = $('escPlano');
    if (t && t.every(isFinite)) { pl.style.transform = `matrix3d(${t.map(n => +n.toPrecision(10)).join(',')})`; pl.hidden = false; }
  }

  function cerrar() {
    pase++;
    if (e) {
      if (e.ctl) e.ctl.dispose();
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
