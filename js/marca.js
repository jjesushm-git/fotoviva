// Convierte una foto en lo que la cámara puede reconocer, y junta varias en una sola lista.
(function () {
  const LADO = 560; // tamaño al que se estudia la foto
  let lib = null;
  const cargar = () => lib || (lib = import(new URL('vendor/mindar-image.prod.js', document.baseURI).href).catch(e => { lib = null; throw e; }));

  async function crear(blob, avance) {
    const { Compiler } = await cargar();
    const im = await window.Medios.imagen(blob);
    const k = Math.max(LADO / Math.max(im.naturalWidth, im.naturalHeight), 130 / Math.min(im.naturalWidth, im.naturalHeight));
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(im.naturalWidth * k)); c.height = Math.max(1, Math.round(im.naturalHeight * k));
    c.getContext('2d').drawImage(im, 0, 0, c.width, c.height);
    const comp = new Compiler();
    const d = await comp.compileImageTargets([c], p => avance && avance(Math.min(99, Math.round(p))));
    const seguir = d[0].trackingData.reduce((s, t) => s + t.points.length, 0);
    const buscar = d[0].matchingData.reduce((s, m) => s + m.maximaPoints.length + m.minimaPoints.length, 0);
    return { marca: new Uint8Array(comp.exportData()), calidad: calificar(seguir, buscar), detalles: { seguir, buscar } };
  }
  function calificar(seguir, buscar) {
    if (seguir < 6 || buscar < 120) return 'nula';
    if (seguir < 12 || buscar < 250) return 'baja';
    if (seguir < 28 || buscar < 700) return 'media';
    return 'alta';
  }
  async function juntar(marcas) {
    const { Compiler } = await cargar();
    const todo = new Compiler(); const datos = [];
    for (const m of marcas) datos.push(...new Compiler().importData(m));
    todo.data = datos;
    return todo.exportData();
  }
  window.Marca = { cargar, crear, juntar };
})();
