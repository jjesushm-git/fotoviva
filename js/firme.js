// Mantiene el video pegado a la foto sin temblar.
// MindAR encuentra la foto, pero la sigue con una copia de 128 puntos: de cerca, cada punto son varios
// de la pantalla y se nota el brinco. Aquí se alinea la foto completa contra cada cuadro de la cámara,
// con precisión de fracciones de punto (Lucas-Kanade inverso con homografía, por bloques).
(function () {
  const LADO = 6;          // la foto se divide en LADO×LADO bloques: cada uno aguanta su propia luz, sombra o dedo encima
  const POR_BLOQUE = 32;
  const lim = (n, a, b) => Math.min(b, Math.max(a, n));

  // ---- Homografías (arreglos de 9, por renglones) ----
  const mul = (a, b) => { const r = new Float64Array(9); for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) r[i * 3 + j] = a[i * 3] * b[j] + a[i * 3 + 1] * b[j + 3] + a[i * 3 + 2] * b[j + 6]; return r; };
  function inversa(m) {
    const [a, b, c, d, e, f, g, h, i] = m; const A = e * i - f * h, B = f * g - d * i, C = d * h - e * g; const D = a * A + b * B + c * C;
    if (Math.abs(D) < 1e-12) return null;
    return Float64Array.of(A / D, (c * h - b * i) / D, (b * f - c * e) / D, B / D, (a * i - c * g) / D, (c * d - a * f) / D, C / D, (b * g - a * h) / D, (a * e - b * d) / D);
  }
  const punto = (m, x, y) => { const z = m[6] * x + m[7] * y + m[8]; return [(m[0] * x + m[1] * y + m[2]) / z, (m[3] * x + m[4] * y + m[5]) / z]; };
  // Lleva cuatro puntos a otros cuatro.
  function deCuatro(o, d) {
    const u = (q) => { // cuadro unitario → q
      const [a, b, c, e] = q; const x1 = b[0] - c[0], x2 = e[0] - c[0], sx = a[0] - b[0] + c[0] - e[0], y1 = b[1] - c[1], y2 = e[1] - c[1], sy = a[1] - b[1] + c[1] - e[1];
      const D = x1 * y2 - x2 * y1; if (Math.abs(D) < 1e-9) return null; const g = (sx * y2 - x2 * sy) / D, h = (x1 * sy - sx * y1) / D;
      return Float64Array.of(b[0] - a[0] + g * b[0], e[0] - a[0] + h * e[0], a[0], b[1] - a[1] + g * b[1], e[1] - a[1] + h * e[1], a[1], g, h, 1);
    };
    const A = u(o), B = u(d); const I = A && inversa(A); return I && B ? mul(B, I) : null;
  }
  // Resuelve A x = b (8×8, simétrica) en su lugar.
  function resolver(A, b, n) {
    for (let i = 0; i < n; i++) {
      let p = i; for (let k = i + 1; k < n; k++) if (Math.abs(A[k * n + i]) > Math.abs(A[p * n + i])) p = k;
      if (Math.abs(A[p * n + i]) < 1e-12) return false;
      if (p !== i) { for (let k = 0; k < n; k++) { const t = A[i * n + k]; A[i * n + k] = A[p * n + k]; A[p * n + k] = t; } const t = b[i]; b[i] = b[p]; b[p] = t; }
      for (let k = i + 1; k < n; k++) { const f = A[k * n + i] / A[i * n + i]; if (!f) continue; for (let j = i; j < n; j++) A[k * n + j] -= f * A[i * n + j]; b[k] -= f * b[i]; }
    }
    for (let i = n - 1; i >= 0; i--) { let s = b[i]; for (let k = i + 1; k < n; k++) s -= A[i * n + k] * b[k]; b[i] = s / A[i * n + i]; }
    return true;
  }

  const mitad = (g, w, h, sal) => {
    const W = w >> 1, H = h >> 1; const r = sal && sal.length === W * H ? sal : new Float32Array(W * H);
    for (let y = 0, i = 0; y < H; y++) { let a = 2 * y * w, b = a + w; for (let x = 0; x < W; x++, a += 2, b += 2) r[i++] = (g[a] + g[a + 1] + g[b] + g[b + 1]) * .25; }
    return { g: r, w: W, h: H };
  };

  // ---- La foto: varios tamaños, y en cada uno los puntos con más detalle ----
  // im: { data (grises), width, height }. Sus coordenadas van de 0 a 1 en ambos ejes.
  function preparar(im) {
    let g = new Float32Array(im.data), w = im.width, h = im.height; const niveles = [];
    for (;;) {
      niveles.push(nivel(g, w, h)); if (Math.min(w, h) < 48) break;
      ({ g, w, h } = mitad(g, w, h));
    }
    return { niveles, w: im.width, h: im.height };
  }
  function nivel(g, w, h) {
    const s = new Float32Array(g.length); // un poco suavizada, para que el grano no cuente
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const a = Math.max(0, x - 1), b = Math.min(w - 1, x + 1), c = Math.max(0, y - 1) * w, d = Math.min(h - 1, y + 1) * w, e = y * w;
      s[e + x] = (g[c + a] + 2 * g[c + x] + g[c + b] + 2 * g[e + a] + 4 * g[e + x] + 2 * g[e + b] + g[d + a] + 2 * g[d + x] + g[d + b]) / 16;
    }
    const n = Math.min(w, h) < 48 ? 4 : LADO; const X = [], Y = [], T = [], J = [], blq = [0];
    for (let by = 0; by < n; by++) for (let bx = 0; bx < n; bx++) {
      const x0 = Math.max(2, Math.floor(bx * w / n)), x1 = Math.min(w - 2, Math.floor((bx + 1) * w / n)), y0 = Math.max(2, Math.floor(by * h / n)), y1 = Math.min(h - 2, Math.floor((by + 1) * h / n));
      const c = []; for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) { const i = y * w + x, gx = (s[i + 1] - s[i - 1]) / 2, gy = (s[i + w] - s[i - w]) / 2, f = gx * gx + gy * gy; if (f > 4) c.push([f, x, y, gx, gy]); }
      c.sort((a, b) => b[0] - a[0]); const usados = new Set(), ele = []; const sep = (x1 - x0) * (y1 - y0) > POR_BLOQUE * 8 ? 1 : 0;
      for (const p of c) { if (ele.length >= POR_BLOQUE) break; let libre = true; if (sep) for (let dy = -1; dy <= 1 && libre; dy++) for (let dx = -1; dx <= 1; dx++) if (usados.has((p[2] + dy) * w + p[1] + dx)) { libre = false; break; } if (libre) { usados.add(p[2] * w + p[1]); ele.push(p); } }
      if (ele.length < 10) continue;
      for (const [, x, y, gx, gy] of ele) {
        // Centro en 0 y foto de lado 1, para que las cuentas sean estables.
        const u = (x + .5) / w - .5, v = (y + .5) / h - .5, a = gx * w, b = gy * h, r = u * a + v * b;
        X.push(u); Y.push(v); T.push(s[y * w + x]); J.push(u * a, v * a, a, u * b, v * b, b, -u * r, -v * r);
      }
      blq.push(X.length);
    }
    // Cada bloque se compara sin su brillo promedio.
    for (let b = 0; b + 1 < blq.length; b++) for (let k = 0; k < 8; k++) { let m = 0; for (let i = blq[b]; i < blq[b + 1]; i++) m += J[i * 8 + k]; m /= blq[b + 1] - blq[b]; for (let i = blq[b]; i < blq[b + 1]; i++) J[i * 8 + k] -= m; }
    return { w, h, n: X.length, X: Float32Array.from(X), Y: Float32Array.from(Y), T: Float32Array.from(T), J: Float32Array.from(J), blq, I: new Float32Array(X.length) };
  }

  // ---- El cuadro de la cámara, en grises y en varios tamaños ----
  function cuadro(rgba, w, h, viejo) {
    const n = w * h; const g = viejo && viejo.niveles[0].g.length === n ? viejo.niveles[0].g : new Float32Array(n);
    for (let i = 0, k = 0; i < n; i++, k += 4) g[i] = (rgba[k] + 2 * rgba[k + 1] + rgba[k + 2]) * .25;
    const l = [{ g, w, h }]; for (let i = 0; i < 4; i++) { const a = l[i]; l.push(mitad(a.g, a.w, a.h, viejo && viejo.niveles[i + 1] && viejo.niveles[i + 1].g)); }
    return { niveles: l, w, h };
  }

  // Lee la imagen donde cae cada punto y saca qué tanto se parece cada bloque (−1 a 1).
  function leer(nv, im, esc, H, dx = 0, dy = 0) {
    const { g, w, h } = im, { X, Y, I, T, blq } = nv; const c = [];
    for (let b = 0; b + 1 < blq.length; b++) {
      let n = 0, si = 0, st = 0, sii = 0, stt = 0, sit = 0;
      for (let i = blq[b]; i < blq[b + 1]; i++) {
        const u = X[i], v = Y[i], z = H[6] * u + H[7] * v + H[8]; const x = (H[0] * u + H[1] * v + H[2]) / z * esc - .5 + dx, y = (H[3] * u + H[4] * v + H[5]) / z * esc - .5 + dy;
        if (!(z > 0 && x >= 1 && y >= 1 && x < w - 2 && y < h - 2)) { I[i] = NaN; continue; }
        const xi = x | 0, yi = y | 0, fx = x - xi, fy = y - yi, k = yi * w + xi; const a = g[k] + (g[k + 1] - g[k]) * fx, e = g[k + w] + (g[k + w + 1] - g[k + w]) * fx; const p = a + (e - a) * fy;
        I[i] = p; const t = T[i]; n++; si += p; st += t; sii += p * p; stt += t * t; sit += p * t;
      }
      if (n < 8) { c.push(null); continue; }
      const mi = si / n, mt = st / n, vi = Math.max(0, sii / n - mi * mi), vt = stt / n - mt * mt;
      c.push({ n, mi, mt, k: lim(Math.sqrt(vt / (vi + 4)), .2, 5), c: (sit / n - mi * mt) / Math.sqrt((vi + 4) * (vt + 1)) });
    }
    return c;
  }
  // Parecido general: cuántos bloques visibles sí coinciden, y cuánto.
  function calificar(c) {
    let n = 0, bien = 0, s = 0; for (const b of c) if (b) { n += b.n; if (b.c > .5) bien += b.n; s += b.n * Math.max(0, b.c); }
    return n ? { bien: bien / n, parecido: s / n, puntos: n } : { bien: 0, parecido: 0, puntos: 0 };
  }

  const A = new Float64Array(64), B = new Float64Array(8);
  function afinar(nv, im, esc, H, vueltas) {
    let c = null;
    for (let it = 0; it < vueltas; it++) {
      c = leer(nv, im, esc, H); A.fill(0); B.fill(0); let usados = 0;
      const { T, I, J, blq } = nv;
      for (let b = 0; b < c.length; b++) {
        const q = c[b]; if (!q) continue; const pb = Math.max(.02, lim((q.c - .2) / .5, 0, 1) ** 2);
        for (let i = blq[b]; i < blq[b + 1]; i++) {
          const p = I[i]; if (p !== p) continue; const r = (p - q.mi) * q.k - (T[i] - q.mt); const s = pb / (1 + (r / 22) ** 2); const o = i * 8; usados++;
          for (let y = 0; y < 8; y++) { const f = s * J[o + y]; B[y] += f * r; for (let x = y; x < 8; x++) A[y * 8 + x] += f * J[o + x]; }
        }
      }
      if (usados < 40) return null;
      // Freno suave: lo que casi no se ve (por ejemplo, con la foto cortada) no se mueve sin razón.
      let tr = 0; for (let y = 0; y < 8; y++) { tr += A[y * 9]; for (let x = 0; x < y; x++) A[y * 8 + x] = A[x * 8 + y]; }
      for (let y = 0; y < 8; y++) A[y * 9] += tr / 8 * (y > 5 ? 2e-3 : 4e-4);
      if (!resolver(A, B, 8)) return null;
      const M = inversa(Float64Array.of(1 + B[0], B[1], B[2], B[3], 1 + B[4], B[5], B[6], B[7], 1)); if (!M) return null;
      H = mul(H, M); const z = H[8]; if (!(Math.abs(z) > 1e-9)) return null; for (let k = 0; k < 9; k++) H[k] /= z;
      const paso = Math.max(Math.abs(B[2]) * nv.w, Math.abs(B[5]) * nv.h, Math.abs(B[0]) * nv.w / 2, Math.abs(B[4]) * nv.h / 2); if (paso < .04) break;
    }
    return H;
  }

  const CENTRO = Float64Array.of(1, 0, -.5, 0, 1, -.5, 0, 0, 1), DESCENTRO = Float64Array.of(1, 0, .5, 0, 1, .5, 0, 0, 1);
  const UNO = [[0, 0], [1, 0], [1, 1], [0, 1]];
  const deEsquinas = (q) => { const m = deCuatro(UNO, q); return m && mul(m, DESCENTRO); };
  const aEsquinas = (H) => { const m = mul(H, CENTRO); return UNO.map(([x, y]) => punto(m, x, y)); };

  // Alinea la foto con el cuadro a partir de una idea de dónde está (esquinas en pixeles del cuadro).
  // lejos: cuánto buscar alrededor, en pasos. Regresa { q, bien, parecido } o null.
  function alinear(foto, cd, q0, lejos = 5) {
    let H = deEsquinas(q0); if (!H) return null;
    // Cuántos pixeles de cámara mide la foto: se usa el tamaño más fino que la cámara alcanza a ver.
    const lado = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]); const largo = Math.max((lado(q0[0], q0[1]) + lado(q0[3], q0[2])) / 2 / foto.w, (lado(q0[0], q0[3]) + lado(q0[1], q0[2])) / 2 / foto.h);
    if (!(largo > .05 && largo < 40)) return null;
    let fino = 0; while (fino < foto.niveles.length - 1 && largo * 2 ** fino < .75) fino++;
    const grueso = foto.niveles.length - 1; let nota = null;
    const deCamara = (n) => lim(Math.round(Math.log2(Math.max(1, largo * 2 ** n))), 0, cd.niveles.length - 1);
    const arriba = lejos ? grueso : Math.min(grueso, fino + 1); // sin búsqueda se empieza casi en el tamaño fino: es lo rápido
    if (lejos) { // primero, corrido parejo: por si el celular se movió rápido
      const nv = foto.niveles[grueso], c = deCamara(grueso), im = cd.niveles[c], esc = 1 / 2 ** c; const paso = largo * 2 ** grueso * esc * .8; let mejor = -1, mx = 0, my = 0;
      for (let y = -lejos; y <= lejos; y++) for (let x = -lejos; x <= lejos; x++) { const r = calificar(leer(nv, im, esc, H, x * paso, y * paso)); const v = r.parecido - .004 * (x * x + y * y) / lejos; if (r.puntos > 60 && v > mejor) { mejor = v; mx = x; my = y; } }
      if (mx || my) H = mul(Float64Array.of(1, 0, mx * paso / esc, 0, 1, my * paso / esc, 0, 0, 1), H);
    }
    for (let n = arriba; n >= fino; n--) {
      const c = deCamara(n); const G = afinar(foto.niveles[n], cd.niveles[c], 1 / 2 ** c, H, n === fino ? 6 : 5); if (!G) { if (n === arriba) return null; break; }
      H = G; const r = calificar(leer(foto.niveles[n], cd.niveles[c], 1 / 2 ** c, H)); if (!nota || r.bien >= nota.bien || n > fino + 1) nota = r; // con la foto fuera de foco vale el tamaño anterior
    }
    const q = aEsquinas(H); if (!sana(q)) return null;
    return { q, ...nota };
  }
  // Un cuadrilátero posible: sin cruzarse ni voltearse.
  function sana(q) {
    let s = 0; for (let i = 0; i < 4; i++) { const a = q[i], b = q[(i + 1) % 4], c = q[(i + 2) % 4]; const z = (b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0]); if (!isFinite(z) || z <= 0) return false; s += z; }
    return s > 400;
  }

  // ---- Suavizado: quieto cuando la mano está quieta, inmediato cuando se mueve ----
  const MALLA = []; for (let y = 0; y <= 6; y++) for (let x = 0; x <= 6; x++) MALLA.push([x / 6, y / 6]);
  // Mezcla la posición anterior con la nueva midiendo solo la parte de la foto que se ve.
  function suavizar(antes, q, w, h, quieto) {
    if (!antes) return q;
    const a = deCuatro(UNO, antes), b = deCuatro(UNO, q); if (!a || !b) return q;
    let x0 = 1, y0 = 1, x1 = 0, y1 = 0, s = 0, n = 0;
    for (const [x, y] of MALLA) { const p = punto(b, x, y); if (p[0] < 0 || p[1] < 0 || p[0] > w || p[1] > h) continue; const o = punto(a, x, y); s += (p[0] - o[0]) ** 2 + (p[1] - o[1]) ** 2; n++; x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
    if (n < 4 || x1 - x0 < .1 || y1 - y0 < .1) return q;
    const d2 = s / n, k = d2 / (d2 + quieto * quieto); if (k > .97) return q;
    const o = [[x0, y0], [x1, y0], [x1, y1], [x0, y1]]; const m = deCuatro(o, o.map(([x, y]) => { const p = punto(a, x, y), r = punto(b, x, y); return [p[0] + (r[0] - p[0]) * k, p[1] + (r[1] - p[1]) * k]; }));
    if (!m) return q; const r = UNO.map(([x, y]) => punto(m, x, y)); return sana(r) ? r : q;
  }
  window.Firme = { preparar, cuadro, alinear, suavizar, sana };
})();
