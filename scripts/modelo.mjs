// Modelo de goles (Poisson con ajuste Dixon-Coles) y mezcla con las cuotas.

export const AJUSTES = {
  semividaDias: 120,       // los partidos de hace 120 días pesan la mitad
  rho: -0.08,              // corrige los empates con pocos goles
  peso_cuotas: 0.90,       // peso de las casas en la mezcla; en la prueba 24/25 y 25/26, 0.9-1.0 fue lo mejor
  h2h_max: 0,              // historial entre equipos: en la prueba empeoraba, así que solo se muestra
  arbitro_max: 0.08,       // efecto máximo del árbitro
  arbitro_min_partidos: 1, // cuenta desde el primer partido; con pocos partidos su efecto es muy pequeño
  baja_titular: 0.06,      // efecto de cada titular habitual que falta
  baja_max: 0.35,
  categoria_inferior: 0.45, // cuánto peor es un equipo de 1ª RFEF o menos que la media de Segunda
};

// ---------- valoración de equipos ----------
export function ajustarEquipos(partidos, hoy, opciones = {}) {
  const semivida = opciones.semividaDias ?? AJUSTES.semividaDias;
  const xi = Math.LN2 / semivida;
  const reg = 2.0; // tira hacia la media a los equipos con pocos partidos
  const lista = partidos
    .filter(p => p.fecha < hoy)
    .map(p => ({ ...p, w: Math.exp(-xi * (hoy - p.fecha) / 86400000) }))
    .filter(p => p.w > 0.02);
  const eq = new Set();
  lista.forEach(p => { eq.add(p.local); eq.add(p.visitante); });
  const at = {}, de = {};
  eq.forEach(t => { at[t] = 0; de[t] = 0; });
  let mu = Math.log(1.2), h = 0.25;
  // Ajuste por bloques (media, ventaja de campo, ataques, defensas), cada uno con un paso de Newton
  const paso = (bloque) => {
    const ga = {}, ha = {}, gd = {}, hd = {};
    eq.forEach(t => { ga[t] = -reg * at[t]; ha[t] = reg; gd[t] = -reg * de[t]; hd[t] = reg; });
    let gmu = 0, hmu = 0, gh = 0, hh = 0;
    for (const p of lista) {
      const lh = Math.exp(mu + h + at[p.local] - de[p.visitante]);
      const la = Math.exp(mu + at[p.visitante] - de[p.local]);
      const rh = p.w * (p.gl - lh), ra = p.w * (p.gv - la);
      gmu += rh + ra; hmu += p.w * (lh + la);
      gh += rh; hh += p.w * lh;
      ga[p.local] += rh; ha[p.local] += p.w * lh;
      gd[p.visitante] -= rh; hd[p.visitante] += p.w * lh;
      ga[p.visitante] += ra; ha[p.visitante] += p.w * la;
      gd[p.local] -= ra; hd[p.local] += p.w * la;
    }
    if (bloque === 'mu') mu += gmu / hmu;
    else if (bloque === 'h') h += gh / hh;
    else if (bloque === 'at') eq.forEach(t => { at[t] += ga[t] / ha[t]; });
    else eq.forEach(t => { de[t] += gd[t] / hd[t]; });
  };
  for (let it = 0; it < 40; it++) for (const b of ['mu', 'h', 'at', 'de']) paso(b);
  // peso reciente de cada equipo (para saber si sus datos están al día)
  const pesoEq = {};
  lista.forEach(p => { pesoEq[p.local] = (pesoEq[p.local] || 0) + p.w; pesoEq[p.visitante] = (pesoEq[p.visitante] || 0) + p.w; });
  return { mu, h, at, de, pesoEq };
}

// Valoración para un equipo sin datos (categoría inferior)
export function equipoInferior(mod, equiposSegunda) {
  const ls = equiposSegunda.filter(t => mod.at[t] != null);
  const media = (o) => ls.length ? ls.reduce((s, t) => s + o[t], 0) / ls.length : 0;
  const k = AJUSTES.categoria_inferior;
  return { at: media(mod.at) - k / 2, de: media(mod.de) - k / 2 };
}

export function goles(mod, local, visitante, inferior) {
  const A = (t) => mod.at[t] ?? inferior.at, D = (t) => mod.de[t] ?? inferior.de;
  return [Math.exp(mod.mu + mod.h + A(local) - D(visitante)), Math.exp(mod.mu + A(visitante) - D(local))];
}

// ---------- marcadores ----------
const MAXG = 10;
function poisson(l) { const p = [Math.exp(-l)]; for (let k = 1; k <= MAXG; k++) p.push(p[k - 1] * l / k); return p; }

export function matriz(lh, la, rho = AJUSTES.rho) {
  const ph = poisson(lh), pa = poisson(la), m = [];
  let s = 0;
  for (let i = 0; i <= MAXG; i++) {
    m.push([]);
    for (let j = 0; j <= MAXG; j++) {
      let t = 1;
      if (i === 0 && j === 0) t = 1 - lh * la * rho;
      else if (i === 0 && j === 1) t = 1 + lh * rho;
      else if (i === 1 && j === 0) t = 1 + la * rho;
      else if (i === 1 && j === 1) t = 1 - rho;
      const v = Math.max(0, ph[i] * pa[j] * t);
      m[i].push(v); s += v;
    }
  }
  return m.map(f => f.map(v => v / s));
}

export function unoXdos(m) {
  let p1 = 0, px = 0, p2 = 0;
  m.forEach((f, i) => f.forEach((v, j) => { if (i > j) p1 += v; else if (i === j) px += v; else p2 += v; }));
  return [p1, px, p2];
}

// Pleno al 15: goles de cada equipo en 0, 1, 2, M (3 o más)
export function pleno(m) {
  const l = [0, 0, 0, 0], v = [0, 0, 0, 0];
  m.forEach((f, i) => f.forEach((x, j) => { l[Math.min(i, 3)] += x; v[Math.min(j, 3)] += x; }));
  return { local: l, visitante: v };
}

export function marcadorProbable(m) {
  let best = [0, 0], bv = -1;
  m.forEach((f, i) => f.forEach((x, j) => { if (x > bv) { bv = x; best = [i, j]; } }));
  return { goles: best, prob: bv };
}

// Busca los goles esperados que dan una probabilidad 1X2 dada (para el Pleno al 15)
export function golesParaProbs(p, totalOrientativo) {
  let best = null, err = Infinity;
  for (let lh = 0.15; lh <= 4.5; lh += 0.05) {
    for (let la = 0.15; la <= 4.5; la += 0.05) {
      const q = unoXdos(matriz(lh, la));
      const e = (q[0] - p[0]) ** 2 + (q[2] - p[2]) ** 2 + 0.002 * (lh + la - totalOrientativo) ** 2;
      if (e < err) { err = e; best = [lh, la]; }
    }
  }
  return best;
}

// ---------- cuotas ----------
export function probsDeCuotas(c) {
  if (!c) return null;
  const inv = c.map(x => 1 / x), s = inv.reduce((a, b) => a + b, 0);
  return inv.map(x => x / s); // quita el margen de la casa
}

export function mezclar(pModelo, pCuotas, w = AJUSTES.peso_cuotas) {
  if (!pCuotas) return pModelo;
  const q = pModelo.map((x, i) => Math.pow(x, 1 - w) * Math.pow(pCuotas[i], w));
  const s = q.reduce((a, b) => a + b, 0);
  return q.map(x => x / s);
}

// Mueve probabilidad del 2 al 1 (s>0) o al revés (s<0); el empate cambia poco
export function desplazar(p, s) {
  if (!s) return p;
  const q = [p[0] * Math.exp(s), p[1], p[2] * Math.exp(-s)];
  const t = q.reduce((a, b) => a + b, 0);
  return q.map(x => x / t);
}

// ---------- signos ----------
export function elegirSignos(probs, dobles, triples) {
  const n = probs.length;
  const signos = probs.map(p => [['1', 'X', '2'][p.indexOf(Math.max(...p))]]);
  const orden = [...Array(n).keys()];
  // triples: donde el favorito es menos claro
  const porFav = orden.slice().sort((a, b) => Math.max(...probs[a]) - Math.max(...probs[b]));
  const triplesIdx = new Set(porFav.slice(0, triples));
  triplesIdx.forEach(i => { signos[i] = ['1', 'X', '2']; });
  // dobles: donde más se gana cubriendo el segundo signo
  const resto = orden.filter(i => !triplesIdx.has(i)).sort((a, b) => {
    const top2 = (p) => p.slice().sort((x, y) => y - x).slice(0, 2).reduce((s, v) => s + v, 0) - Math.max(...p);
    return top2(probs[b]) - top2(probs[a]);
  });
  resto.slice(0, dobles).forEach(i => {
    const p = probs[i];
    const idx = [0, 1, 2].sort((a, b) => p[b] - p[a]).slice(0, 2).sort();
    signos[i] = idx.map(k => ['1', 'X', '2'][k]);
  });
  return signos.map(s => s.join(''));
}
