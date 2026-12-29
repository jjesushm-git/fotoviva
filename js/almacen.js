// Dónde se guardan las fotos con video. Hoy: solo en este navegador (IndexedDB "fotoviva-local").
// Para conectar una nube basta con otro objeto que tenga estas mismas funciones.
(function () {
  let dbp = null;
  const abrir = () => dbp || (dbp = new Promise((ok, mal) => {
    const r = indexedDB.open('fotoviva-local', 1);
    r.onupgradeneeded = () => { r.result.createObjectStore('pubs', { keyPath: 'id' }); r.result.createObjectStore('medios'); };
    r.onsuccess = () => ok(r.result);
    r.onerror = () => { dbp = null; mal(r.error); };
  }));
  const tx = async (tiendas, modo, fn) => {
    const db = await abrir();
    return new Promise((ok, mal) => {
      const t = db.transaction(tiendas, modo); const r = fn(t);
      t.oncomplete = () => ok(r && r.result);
      t.onerror = t.onabort = () => mal(t.error);
    });
  };
  const local = {
    modo: 'local',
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
    async urlVideo(id) { return URL.createObjectURL(await local.medio(id, 'video')); }
  };
  window.Almacen = local;
})();
