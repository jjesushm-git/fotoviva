// Pantallas, cuentas, lista de fotos y avisos.
(function () {
  const $ = (id) => document.getElementById(id); const A = window.Almacen;
  const vistas = ['entrar', 'inicio', 'crear', 'editar', 'escanear', 'ajustes'];
  const SOLO_ADMIN = ['crear', 'editar'];
  let sesion = null, lista = false;
  document.querySelectorAll('[data-nombre]').forEach(n => { n.textContent = document.title; }); // el nombre vive en <title>
  const crea = (t, c, txt) => { const n = document.createElement(t); if (c) n.className = c; if (txt) n.textContent = txt; return n; };

  // Aviso con botones. acciones: [[texto, valor, clase]]
  // foto: dirección de una hoja 2x3 para enseñarla con su orilla punteada.
  function preguntar(titulo, texto, acciones, foto) {
    const d = $('dlg'); $('dlgT').textContent = titulo; $('dlgP').textContent = texto || ''; $('dlgP').hidden = !texto; $('dlgB').hidden = true; $('dlgV').hidden = !foto; if (foto) $('dlgF').src = foto; else $('dlgF').removeAttribute('src');
    return new Promise(ok => {
      const fin = (v) => { d.oncancel = null; if (d.open) d.close(); ok(v); };
      $('dlgA').replaceChildren(...acciones.map(([t, v, c]) => { const b = crea('button', 'btn ' + (c || ''), t); b.onclick = () => fin(v); return b; }));
      d.oncancel = (ev) => { ev.preventDefault(); fin(null); };
      if (!d.open) d.showModal();
    });
  }
  // Aviso con campos. campos: [[rótulo, nombre, tipo, autocomplete]]. guardar(datos) puede fallar: muestra el motivo y deja corregir.
  function pedir(titulo, texto, campos, boton, guardar) {
    const p = preguntar(titulo, texto, []); const d = $('dlg'); const f = crea('form'); const m = crea('p', 'aviso'); m.hidden = true;
    for (const [r, n, t, ac] of campos) { const l = crea('label', 'campo'); l.append(crea('span', '', r)); const i = crea('input'); Object.assign(i, { name: n, type: t, required: true, autocomplete: ac || 'off' }); if (t !== 'email') i.minLength = 6; l.append(i); f.append(l); }
    const b = crea('button', 'btn sol', boton), c = crea('button', 'btn', 'Cancelar'); c.type = 'button'; f.append(m, b, c); $('dlgA').append(f);
    return new Promise(ok => {
      const fin = (v) => { d.oncancel = null; d.close(); ok(v); }; c.onclick = () => fin(false); d.oncancel = (ev) => { ev.preventDefault(); fin(false); };
      f.onsubmit = async (ev) => { ev.preventDefault(); b.disabled = true; m.hidden = true; try { await guardar(Object.fromEntries(new FormData(f))); fin(true); } catch (e) { m.textContent = e.message; m.hidden = false; b.disabled = false; } };
      f.querySelector('input').focus();
    });
  }
  // p: 0 a 100, o null si no se sabe cuánto falta.
  function avance(titulo, p) {
    const d = $('dlg'); $('dlgT').textContent = titulo; $('dlgP').hidden = $('dlgV').hidden = true; $('dlgA').replaceChildren(); $('dlgB').hidden = false; if (p == null) $('dlgB').removeAttribute('value'); else $('dlgB').value = p;
    d.oncancel = (ev) => ev.preventDefault(); if (!d.open) d.showModal();
  }
  const cerrarAviso = () => { if ($('dlg').open) $('dlg').close(); };
  const NOMBRES = { foto: 'la foto', marca: 'lo que busca la cámara', video: 'el video' };
  const subiendo = (k, n) => avance(`Subiendo ${NOMBRES[k]}… (${n < 1e6 ? Math.ceil(n / 1e3) + ' KB' : (n / 1e6).toFixed(1) + ' MB'})`, null);

  async function pintarLista() {
    const l = await A.listar();
    $('lista').replaceChildren(...l.map(p => {
      const a = crea('article', 'item'); const im = crea('img'); im.src = p.mini; im.alt = '';
      const t = crea('div'); const s = crea('label', 'interruptor'); const sp = crea('span'); const sw = crea('input');
      sw.type = 'checkbox'; sw.setAttribute('role', 'switch'); sw.checked = p.publicada; const rotulo = () => sp.textContent = sw.checked ? 'Publicada' : 'Sin publicar'; rotulo();
      sw.onchange = async () => { rotulo(); try { await A.publicar(p.id, sw.checked); } catch (e) { sw.checked = !sw.checked; rotulo(); preguntar('No se pudo cambiar', 'Revisa tu internet y vuelve a intentar.', [['Entendido', true, 'sol']]); } };
      s.append(sp, sw); t.append(crea('h3', '', p.nombre), s); if (p.magica) t.append(crea('p', 'nota', 'Foto mágica'));
      const c = crea('div', 'acc');
      const bot = (txt, fn) => { const b = crea('button', 'btn chico', txt); b.onclick = async () => { b.disabled = true; try { await fn(); } catch (e) { console.warn(e); cerrarAviso(); preguntar('No se pudo', 'Revisa tu internet y vuelve a intentar.', [['Entendido', true, 'sol']]); } b.disabled = false; }; c.append(b); };
      bot('Editar', async () => { if (A.modo === 'nube') avance('Abriendo…', null); await window.Editor.abrir(p.id); if (A.modo === 'nube') cerrarAviso(); });
      bot('Descargar foto', async () => window.Editor.descargarFoto(p, await A.medio(p.id, 'foto')));
      bot('Borrar', async () => {
        if (await preguntar('¿Borrar esta fotiki?', `Se borran "${p.nombre}" y su video. No se pueden recuperar.`, [['Sí, borrar', true, 'rojo'], ['No', false]])) { await A.borrar(p.id); await pintarLista(); }
      });
      a.append(im, t, c); return a;
    }));
    if (A.porSubir) { const f = await A.porSubir(); $('porSubir').hidden = !f.length; $('porSubirT').textContent = f.length === 1 ? 'Tienes 1 fotiki guardada solo en este celular.' : `Tienes ${f.length} fotikis guardadas solo en este celular.`; }
  }
  const medir = async (b) => { const v = document.createElement('video'), u = URL.createObjectURL(b); v.muted = true; try { return await window.Medios.abrirVideo(v, u); } finally { v.removeAttribute('src'); v.load(); URL.revokeObjectURL(u); } };
  $('porSubirB').onclick = async () => {
    const f = await A.porSubir(); const mal = [];
    for (const p of f) { try {
      let listo; const v = await A.videoLocal(p.id);
      if (v && v.size > A.limite) { // no cabe: se acorta o se ajusta aquí mismo
        cerrarAviso(); const r = await window.Preparar.abrir(v, { titulo: p.nombre, limite: A.limite, fijo: p.magica ? p.inicio || 0 : null });
        if (!r) { mal.push(`"${p.nombre}"`); continue; }
        listo = { video: r.archivo, cambios: { video: await medir(r.archivo), inicio: Math.max(0, (p.inicio || 0) - r.desde) } };
      }
      await A.subirLocal(p, subiendo, listo);
    } catch (e) { console.warn('subir', e); mal.push(`"${p.nombre}"` + (e.codigo === 'grande' ? ' (su video pasa de 50 MB)' : '')); } }
    await pintarLista().catch(() => {});
    preguntar(mal.length ? 'Faltaron algunas' : 'Ya están en la nube', mal.length ? `No se pudieron subir ${mal.join(', ')}. Siguen guardadas en este celular.` : 'Ahora también se pueden escanear desde otros celulares.', [['Entendido', true, 'sol']]);
  };

  // ---- Usuarios (solo admin, con nube) ----
  async function pintarUsuarios() {
    $('ajUsuarios').hidden = !(A.modo === 'nube' && sesion.rol === 'admin'); if ($('ajUsuarios').hidden) return;
    try {
      const { cuentas } = await A.cuentas('listar');
      $('usuarios').replaceChildren(...cuentas.map(u => {
        const n = crea('article', 'item cuenta'); n.append(crea('h3', '', u.email), crea('p', 'nota', u.rol === 'admin' ? 'Admin: crea y publica' : 'Usuario: escanea y ve'));
        const b = crea('button', 'btn chico', 'Cambiar contraseña');
        b.onclick = () => pedir('Cambiar contraseña', u.email, [['Contraseña nueva', 'clave', 'text']], 'Guardar', d => A.cuentas('clave', { id: u.id, clave: d.clave }));
        n.append(b); return n;
      })); $('usuariosE').hidden = true;
    } catch (e) { $('usuariosE').textContent = e.message; $('usuariosE').hidden = false; }
  }
  $('usuarioNuevo').onclick = async () => {
    if (await pedir('Agregar usuario', 'Podrá escanear y ver los videos publicados. Pásale tú su correo y contraseña.', [['Correo', 'email', 'email'], ['Contraseña', 'clave', 'text']], 'Agregar', d => A.cuentas('crear', d))) pintarUsuarios();
  };

  // ---- Entrar y salir ----
  function motivo(e) {
    const c = e.codigo || '', m = e.message || '';
    if (/invalid_credentials/.test(c) || /invalid login/i.test(m)) return 'El correo o la contraseña no coinciden.';
    if (/email_not_confirmed/.test(c)) return 'Falta confirmar tu correo. Abre el mensaje que te llegó.';
    if (/rate|over_/i.test(c)) return 'Se hicieron muchos intentos. Espera un rato y vuelve a intentar.';
    if (/already|exists/i.test(c + m)) return 'Ese correo ya tiene cuenta. Entra con tu contraseña.';
    if (/not_authorized/.test(c)) return 'Pide al administrador que te agregue.';
    return 'No pude conectar. Revisa tu internet y vuelve a intentar.';
  }
  const decirEntrar = (t, bien) => { $('enAviso').textContent = t; $('enAviso').hidden = !t; $('enAviso').classList.toggle('bien', !!bien); };
  $('enForma').onsubmit = async (ev) => {
    ev.preventDefault(); $('enBoton').disabled = true; decirEntrar('');
    try { await A.entrar($('enCorreo').value.trim(), $('enClave').value); sesion = await A.sesion(); $('enClave').value = ''; ir(); } catch (e) { decirEntrar(motivo(e)); }
    $('enBoton').disabled = false;
  };
  $('enOlvide').onclick = async () => {
    const c = $('enCorreo').value.trim(); if (!c) return decirEntrar('Escribe tu correo arriba y vuelve a tocar aquí.');
    try { await A.recuperar(c); } catch (e) { if (!/not_authorized/.test(e.codigo)) return decirEntrar(motivo(e)); }
    decirEntrar('Si no te llega un correo en unos minutos, pide al administrador una contraseña nueva.', true);
  };
  $('enCrear').onclick = async () => {
    if (!$('enForma').reportValidity()) return;
    try { if (await A.registrar($('enCorreo').value.trim(), $('enClave').value)) { sesion = await A.sesion(); ir(); } else decirEntrar('Te mandé un correo. Ábrelo para confirmar tu cuenta y luego entra aquí.', true); } catch (e) { decirEntrar(motivo(e)); }
  };
  $('ajSalir').onclick = async () => { await A.salir(); sesion = null; location.hash = '#inicio'; ir(); };

  function ir() {
    let v = location.hash.slice(1) || 'inicio'; if (!vistas.includes(v) || v === 'entrar') v = 'inicio';
    if (!lista) return;
    if (!sesion) v = 'entrar';
    else if (sesion.rol !== 'admin' && SOLO_ADMIN.includes(v)) v = 'inicio';
    if (v === 'editar' && !window.Editor.activo()) { location.replace('#crear'); return; }
    if (v !== 'escanear') window.Escaner.cerrar();
    if (v !== 'editar') window.Editor.salir();
    document.body.classList.toggle('admin', !!sesion && sesion.rol === 'admin');
    vistas.forEach(x => $('v-' + x).hidden = x !== v); scrollTo(0, 0);
    if (v === 'crear') pintarLista().catch(fallaGuardar);
    if (v === 'escanear') { $('escError').hidden = true; window.Marca.cargar().catch(() => {}); }
    if (v === 'ajustes') { $('ajCuenta').hidden = A.modo !== 'nube'; if (A.modo === 'nube') $('ajCorreo').textContent = `${sesion.email} · ${sesion.rol === 'admin' ? 'Admin' : 'Usuario'}`; pintarUsuarios(); }
  }
  function fallaGuardar(e) {
    console.warn(e); if (A.modo === 'nube') return preguntar('No pude abrir las fotikis', 'Revisa tu internet y vuelve a intentar.', [['Entendido', true, 'sol']]);
    preguntar('No pude abrir tus fotikis', 'Este navegador no deja guardar. Si estás en modo incógnito, abre la página en una ventana normal.', [['Entendido', true, 'sol']]);
  }

  $('ajVersion').textContent = `Versión ${window.VERSION_APP.num} · ${window.VERSION_APP.fecha}`;
  $('notaLugar').hidden = A.modo === 'nube'; $('enCrear').hidden = !A.registro;
  $('ajLugar').textContent = A.modo === 'nube' ? 'En la nube. Solo quienes tienen cuenta pueden escanear y ver lo publicado.' : 'En este navegador. Nadie más puede ver tus fotikis, y no aparecen en otros aparatos.';
  $('nuevaNormal').onclick = () => window.Editor.nueva(false);
  $('nuevaMagica').onclick = () => window.Editor.nueva(true);
  window.UI = { preguntar, avance, cerrarAviso, pintarLista, subiendo };
  window.addEventListener('hashchange', ir);
  if (A.alCambiar) A.alCambiar(async (ev) => {
    if (ev === 'SIGNED_OUT' && sesion) { sesion = null; ir(); }
    if (ev === 'PASSWORD_RECOVERY') { await pedir('Contraseña nueva', '', [['Contraseña nueva', 'clave', 'password', 'new-password']], 'Guardar', async d => { try { await A.nuevaClave(d.clave); } catch (e) { throw new Error(motivo(e)); } }); }
  });
  (async () => { try { sesion = await A.sesion(); } catch (e) { console.warn('sesión', e); decirEntrar('No pude conectar. Revisa tu internet y recarga la página.'); } lista = true; ir(); })();
})();
