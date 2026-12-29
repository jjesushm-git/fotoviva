// Pantallas, lista de fotos y avisos.
(function () {
  const $ = (id) => document.getElementById(id);
  const vistas = ['inicio', 'crear', 'editar', 'escanear', 'ajustes'];

  // Aviso con botones. acciones: [[texto, valor, clase]]
  function preguntar(titulo, texto, acciones) {
    const d = $('dlg'); $('dlgT').textContent = titulo; $('dlgP').textContent = texto || ''; $('dlgP').hidden = !texto; $('dlgB').hidden = true;
    return new Promise(ok => {
      const fin = (v) => { d.oncancel = null; if (d.open) d.close(); ok(v); };
      $('dlgA').replaceChildren(...acciones.map(([t, v, c]) => { const b = document.createElement('button'); b.className = 'btn ' + (c || ''); b.textContent = t; b.onclick = () => fin(v); return b; }));
      d.oncancel = (ev) => { ev.preventDefault(); fin(null); };
      if (!d.open) d.showModal();
    });
  }
  function avance(titulo, p) {
    const d = $('dlg'); $('dlgT').textContent = titulo; $('dlgP').hidden = true; $('dlgA').replaceChildren(); $('dlgB').hidden = false; $('dlgB').value = p;
    d.oncancel = (ev) => ev.preventDefault(); if (!d.open) d.showModal();
  }
  const cerrarAviso = () => { if ($('dlg').open) $('dlg').close(); };

  async function pintarLista() {
    const l = await window.Almacen.listar();
    $('lista').replaceChildren(...l.map(p => {
      const a = document.createElement('article'); a.className = 'item';
      const im = document.createElement('img'); im.src = p.mini; im.alt = '';
      const t = document.createElement('div'); const h = document.createElement('h3'); h.textContent = p.nombre;
      const s = document.createElement('label'); s.className = 'interruptor'; const sp = document.createElement('span'); const sw = document.createElement('input');
      sw.type = 'checkbox'; sw.setAttribute('role', 'switch'); sw.checked = p.publicada; const rotulo = () => sp.textContent = sw.checked ? 'Publicada' : 'Sin publicar'; rotulo();
      sw.onchange = async () => { rotulo(); await window.Almacen.publicar(p.id, sw.checked); };
      s.append(sp, sw); t.append(h, s);
      if (p.magica) { const m = document.createElement('p'); m.className = 'nota'; m.textContent = 'Foto mágica'; t.append(m); }
      const c = document.createElement('div'); c.className = 'acc';
      const bot = (txt, fn) => { const b = document.createElement('button'); b.className = 'btn chico'; b.textContent = txt; b.onclick = fn; c.append(b); };
      bot('Editar', () => window.Editor.abrir(p.id));
      if (p.magica) bot('Descargar foto', async () => window.Editor.descargarFoto(p, await window.Almacen.medio(p.id, 'foto')));
      bot('Borrar', async () => {
        if (await preguntar('¿Borrar esta foto?', `Se borran "${p.nombre}" y su video. No se pueden recuperar.`, [['Sí, borrar', true, 'rojo'], ['No', false]])) { await window.Almacen.borrar(p.id); pintarLista(); }
      });
      a.append(im, t, c); return a;
    }));
  }

  function ir() {
    let v = location.hash.slice(1) || 'inicio'; if (!vistas.includes(v)) v = 'inicio';
    if (v === 'editar' && !window.Editor.activo()) { location.replace('#crear'); return; }
    if (v !== 'escanear') window.Escaner.cerrar();
    if (v !== 'editar') window.Editor.salir();
    vistas.forEach(x => $('v-' + x).hidden = x !== v); scrollTo(0, 0);
    if (v === 'crear') pintarLista().catch(fallaGuardar);
    if (v === 'escanear') { $('escError').hidden = true; window.Escaner.portada().catch(fallaGuardar); window.Marca.cargar().catch(() => {}); }
  }
  function fallaGuardar() { preguntar('No pude abrir tus fotos', 'Este navegador no deja guardar. Si estás en modo incógnito, abre la página en una ventana normal.', [['Entendido', true, 'sol']]); }

  $('ajVersion').textContent = `Versión ${window.VERSION_APP.num} · ${window.VERSION_APP.fecha}`;
  $('ajLugar').textContent = 'En este navegador. Nadie más puede ver tus fotos ni tus videos, y no aparecen en otros aparatos.';
  $('nuevaNormal').onclick = () => window.Editor.nueva(false);
  $('nuevaMagica').onclick = () => window.Editor.nueva(true);
  window.UI = { preguntar, avance, cerrarAviso, pintarLista };
  window.addEventListener('hashchange', ir); ir();
})();
