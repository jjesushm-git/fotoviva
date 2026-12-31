// La foto dentro del papel donde se va a imprimir: acercar, alejar, mover, rotar e inclinar.
// La misma cuenta sirve para la vista previa y para la foto final, así lo impreso es lo que reconoce la cámara.
(function () {
  const PAPELES = {
    // HP Sprocket, 2 × 3 pulgadas. Igual que la "Hoja Sprocket" del editor de fotos, que ya imprimió bien: 800 × 1200 y 1 mm de orilla que se puede perder.
    '2x3': { corto: 800, largo: 1200, orilla: 1 / 50.8, cm: '5 × 7.6 cm' },
    libre: null // el tamaño de la propia foto
  };
  const MAX_LIBRE = 1800, ANCHO = window.Medios.ANCHO, RAD = Math.PI / 180;
  const lim = (n, a, b) => Math.min(b, Math.max(a, n));

  // r: { papel, acostado, giro (0/90/180/270), inclina (−45 a 45), e (tamaño), cx, cy (centro, de 0 a 1), llena }
  function nuevo(base, papel) {
    const r = { papel, acostado: base.w > base.h, giro: 0, inclina: 0, e: 1, cx: .5, cy: .5, llena: true };
    r.e = cubrir(r, base, 0); return r;
  }
  // Medidas de la foto final en pixeles.
  function medida(r, base) {
    const p = PAPELES[r.papel]; if (p) return r.acostado ? { w: p.largo, h: p.corto } : { w: p.corto, h: p.largo };
    const k = Math.min(1, MAX_LIBRE / Math.max(base.w, base.h)); const w = Math.round(base.w * k), h = Math.round(base.h * k); return r.giro % 180 ? { w: h, h: w } : { w, h };
  }
  const plano = (r, base) => { const m = medida(r, base); return { W: ANCHO, H: ANCHO * m.h / m.w }; };
  // Media hoja vista desde la foto inclinada.
  function media(r, base, inclina) {
    const { W, H } = plano(r, base), a = (r.giro + inclina) * RAD, c = Math.abs(Math.cos(a)), s = Math.abs(Math.sin(a)); return { x: (W * c + H * s) / 2, y: (W * s + H * c) / 2 };
  }
  // Tamaño con el que la foto apenas llena todo el papel, y con el que apenas cabe completa.
  const cubrir = (r, base, inclina) => { const m = media(r, base, inclina); return Math.max(2 * m.x / base.w, 2 * m.y / base.h); };
  const caber = (r, base) => { const m = media(r, base, 0); return Math.min(2 * m.x / base.w, 2 * m.y / base.h); };
  // Tamaño que se ve: si estaba llenando el papel, al inclinar crece lo justo para no dejar esquinas blancas.
  const tam = (r, base) => r.llena ? Math.max(r.e, cubrir(r, base, r.inclina)) : r.e;

  function acomodar(r, base) { // no deja huecos si la foto alcanza a llenar
    const { W, H } = plano(r, base), a = (r.giro + r.inclina) * RAD, c = Math.cos(a), s = Math.sin(a);
    if (!r.llena) { // más chica que el papel: que no se salga
      const w = (base.w * Math.abs(c) + base.h * Math.abs(s)) * r.e / 2, h = (base.w * Math.abs(s) + base.h * Math.abs(c)) * r.e / 2;
      r.cx = lim(r.cx, Math.min(w / W, 1 - w / W), Math.max(w / W, 1 - w / W)); r.cy = lim(r.cy, Math.min(h / H, 1 - h / H), Math.max(h / H, 1 - h / H)); return r;
    }
    const e = tam(r, base), m = media(r, base, r.inclina); const x = (r.cx - .5) * W, y = (r.cy - .5) * H;
    const u = lim(x * c + y * s, -(base.w * e / 2 - m.x), base.w * e / 2 - m.x), v = lim(-x * s + y * c, -(base.h * e / 2 - m.y), base.h * e / 2 - m.y);
    r.cx = .5 + (u * c - v * s) / W; r.cy = .5 + (u * s + v * c) / H; return r;
  }
  function limites(r, base) { const cabe = caber(r, base); return { min: cabe * .7, cabe, llena: cubrir(r, base, 0), max: 5 * cubrir(r, base, 0) }; }
  function acercar(r, base, e) {
    const l = limites(r, base); e = lim(e, l.min, l.max); for (const f of [l.llena, l.cabe]) if (Math.abs(e / f - 1) < .02) e = f; // se detiene justo al llenar y al caber
    r.e = e; r.llena = e >= l.llena * .999; if (e === l.cabe && !r.llena) r.cx = r.cy = .5; return acomodar(r, base);
  }
  function inclinar(r, base, g) { // si pasa de 45°, cuenta como otro cuarto de vuelta
    const t = r.giro + g; const n = Math.round(t / 90) * 90; r.giro = ((n % 360) + 360) % 360; r.inclina = t - n; if (Math.abs(r.inclina) < 1.5) r.inclina = 0; return acomodar(r, base);
  }
  function rotar(r, base) { // un cuarto de vuelta, llenando igual que antes
    const k = r.e / cubrir(r, base, 0); r.giro = (r.giro + 90) % 360; [r.cx, r.cy] = [1 - r.cy, r.cx]; return acercar(r, base, k * cubrir(r, base, 0));
  }
  function cambiarPapel(r, base, papel, acostado) {
    const k = r.llena ? r.e / cubrir(r, base, 0) : null; r.papel = papel; if (acostado !== undefined) r.acostado = acostado;
    return acercar(r, base, k === null ? caber(r, base) : k * cubrir(r, base, 0));
  }
  function ver(img, r, base) {
    const { W, H } = plano(r, base), e = tam(r, base), w = base.w * e, h = base.h * e; const s = img.style;
    s.width = w + 'px'; s.height = h + 'px'; s.left = r.cx * W - w / 2 + 'px'; s.top = r.cy * H - h / 2 + 'px'; s.transform = `rotate(${r.giro + r.inclina}deg)`;
  }
  async function sacar(r, base) {
    const m = medida(r, base), c = document.createElement('canvas'); c.width = m.w; c.height = m.h; const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, m.w, m.h); x.imageSmoothingQuality = 'high';
    const i = await window.Medios.imagen(base.blob); const k = m.w / ANCHO, e = tam(r, base) * k; const sangra = r.llena ? 1 + 2 / Math.max(m.w, m.h) : 1; // un pixel de más, para que no asome blanco en la orilla
    x.translate(r.cx * m.w, r.cy * m.h); x.rotate((r.giro + r.inclina) * RAD); x.scale(e * sangra, e * sangra); x.drawImage(i, -base.w / 2, -base.h / 2, base.w, base.h);
    return { blob: await window.Medios.aBlob(c, 'image/jpeg', .95), ...m };
  }
  // Para la impresora: siempre parada, girada para el mismo lado que en el editor de fotos.
  async function paraImprimir(blob, papel) {
    if (!PAPELES[papel]) return blob; const i = await window.Medios.imagen(blob); if (i.naturalWidth <= i.naturalHeight) return blob;
    const c = document.createElement('canvas'); c.width = i.naturalHeight; c.height = i.naturalWidth; const x = c.getContext('2d'); x.translate(0, c.height); x.rotate(-Math.PI / 2); x.drawImage(i, 0, 0); return window.Medios.aBlob(c, 'image/jpeg', .96);
  }
  window.Hoja = { PAPELES, nuevo, medida, plano, tam, limites, acercar, inclinar, rotar, cambiarPapel, acomodar, ver, sacar, paraImprimir };
})();
