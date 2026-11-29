// Factores extra: historial entre equipos, árbitro, clasificación y bajas.
import { AJUSTES } from './modelo.mjs';
import { normalizar } from './equipos.mjs';

// Últimos enfrentamientos (en cualquier campo). Efecto pequeño y solo si hay varios.
export function efectoH2H(jugados, local, visitante, max = 8) {
  const lista = jugados.filter(p =>
    (p.local === local && p.visitante === visitante) || (p.local === visitante && p.visitante === local));
  const ult = lista.slice(-max);
  let gL = 0, e = 0, gV = 0;
  for (const p of ult) {
    const ganaLocal = p.local === local ? p.gl > p.gv : p.gv > p.gl;
    const ganaVis = p.local === local ? p.gv > p.gl : p.gl > p.gv;
    if (ganaLocal) gL++; else if (ganaVis) gV++; else e++;
  }
  const n = ult.length;
  const efecto = n >= 3 ? AJUSTES.h2h_max * ((gL - gV) / n) * Math.min(n, max) / max : 0;
  return {
    efecto, n, ganaLocal: gL, empates: e, ganaVisitante: gV,
    partidos: ult.slice().reverse().map(p => ({
      fecha: p.fecha.toISOString().slice(0, 10), local: p.local, visitante: p.visitante, gl: p.gl, gv: p.gv,
    })),
  };
}

// Historial del árbitro con los partidos guardados (los apunta el grupo en jornada.json)
export function efectoArbitro(registros, arbitro, local, visitante) {
  if (!arbitro) return null;
  const n0 = normalizar(arbitro);
  const suyos = registros.filter(r => normalizar(r.arbitro) === n0);
  const n = suyos.length;
  const v1 = suyos.filter(r => r.gl > r.gv).length, vx = suyos.filter(r => r.gl === r.gv).length;
  const todos = registros.length;
  const base = todos >= 30 ? registros.filter(r => r.gl > r.gv).length / todos : 0.45;
  let efecto = 0;
  if (n >= AJUSTES.arbitro_min_partidos) {
    const dif = v1 / n - base;
    efecto = Math.max(-AJUSTES.arbitro_max, Math.min(AJUSTES.arbitro_max, 0.6 * dif * n / (n + 15)));
  }
  const conEquipo = (eq) => {
    const ps = suyos.filter(r => r.local === eq || r.visitante === eq);
    const g = ps.filter(r => (r.local === eq ? r.gl > r.gv : r.gv > r.gl)).length;
    const e = ps.filter(r => r.gl === r.gv).length;
    return { partidos: ps.length, ganados: g, empatados: e, perdidos: ps.length - g - e };
  };
  return {
    nombre: arbitro, partidos: n, efecto,
    pct: n ? [v1 / n, vx / n, (n - v1 - vx) / n] : null,
    local: conEquipo(local), visitante: conEquipo(visitante),
  };
}

// Clasificación de la temporada actual a partir de los resultados
export function clasificacion(jugados, temporada, div) {
  const t = {};
  const fila = (e) => (t[e] ||= { equipo: e, pj: 0, pg: 0, pe: 0, pp: 0, gf: 0, gc: 0, pts: 0, racha: [] });
  for (const p of jugados.filter(x => x.temporada === temporada && x.div === div)) {
    const a = fila(p.local), b = fila(p.visitante);
    a.pj++; b.pj++; a.gf += p.gl; a.gc += p.gv; b.gf += p.gv; b.gc += p.gl;
    if (p.gl > p.gv) { a.pg++; b.pp++; a.pts += 3; a.racha.push('V'); b.racha.push('D'); }
    else if (p.gl < p.gv) { b.pg++; a.pp++; b.pts += 3; a.racha.push('D'); b.racha.push('V'); }
    else { a.pe++; b.pe++; a.pts++; b.pts++; a.racha.push('E'); b.racha.push('E'); }
  }
  const lista = Object.values(t).sort((x, y) => y.pts - x.pts || (y.gf - y.gc) - (x.gf - x.gc) || y.gf - x.gf);
  lista.forEach((f, i) => { f.pos = i + 1; f.racha = f.racha.slice(-5); });
  return lista;
}

// Efecto de las bajas: titulares habituales que no salen (o bajas apuntadas a mano)
export function efectoBajas(nLocal, nVisitante) {
  const k = AJUSTES.baja_titular, m = AJUSTES.baja_max;
  const cap = (x) => Math.max(-m, Math.min(m, x));
  return cap(-k * nLocal) - cap(-k * nVisitante);
}
