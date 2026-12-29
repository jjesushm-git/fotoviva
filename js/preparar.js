// Antes de usar un video: acortarlo y bajarle la resolución, todo dentro del celular.
// Convierte con las funciones del propio navegador (WebCodecs) por medio de Mediabunny.
(function () {
  const M = window.Medios; const $ = (id) => document.getElementById(id);
  const NIVELES = [{ p: 1080, bps: 5.5e6 }, { p: 720, bps: 3e6 }, { p: 480, bps: 1.3e6 }];
  const AUDIO = 128e3, CORTO = 30, TOPE = 60, LIGERO = 12e6, MINIMO = .5, UNION = 1.2; // segundos y bytes recomendados
  const lim = (n, a, b) => Math.min(b, Math.max(a, n));
  const mb = (b) => b < 1e6 ? '1 MB' : b < 9.95e6 ? (b / 1e6).toFixed(1) + ' MB' : Math.round(b / 1e6) + ' MB';
  const reloj = (t) => { const d = Math.round(t * 100) / 100; return `${Math.floor(d / 60)}:${(d % 60).toFixed(2).padStart(5, '0')}`; };
  let lib = null;
  const cargar = () => lib || (lib = import('mediabunny').catch(e => { lib = null; throw e; }));

  // ---- Convertir ----
  // o: { ini, fin, w, h, bps, fps } → Blob mp4. avisar(0..1). señal.cancelar() lo detiene.
  async function convertir(archivo, o, avisar, control) {
    const B = await cargar();
    if (!(await B.canEncodeAudio('aac', { bitrate: AUDIO }).catch(() => false))) {
      try { (await import(new URL('vendor/video/mediabunny-aac-encoder.min.js', document.baseURI).href)).registerAacEncoder(); } catch (e) { console.warn('aac', e); }
    }
    const par = (n, m) => Math.max(m, Math.round(n / m) * m); let ultimo;
    // Algunos celulares solo aceptan medidas múltiplos de 16, y otros solo convierten sin su chip de video.
    for (const [mult, hw] of [[2, 'no-preference'], [16, 'no-preference'], [16, 'prefer-software']]) {
      const input = new B.Input({ source: new B.BlobSource(archivo), formats: B.ALL_FORMATS });
      try {
        const output = new B.Output({ format: new B.Mp4OutputFormat({ fastStart: 'in-memory' }), target: new B.BufferTarget() });
        const conv = await B.Conversion.init({
          input, output, tracks: 'primary', showWarnings: false, tags: {}, trim: { start: o.ini, end: o.fin },
          video: { width: par(o.w, mult), height: par(o.h, mult), fit: 'cover', codec: 'avc', bitrate: o.bps, forceTranscode: true, allowTransformationMetadata: false, keyFrameInterval: 1, hardwareAcceleration: hw, ...(o.fps ? { frameRate: o.fps } : {}) },
          audio: { codec: 'aac', bitrate: AUDIO, forceTranscode: true }
        });
        const fuera = conv.discardedTracks.map(d => d.track.type + ':' + d.reason);
        if (!conv.isValid || fuera.some(f => f.startsWith('video'))) { const e = new Error(fuera.join()); e.codigo = 'nopuede'; throw e; }
        control.cancelar = () => { control.cancelado = true; conv.cancel().catch(() => {}); };
        if (control.cancelado) throw new Error('cancelado');
        conv.onProgress = avisar; await conv.execute();
        return { blob: new Blob([output.target.buffer], { type: 'video/mp4' }), sinSonido: fuera.some(f => f.startsWith('audio')) };
      } catch (e) { ultimo = e; if (control.cancelado) throw e; console.warn('convertir', mult, hw, e); avisar(0); }
      finally { try { input.dispose(); } catch (e) { /* ya cerrado */ } }
    }
    throw ultimo;
  }

  // ---- Pantalla ----
  let p = null; // { archivo, dur, w, h, ini, fin, nivel, rec, limite, fijo, listo }

  // Regresa { archivo, desde } o null si cancela. fijo: segundo que no se puede cortar (foto mágica ya impresa).
  async function abrir(archivo, { titulo, limite = 0, fijo = null } = {}) {
    const url = URL.createObjectURL(archivo); const v = $('prVideo');
    let d; try { d = await M.abrirVideo(v, url); } catch (e) { URL.revokeObjectURL(url); throw e; }
    if (!d.dur) d.dur = await duracion(v);
    if (!d.dur) { URL.revokeObjectURL(url); throw new Error('sin duración'); }
    p = { archivo, url, limite, fijo, ...d, corto: Math.min(d.w, d.h), fps: 0, largo: d.dur > TOPE + .5 };
    cargar().then(async B => { // cuadros por segundo del original: a más de 32 se baja a 30
      const yo = p; const i = new B.Input({ source: new B.BlobSource(archivo), formats: B.ALL_FORMATS });
      const t = await i.getPrimaryVideoTrack(); const c = await t.getCodec(), s = await t.computePacketStats(120); i.dispose(); if (p !== yo) return;
      if (s.averagePacketRate > 32) p.fps = 30; if (c !== 'avc') { p.raro = true; pintar(); }
    }).catch(() => {});
    p.niveles = NIVELES.filter(n => n.p < p.corto - 20).map(n => ({ ...n, r: n.p + 'p' }));
    const tope = NIVELES.find(n => n.p <= p.corto + 20) || NIVELES[2];
    if (p.corto <= 1100) p.niveles.unshift({ p: p.corto, bps: tope.bps, r: (Math.abs(p.corto - tope.p) <= 20 ? tope.p : p.corto) + 'p', igual: true });
    p.rec = recomendado(); Object.assign(p, p.rec); p.nivel = p.niveles[0].p; // abre en la mejor (1080p); la recomendada queda a un toque
    $('prTitulo').textContent = titulo || 'Prepara tu video'; $('prAviso').hidden = true; $('prProg').hidden = true; $('prCuerpo').hidden = $('prAcc').hidden = false;
    $('prOriginal').textContent = `Tu video: ${p.w} × ${p.h}, ${reloj(p.dur)}, ${mb(archivo.size)}. El original no se toca.`;
    $('prRes').replaceChildren(...p.niveles.map(n => { const b = document.createElement('button'); b.dataset.p = n.p; b.textContent = n.r; b.append(document.createElement('small')); return b; }));
    $('prep').showModal(); pintar(); v.muted = true; v.currentTime = p.ini; v.play().catch(() => {}); tira();
    return new Promise(ok => { p.listo = ok; });
  }
  // Los videos grabados por el navegador a veces no dicen cuánto duran.
  const duracion = (v) => new Promise(ok => { const t = setTimeout(() => ok(0), 4000); v.ondurationchange = () => { if (isFinite(v.duration)) { clearTimeout(t); v.ondurationchange = null; const d = v.duration; v.currentTime = 0; ok(d); } }; v.currentTime = 1e7; });

  function recomendado() {
    const n = p.niveles.find(x => x.p <= 740) || p.niveles[p.niveles.length - 1];
    let ini = 0, fin = p.dur; if (p.dur > CORTO) { fin = CORTO; if (p.fijo != null && p.fijo > CORTO - 2) { ini = lim(p.fijo - CORTO / 2, 0, p.dur - CORTO); fin = ini + CORTO; } }
    return { ini, fin, nivel: n.p };
  }
  const nivel = () => p.niveles.find(n => n.p === p.nivel);
  const entero = () => p.ini < .05 && p.fin > p.dur - .05;
  // Ya viene bien: no hace falta convertir. (raro: formato que no todos los celulares abren)
  const talCual = (n = nivel()) => !p.raro && entero() && n.igual && (p.archivo.size <= LIGERO || p.archivo.size <= estimado(n) * 1.15) && !(p.limite && p.archivo.size > p.limite);
  function velocidad(n = nivel()) { const suya = p.archivo.size * 8 / p.dur - AUDIO; return Math.round(Math.max(3e5, Math.min(n.bps, suya))); }
  function estimado(n = nivel()) { return (velocidad(n) + AUDIO) * (p.fin - p.ini) / 8; }
  const pesoDe = (n = nivel()) => talCual(n) ? p.archivo.size : estimado(n);

  function pintar() {
    const largo = p.fin - p.ini; const peso = pesoDe(); const pasa = p.limite && peso > p.limite * .97;
    $('prIni').style.left = p.ini / p.dur * 100 + '%'; $('prFin').style.left = p.fin / p.dur * 100 + '%';
    $('prAntes').style.width = p.ini / p.dur * 100 + '%'; $('prDespues').style.left = p.fin / p.dur * 100 + '%';
    for (const [id, t] of [['prIni', p.ini], ['prFin', p.fin]]) { $(id).setAttribute('aria-valuenow', t.toFixed(1)); $(id).setAttribute('aria-valuemax', p.dur.toFixed(1)); $(id).setAttribute('aria-valuetext', reloj(t)); }
    $('prIniT').textContent = reloj(p.ini); $('prFinT').textContent = reloj(p.fin); $('prLargo').textContent = `Dura ${largo.toFixed(1)} s (máximo ${TOPE})`;
    document.querySelectorAll('#prRes button').forEach((b, i) => { b.setAttribute('aria-pressed', +b.dataset.p === p.nivel); b.lastChild.textContent = mb(pesoDe(p.niveles[i])); });
    $('prPeso').textContent = talCual() ? `Pesa ${mb(peso)} y ya está bien así.` : `Va a pesar unos ${mb(peso)}.`;
    $('prCabe').textContent = pasa ? `Pasa del máximo de ${mb(p.limite)}. Acórtalo o baja la resolución.` : peso <= LIGERO ? 'Abre rápido al escanear.' : 'Cabe, pero tarda más en abrir al escanear.';
    $('prCabe').classList.toggle('mal', !!pasa); $('prOk').disabled = !!pasa;
    $('prOk').textContent = 'Usar este video'; $('prRec').hidden = p.nivel === p.rec.nivel; $('prRec').textContent = `Recomendado: ${p.rec.nivel}p`;
    $('prSin').hidden = talCual() || p.largo || (p.limite && p.archivo.size > p.limite); $('prSin').textContent = `Usar original (${mb(p.archivo.size)})`;
  }

  // Cuadritos del video para ubicarse al cortar.
  async function tira() {
    const yo = p; const c = $('prTira'); const n = 8; const r = c.getBoundingClientRect(); const k = Math.min(2, devicePixelRatio || 1); c.width = r.width * k; c.height = r.height * k;
    const x = c.getContext('2d'); x.fillStyle = '#3a2f7a'; x.fillRect(0, 0, c.width, c.height);
    const v = document.createElement('video'); v.muted = true; v.playsInline = true; v.preload = 'auto';
    try {
      await M.abrirVideo(v, yo.url);
      for (let i = 0; i < n && p === yo && !yo.convirtiendo; i++) {
        await M.irA(v, yo.dur * (i + .5) / n); if (p !== yo) break; const w = c.width / n, e = Math.max(w / yo.w, c.height / yo.h);
        x.save(); x.beginPath(); x.rect(i * w, 0, w, c.height); x.clip(); x.drawImage(v, i * w + (w - yo.w * e) / 2, (c.height - yo.h * e) / 2, yo.w * e, yo.h * e); x.restore();
      }
    } catch (e) { /* sin cuadritos también funciona */ }
    v.removeAttribute('src'); v.load();
  }

  // Lo más que puede durar el pedazo.
  const tope = () => p.largo ? TOPE : p.dur;
  function cortar(cual, t) {
    if (p.fijo != null) t = cual === 'prIni' ? Math.max(t, p.fijo + .5 - tope()) : Math.min(t, p.fijo + tope()); // sin soltar el cuadro de la foto
    if (cual === 'prIni') { p.ini = lim(t, 0, p.fin - Math.min(MINIMO, p.dur)); if (p.fijo != null) p.ini = Math.min(p.ini, p.fijo); if (p.fin - p.ini > tope()) p.fin = p.ini + tope(); $('prVideo').currentTime = p.ini; }
    else { p.fin = lim(t, p.ini + Math.min(MINIMO, p.dur), p.dur); if (p.fijo != null) p.fin = Math.min(p.dur, Math.max(p.fin, p.fijo + .5)); if (p.fin - p.ini > tope()) p.ini = p.fin - tope(); $('prVideo').currentTime = Math.max(p.ini, p.fin - .05); }
    pintar();
  }
  for (const id of ['prIni', 'prFin']) {
    const b = $(id); let mueve = false;
    b.addEventListener('pointerdown', ev => { mueve = true; b.setPointerCapture(ev.pointerId); $('prVideo').pause(); ev.preventDefault(); b.focus(); });
    b.addEventListener('pointermove', ev => { if (!mueve || !p) return; const r = $('prCarril').getBoundingClientRect(); cortar(id, (ev.clientX - r.left) / r.width * p.dur); });
    const fin = () => { if (!mueve) return; mueve = false; if (p) verUnion(); };
    b.addEventListener('pointerup', fin); b.addEventListener('pointercancel', fin);
    b.addEventListener('keydown', ev => { const d = { ArrowLeft: -.1, ArrowRight: .1, PageDown: -1, PageUp: 1 }[ev.key]; if (d) { ev.preventDefault(); $('prVideo').pause(); cortar(id, (id === 'prIni' ? p.ini : p.fin) + d); } });
  }
  // Toca desde poco antes del final para ver cómo se une con el principio.
  function verUnion() { const v = $('prVideo'); v.currentTime = Math.max(p.ini, p.fin - UNION); v.play().catch(() => {}); }
  for (const b of document.querySelectorAll('[data-fino]')) b.onclick = () => { const [id, d] = b.dataset.fino.split(' '); cortar(id, (id === 'prIni' ? p.ini : p.fin) + +d); verUnion(); };
  $('prUnion').onclick = () => verUnion();

  // La vista previa se queda dando vueltas dentro de lo elegido.
  (function vueltas() {
    if (p && $('prep').open) { const v = $('prVideo'); if (!v.paused && (v.currentTime >= p.fin - .03 || v.currentTime < p.ini - .3) && !v.seeking) v.currentTime = p.ini; if (v.ended) { v.currentTime = p.ini; v.play().catch(() => {}); } $('prLinea').style.left = lim(v.currentTime / p.dur, 0, 1) * 100 + '%'; }
    requestAnimationFrame(vueltas);
  })();
  $('prVideo').onclick = () => { const v = $('prVideo'); v.paused ? (v.muted = false, v.play().catch(() => {})) : v.pause(); };
  $('prRes').onclick = (ev) => { const b = ev.target.closest('button'); if (b) { p.nivel = +b.dataset.p; pintar(); } };
  $('prRec').onclick = () => { p.nivel = p.rec.nivel; pintar(); if (!$('prOk').disabled) $('prOk').click(); }; // en un toque, con el pedazo ya elegido

  function terminar(r) {
    const yo = p; p = null; const v = $('prVideo'); v.pause(); v.removeAttribute('src'); v.load(); URL.revokeObjectURL(yo.url);
    if (yo.vela) yo.vela.release().catch(() => {}); if ($('prep').open) $('prep').close(); yo.listo(r);
  }
  $('prSin').onclick = () => terminar({ archivo: p.archivo, desde: 0 });
  const cancelar = () => { if (!p) return; if (p.control) { p.control.cancelado = true; if (p.control.cancelar) p.control.cancelar(); } else terminar(null); };
  $('prVolver').onclick = cancelar; $('prParar').onclick = cancelar; $('prep').addEventListener('cancel', ev => { ev.preventDefault(); cancelar(); });

  $('prOk').onclick = async () => {
    const yo = p; if (talCual()) return terminar({ archivo: yo.archivo, desde: 0 });
    $('prVideo').pause(); yo.control = {}; yo.convirtiendo = true; $('prAviso').hidden = true; $('prCuerpo').hidden = $('prAcc').hidden = true; $('prProg').hidden = false;
    const avance = (n) => { $('prBarra').value = n * 100; $('prCiento').textContent = Math.round(n * 100) + ' %'; }; avance(0);
    if (navigator.wakeLock) navigator.wakeLock.request('screen').then(w => { if (p === yo) yo.vela = w; else w.release(); }).catch(() => {});
    const n = nivel(), k = n.igual ? 1 : n.p / yo.corto; const desde = yo.ini; let texto;
    try {
      const o = { ini: yo.ini, fin: yo.fin, w: yo.w * k, h: yo.h * k, bps: velocidad(), fps: yo.fps };
      let r = await convertir(yo.archivo, o, avance, yo.control);
      if (yo.limite && r.blob.size > yo.limite) { // el celular se pasó del peso pedido: una vuelta más, más ligera
        avance(0); r = await convertir(yo.archivo, { ...o, bps: Math.round(o.bps * yo.limite / r.blob.size * .85) }, avance, yo.control);
      }
      const f = new File([r.blob], yo.archivo.name ? yo.archivo.name.replace(/\.[^.]+$/, '') + '.mp4' : 'video.mp4', { type: 'video/mp4' });
      const pr = document.createElement('video'); pr.muted = true; const u = URL.createObjectURL(f); // que de verdad se pueda ver
      let d; try { d = await M.abrirVideo(pr, u); } finally { pr.removeAttribute('src'); pr.load(); URL.revokeObjectURL(u); }
      if (Math.abs(d.dur - (yo.fin - yo.ini)) > 1.5) throw new Error('duración ' + d.dur);
      if (!(yo.limite && f.size > yo.limite)) { yo.control = null; terminar({ archivo: f, desde, sinSonido: r.sinSonido }); return; }
      texto = `Quedó en ${mb(f.size)} y el máximo es ${mb(yo.limite)}. Acórtalo un poco más o baja la resolución.`;
    } catch (e) {
      console.warn('preparar', e);
      if (!yo.control.cancelado) texto = 'Este aparato no pudo convertir ese video. ' + (yo.largo ? `Dura más de ${TOPE} segundos, así que recórtalo con la app de Galería de tu celular y vuelve a elegirlo.` : yo.limite && yo.archivo.size > yo.limite ? 'Recórtalo con la app de Galería de tu celular y vuelve a elegirlo.' : 'Puedes usar el original completo.');
    }
    yo.control = null; yo.convirtiendo = false; if (yo.vela) { yo.vela.release().catch(() => {}); yo.vela = null; }
    $('prProg').hidden = true; $('prCuerpo').hidden = $('prAcc').hidden = false; $('prAviso').textContent = texto || ''; $('prAviso').hidden = !texto; pintar(); $('prVideo').play().catch(() => {});
  };
  window.Preparar = { abrir, convertir };
})();
