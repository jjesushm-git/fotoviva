// Dónde se guardan las fotos con video.
// Sin nube configurada (js/config.js): solo en este navegador. Con nube: en Supabase, con cuentas y roles.
// Las dos opciones tienen las mismas funciones, así que el resto de la app no cambia.
(function () {
  function base(nombre, tiendas) {
    let dbp = null;
    const abrir = () => dbp || (dbp = new Promise((ok, mal) => {
      const r = indexedDB.open(nombre, 1);
      r.onupgradeneeded = () => tiendas.forEach(([n, o]) => r.result.createObjectStore(n, o));
      r.onsuccess = () => ok(r.result);
      r.onerror = () => { dbp = null; mal(r.error); };
    }));
    return async (que, modo, fn) => {
      const db = await abrir();
      return new Promise((ok, mal) => {
        const t = db.transaction(que, modo); const r = fn(t);
        t.oncomplete = () => ok(r && r.result);
        t.onerror = t.onabort = () => mal(t.error);
      });
    };
  }

  // ---------------- Solo este navegador ----------------
  const tx = base('fotoviva-local', [['pubs', { keyPath: 'id' }], ['medios']]);
  const local = {
    modo: 'local',
    limite: 0,
    async sesion() { return { rol: 'admin' }; },
    async listar() {
      const l = await tx('pubs', 'readonly', t => t.objectStore('pubs').getAll());
      return (l || []).sort((a, b) => b.actualizado.localeCompare(a.actualizado));
    },
    cargar: (id) => tx('pubs', 'readonly', t => t.objectStore('pubs').get(id)),
    medio: (id, tipo) => tx('medios', 'readonly', t => t.objectStore('medios').get(id + '/' + tipo)),
    // medios: { foto: Blob, video: Blob, marca: Uint8Array } (solo los que cambiaron). Todo o nada.
    async guardar(pub, medios) {
      if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
      pub.actualizado = new Date().toISOString();
      await tx(['pubs', 'medios'], 'readwrite', t => {
        for (const [k, v] of Object.entries(medios || {})) t.objectStore('medios').put(v, pub.id + '/' + k);
        t.objectStore('pubs').put(pub);
      });
      return pub;
    },
    async publicar(id, si) {
      const p = await local.cargar(id); p.publicada = si;
      await tx('pubs', 'readwrite', t => t.objectStore('pubs').put(p)); return p;
    },
    borrar: (id) => tx(['pubs', 'medios'], 'readwrite', t => {
      t.objectStore('pubs').delete(id);
      t.objectStore('medios').delete(IDBKeyRange.bound(id + '/', id + '/\uffff'));
    }),
    // Para el escáner: lo publicado con su "marca" (lo que la cámara busca).
    async publicadas() {
      const l = (await local.listar()).filter(p => p.publicada); const r = [];
      for (const pub of l) { const marca = await local.medio(pub.id, 'marca'); if (marca) r.push({ pub, marca }); }
      return r;
    },
    async urlVideo(id) { return URL.createObjectURL(await local.medio(id, 'video')); },
    async adelantar() {}
  };

  // ---------------- Nube (Supabase) ----------------
  function nube(cfg) {
    const sb = window.supabase.createClient(cfg.url, cfg.llave);
    const TIPOS = { foto: 'image/jpeg', marca: 'application/octet-stream' };
    const ADELANTO = { fotos: 3, peso: 40e6 }; // lo más que se baja por adelantado, y solo con Wi-Fi
    const caja = () => sb.storage.from('fotoviva');
    const err = (e) => { if (e) { const x = new Error(e.message || String(e)); x.codigo = e.code || e.name; throw x; } };
    // Copias en este aparato, para no volver a bajar lo mismo (cada archivo nuevo lleva otro nombre).
    const cx = base('fotoviva-copias', [['a']]);
    let lleno = false; // sin espacio para guardar copias: ya no se adelanta nada
    const copia = {
      dame: (r) => cx('a', 'readonly', t => t.objectStore('a').get(r)).catch(() => null),
      // Si ya no hay espacio, quita los otros videos guardados y vuelve a intentar; si ni así, el video se ve igual pero no se guarda.
      guarda: async (r, b) => {
        const pon = () => cx('a', 'readwrite', t => { t.objectStore('a').put(b, r); });
        try { await pon(); } catch (e) {
          await cx('a', 'readwrite', t => { const s = t.objectStore('a'); s.getAllKeys().onsuccess = (x) => x.target.result.forEach(k => /\/video/.test(k) && s.delete(k)); }).catch(() => {});
          await pon().catch((x) => { lleno = true; console.warn('copia', x); });
        }
      },
      limpia: (vivas) => cx('a', 'readwrite', t => { const s = t.objectStore('a'); s.getAllKeys().onsuccess = (e) => e.target.result.forEach(k => vivas.has(k) || s.delete(k)); }).catch(() => {})
    };
    const aPub = (f) => ({ ...f.datos, id: f.id, nombre: f.nombre, mini: f.mini, publicada: f.publicada, creado: f.creado, actualizado: f.actualizado });
    const conocidas = new Map();
    const traer = async (consulta) => { const { data, error } = await consulta; err(error); const l = data.map(aPub); l.forEach(p => conocidas.set(p.id, p)); return l; };
    const ruta = (p, tipo) => p.id + '/' + p.archivos[tipo];
    async function bajar(r) {
      const c = await copia.dame(r); if (c) return c;
      const { data, error } = await caja().download(r); err(error); copia.guarda(r, data); return data;
    }
    // Baja un archivo completo y avisa cuánto lleva (0 a 1). Si se corta el internet, sigue donde se quedó.
    async function bajarTodo(r, total, avisar) {
      let trozos = [], n = 0, fallas = 0, tipo = 'video/mp4';
      for (;;) {
        const antes = n;
        try {
          const { data, error } = await caja().createSignedUrl(r, 3600); err(error);
          const res = await fetch(data.signedUrl, n ? { headers: { Range: `bytes=${n}-` } } : {});
          if (!res.ok) throw new Error('bajar ' + res.status);
          if (n && res.status !== 206) { trozos = []; n = 0; }
          tipo = res.headers.get('content-type') || tipo; if (!total) total = n + (+res.headers.get('content-length') || 0);
          const lector = res.body.getReader();
          for (;;) { const { done, value } = await lector.read(); if (done) break; trozos.push(value); n += value.length; if (total) avisar(Math.min(1, n / total)); }
          if (total && n < total) throw new Error('incompleto');
          return new Blob(trozos, { type: tipo });
        } catch (e) {
          fallas = n > antes ? 1 : fallas + 1; if (fallas > 3) throw e;
          if (fallas === 3) { trozos = []; n = 0; } // último intento, desde cero
          await new Promise(ok => setTimeout(ok, 700 * 2 ** fallas));
        }
      }
    }
    const enCamino = new Map(); // descargas que ya van, para no pedir dos veces el mismo video
    function traerVideo(p, avisar) {
      const r = ruta(p, 'video'); let b = enCamino.get(r);
      if (!b) {
        b = { oyen: new Set(), n: 0 }; enCamino.set(r, b);
        b.promesa = (async () => {
          const c = await copia.dame(r); if (c) return c;
          const d = await bajarTodo(r, p.pesoVideo, x => { b.n = x; b.oyen.forEach(f => f(x)); });
          copia.guarda(r, d); return d;
        })().finally(() => enCamino.delete(r));
      }
      if (avisar) { b.oyen.add(avisar); if (b.n) avisar(b.n); }
      return b.promesa;
    }
    const yo = {
      modo: 'nube',
      limite: 50e6,
      registro: !!cfg.registro, // solo para crear la primera cuenta en un proyecto nuevo
      async sesion() {
        const { data } = await sb.auth.getSession(); if (!data.session) return null;
        const u = data.session.user; const r = await sb.from('perfiles').select('rol').eq('id', u.id).maybeSingle(); err(r.error);
        return { id: u.id, email: u.email, rol: r.data && r.data.rol === 'admin' ? 'admin' : 'usuario' };
      },
      async entrar(email, clave) { const { error } = await sb.auth.signInWithPassword({ email, password: clave }); err(error); },
      async registrar(email, clave) { const { data, error } = await sb.auth.signUp({ email, password: clave, options: { emailRedirectTo: location.origin + location.pathname } }); err(error); return !!data.session; },
      async recuperar(email) { const { error } = await sb.auth.resetPasswordForEmail(email, { redirectTo: location.origin + location.pathname }); err(error); },
      async nuevaClave(clave) { const { error } = await sb.auth.updateUser({ password: clave }); err(error); },
      alCambiar(fn) { sb.auth.onAuthStateChange((ev) => setTimeout(() => fn(ev), 0)); },
      async salir() { await sb.auth.signOut({ scope: 'local' }); await copia.limpia(new Set()); conocidas.clear(); },
      async cuentas(accion, datos) {
        const { data, error } = await sb.functions.invoke('fotoviva-cuentas', { body: { accion, ...datos } });
        if (error) { let m = ''; try { m = (await error.context.json()).error; } catch (e) { /* sin detalle */ } throw new Error(m || 'No se pudo. Revisa tu internet y vuelve a intentar.'); }
        return data;
      },
      listar: () => traer(sb.from('fotoviva').select('*').order('actualizado', { ascending: false })),
      async cargar(id) { return (await traer(sb.from('fotoviva').select('*').eq('id', id)))[0]; },
      async medio(id, tipo) {
        const b = await bajar(ruta(conocidas.get(id) || await yo.cargar(id), tipo));
        return tipo === 'marca' ? new Uint8Array(await b.arrayBuffer()) : b;
      },
      // Primero sube los archivos nuevos con otro nombre, luego cambia la ficha y al final quita los viejos:
      // si algo falla a la mitad, lo que ya estaba publicado sigue completo.
      async guardar(pub, medios, paso) {
        const antes = { ...(pub.archivos || {}) }, archivos = { ...antes }, subidos = []; const sello = Date.now().toString(36);
        try {
          for (const [k, v] of Object.entries(medios || {})) {
            const b = v instanceof Blob ? v : new Blob([v], { type: TIPOS[k] });
            if (paso) paso(k, b.size);
            const n = k + '-' + sello; const { error } = await caja().upload(pub.id + '/' + n, b, { contentType: TIPOS[k] || b.type || 'video/mp4', cacheControl: '31536000' });
            err(error); subidos.push(pub.id + '/' + n); archivos[k] = n;
          }
          const { id, nombre, mini, publicada, creado, actualizado, ...datos } = pub; datos.archivos = archivos; datos.pesoVideo = medios && medios.video ? medios.video.size : pub.pesoVideo;
          const fila = { id, nombre, mini, publicada, creado, actualizado: new Date().toISOString(), datos };
          const { error } = await sb.from('fotoviva').upsert(fila); err(error);
          pub.archivos = archivos; pub.pesoVideo = datos.pesoVideo; pub.actualizado = fila.actualizado; conocidas.set(id, pub);
        } catch (e) { if (subidos.length) await caja().remove(subidos).catch(() => {}); throw e; }
        const viejos = Object.keys(medios || {}).filter(k => antes[k]).map(k => pub.id + '/' + antes[k]);
        if (viejos.length) await caja().remove(viejos).catch(() => {});
        return pub;
      },
      async publicar(id, si) { const { data, error } = await sb.from('fotoviva').update({ publicada: si }).eq('id', id).select('id'); err(error); if (!data.length) throw new Error('permiso'); },
      async borrar(id) {
        const { data, error: e1 } = await caja().list(id); err(e1);
        const { error } = await sb.from('fotoviva').delete().eq('id', id); err(error);
        if (data && data.length) await caja().remove(data.map(a => id + '/' + a.name)); conocidas.delete(id);
      },
      async publicadas() {
        const l = await traer(sb.from('fotoviva').select('*').eq('publicada', true).order('actualizado', { ascending: false }));
        copia.limpia(new Set(l.flatMap(p => Object.keys(p.archivos).map(k => ruta(p, k)))));
        const r = await Promise.all(l.map(async pub => { try { return { pub, marca: await yo.medio(pub.id, 'marca') }; } catch (e) { console.warn('marca', e); return null; } }));
        const bien = r.filter(Boolean); if (l.length && !bien.length) throw new Error('marcas'); // hay fotos, pero no bajaron
        return bien;
      },
      // Siempre completo antes de tocarlo, para que corra sin cortes. avisar(0..1) dice cuánto lleva.
      async urlVideo(id, avisar) {
        return URL.createObjectURL(await traerVideo(conocidas.get(id), avisar));
      },
      // Con Wi-Fi va bajando de una vez los videos más nuevos. Con datos del celular solo se baja el que se escanea.
      async adelantar(pubs, sigue) {
        const c = navigator.connection; if (!c || c.saveData || lleno || !['wifi', 'ethernet'].includes(c.type)) return;
        let resto = ADELANTO.peso;
        for (const p of pubs.slice(0, ADELANTO.fotos)) {
          if (!p.pesoVideo || p.pesoVideo > resto || await copia.dame(ruta(p, 'video'))) continue;
          while (enCamino.size) await Promise.allSettled([...enCamino.values()].map(b => b.promesa)); // primero lo que se está escaneando
          if (!sigue() || lleno) return;
          if (await copia.dame(ruta(p, 'video'))) continue; // acaba de llegar por el escáner
          resto -= p.pesoVideo; await traerVideo(p).catch(() => {});
        }
      },
      videoLocal: (id) => local.medio(id, 'video'),
      // Lo que se creó antes solo en este celular y todavía no está en la nube.
      async porSubir() { const ya = new Set((await yo.listar()).map(p => p.id)); return (await local.listar().catch(() => [])).filter(p => !p.enNube && !ya.has(p.id)); },
      async subirLocal(p, paso, listo) { // listo: { video, cambios } si hubo que acortarlo
        const m = {}; for (const k of ['foto', 'video', 'marca']) { m[k] = await local.medio(p.id, k); if (!m[k]) throw new Error('falta ' + k); }
        if (listo) m.video = listo.video;
        if (m.video.size > yo.limite) { const x = new Error('grande'); x.codigo = 'grande'; throw x; }
        await yo.guardar({ ...p, ...(listo ? listo.cambios : {}) }, m, paso); await local.guardar({ ...p, enNube: true }, {}); // la copia del celular se queda
      }
    };
    return yo;
  }
  const cfg = window.CONFIG_NUBE || {};
  window.Almacen = cfg.url && cfg.llave && window.supabase ? nube(cfg) : local;
})();
