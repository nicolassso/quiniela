// Calcula las probabilidades de todos los partidos españoles de la semana (Primera, Segunda, Copa)
// y deja el resultado en public/data/semana.json. No necesita nada a mano.
// Uso: node scripts/actualizar.mjs
import fs from 'node:fs';
import path from 'node:path';
import { historico, proximos, partidosESPN, titulares, ultimosPartidos } from './datos.mjs';
import { canonico, parecido } from './equipos.mjs';
import {
  AJUSTES, ajustarEquipos, equipoInferior, goles, matriz, unoXdos, pleno, marcadorProbable,
  golesParaProbs, probsDeCuotas, mezclar, desplazar,
} from './modelo.mjs';
import { efectoH2H, efectoArbitro, clasificacion, efectoBajas } from './factores.mjs';
import { actualizarDesignaciones } from './arbitros.mjs';

const RAIZ = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), '..');
const leer = (f, def) => (fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, 'utf8')) : def);
const escribir = (f, d) => { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, JSON.stringify(d, null, 1)); };
const r3 = (x) => Math.round(x * 1000) / 1000;
const r3s = (a) => a && a.map(r3);
const DIA = 86400000;

const ahora = new Date();
const desde = new Date(ahora.getTime() - 3 * DIA), hasta = new Date(ahora.getTime() + 7 * DIA);

console.log('Descargando datos...');
const { jugados, temporadaActual } = await historico(7, ahora);
const conocidos = new Set(jugados.flatMap(p => [p.local, p.visitante]));
const enTemporada = (div) => [...new Set(jugados.filter(p => p.temporada === temporadaActual && p.div === div).map(p => p.local))];
const primera = enTemporada('SP1'), segunda = enTemporada('SP2');
const fijos = await proximos();
const espn = (await partidosESPN(desde, hasta)).filter(e => e.local && e.visitante);

// Árbitros (RFEF): lee los PDF nuevos de designaciones
const universo = [...new Set([...conocidos, ...espn.flatMap(e => [e.local, e.visitante])])];
const { datos: desig, nuevos } = await actualizarDesignaciones(universo);
if (nuevos) console.log(`Árbitros: ${nuevos} designaciones nuevas`);
const mismoPartido = (a1, b1, a2, b2) => parecido(a1, a2) >= 0.5 && parecido(b1, b2) >= 0.5;
// Historial de árbitros = designaciones + resultado real (football-data)
const registros = [];
for (const d of desig.partidos) {
  const f = new Date(d.fecha + 'T12:00:00Z');
  const p = jugados.find(x => Math.abs(x.fecha - f) < 2 * DIA && x.local === d.local && x.visitante === d.visitante);
  if (p) registros.push({ arbitro: d.arbitro, local: p.local, visitante: p.visitante, gl: p.gl, gv: p.gv });
}

// Modelo
const mod = ajustarEquipos(jugados, ahora);
const actuales = new Set([...primera, ...segunda]);
for (const t of Object.keys(mod.at)) if (!actuales.has(t)) { delete mod.at[t]; delete mod.de[t]; }
const inferior = equipoInferior(mod, segunda);

const tablas = { SP1: clasificacion(jugados, temporadaActual, 'SP1'), SP2: clasificacion(jugados, temporadaActual, 'SP2') };
const enTabla = (eq) => {
  for (const [div, t] of Object.entries(tablas)) {
    const f = t.find(x => x.equipo === eq);
    if (f) return { division: div === 'SP1' ? 'Primera' : 'Segunda', pos: f.pos, pts: f.pts, pj: f.pj, gf: f.gf, gc: f.gc, racha: f.racha };
  }
  return null;
};

const cacheTitulares = new Map();
async function titularesHabituales(liga, idEquipo) {
  if (cacheTitulares.has(idEquipo)) return cacheTitulares.get(idEquipo);
  const cuenta = new Map();
  for (const u of await ultimosPartidos(liga, idEquipo, 5)) {
    const t = await titulares(u.liga, u.id);
    for (const n of [...t.home, ...t.away]) cuenta.set(n, (cuenta.get(n) || 0) + 1);
  }
  const res = [...cuenta].filter(([, c]) => c >= 3).map(([n]) => n);
  cacheTitulares.set(idEquipo, res);
  return res;
}

// Pronósticos guardados (se congelan al empezar cada partido)
const fichPred = path.join(RAIZ, 'data', 'predicciones.json');
const guardadas = leer(fichPred, {});

const salida = [];
for (const ev of espn.sort((a, b) => a.fecha - b.fecha)) {
  const local = canonico(ev.local, conocidos) || ev.local;
  const visitante = canonico(ev.visitante, conocidos) || ev.visitante;
  const empezado = ev.empezado || ev.fecha <= ahora;
  let resultado = ev.terminado && ev.gl != null ? [ev.gl, ev.gv] : null;
  if (!resultado && ev.terminado) {
    const csv = jugados.find(p => p.local === local && p.visitante === visitante && Math.abs(p.fecha - ev.fecha) < 2 * DIA);
    if (csv) resultado = [csv.gl, csv.gv];
  }
  const previo = guardadas[ev.id];
  if (empezado && previo) {
    previo.resultado = resultado; previo.enJuego = !ev.terminado;
    salida.push(previo);
    continue;
  }
  if (empezado && !previo) continue; // no llegamos a pronosticarlo antes de empezar

  // 1) Modelo de goles
  const [lh, la] = goles(mod, local, visitante, inferior);
  const pModelo = unoXdos(matriz(lh, la));

  // 2) Cuotas: media de casas (football-data) o DraftKings (ESPN)
  let cuotas = null, fuenteCuotas = null;
  const f = fijos.find(p => p.local === local && p.visitante === visitante);
  if (f?.cuotas) { cuotas = f.cuotas; fuenteCuotas = 'media de varias casas'; }
  else if (ev.cuotas) { cuotas = ev.cuotas; fuenteCuotas = 'DraftKings (vía ESPN)'; }
  const pCuotas = probsDeCuotas(cuotas);
  let prob = mezclar(pModelo, pCuotas);

  // 3) Historial entre ellos (se muestra; su peso está en modelo.mjs)
  const h2h = efectoH2H(jugados, local, visitante);
  prob = desplazar(prob, h2h.efecto);

  // 4) Árbitro designado por la RFEF
  const d = desig.partidos.find(x => Math.abs(new Date(x.fecha + 'T12:00:00Z') - ev.fecha) < 2 * DIA && mismoPartido(x.local, x.visitante, ev.local, ev.visitante));
  const arb = d ? efectoArbitro(registros, d.arbitro, local, visitante) : null;
  if (arb) prob = desplazar(prob, arb.efecto);

  // 5) Bajas: titulares habituales que no salen en la alineación (sale ~1 h antes)
  const bajas = { fuente: null, local: [], visitante: [], efecto: 0 };
  if (ev.fecha - ahora < 2 * 3600000) {
    const t = await titulares(ev.liga, ev.id);
    if (t.home.length >= 11 && t.away.length >= 11) {
      const [hl, hv] = await Promise.all([titularesHabituales(ev.liga, ev.idLocal), titularesHabituales(ev.liga, ev.idVisitante)]);
      bajas.fuente = 'alineación confirmada';
      bajas.local = hl.filter(n => !t.home.includes(n));
      bajas.visitante = hv.filter(n => !t.away.includes(n));
      bajas.efecto = efectoBajas(bajas.local.length, bajas.visitante.length);
      prob = desplazar(prob, bajas.efecto);
    }
  }

  // 6) Goles y Pleno al 15 coherentes con la probabilidad final
  const [glh, gla] = golesParaProbs(prob, lh + la);
  const m = matriz(glh, gla);
  const pl = pleno(m);

  const p = {
    id: ev.id, local: ev.local, visitante: ev.visitante, equipoLocal: local, equipoVisitante: visitante,
    hora: ev.fecha.toISOString(), competicion: ev.liga,
    prob: r3s(prob), probModelo: r3s(pModelo), probCuotas: r3s(pCuotas), cuotas: cuotas && cuotas.map(x => Math.round(x * 100) / 100), fuenteCuotas,
    signo: ['1', 'X', '2'][prob.indexOf(Math.max(...prob))],
    golesEsperados: [r3(glh), r3(gla)],
    pleno: { local: r3s(pl.local), visitante: r3s(pl.visitante) },
    marcador: { goles: marcadorProbable(m).goles, prob: r3(marcadorProbable(m).prob) },
    sinDatos: [mod.at[local] == null, mod.at[visitante] == null],
    tabla: { local: enTabla(local), visitante: enTabla(visitante) },
    h2h: { n: h2h.n, ganaLocal: h2h.ganaLocal, empates: h2h.empates, ganaVisitante: h2h.ganaVisitante, partidos: h2h.partidos.slice(0, 5) },
    arbitro: arb, bajas,
    resultado: null, enJuego: false,
  };
  guardadas[ev.id] = p;
  salida.push(p);
}

// Limpieza: se guardan 120 días de pronósticos para contar aciertos
for (const [id, p] of Object.entries(guardadas)) if (ahora - new Date(p.hora) > 120 * DIA) delete guardadas[id];
// Resultados de partidos guardados que ya no están en la ventana
for (const p of Object.values(guardadas)) {
  if (p.resultado || new Date(p.hora) > ahora) continue;
  const csv = jugados.find(x => x.local === p.equipoLocal && x.visitante === p.equipoVisitante && Math.abs(x.fecha - new Date(p.hora)) < 2 * DIA);
  if (csv) p.resultado = [csv.gl, csv.gv];
}
escribir(fichPred, guardadas);

const signoReal = (r) => (r[0] > r[1] ? '1' : r[0] === r[1] ? 'X' : '2');
const conResultado = Object.values(guardadas).filter(p => p.resultado && !p.enJuego);
const aciertos = conResultado.length
  ? { partidos: conResultado.length, acertados: conResultado.filter(p => signoReal(p.resultado) === p.signo).length, desde: conResultado.map(p => p.hora).sort()[0].slice(0, 10) }
  : null;

const datos = {
  actualizado: ahora.toISOString(),
  pesoCuotas: AJUSTES.peso_cuotas,
  arbitrosGuardados: registros.length,
  aciertos,
  partidos: salida,
};
escribir(path.join(RAIZ, 'public', 'data', 'semana.json'), datos);

console.log(`Hecho: ${salida.length} partidos.`);
for (const p of salida) console.log(`${p.hora.slice(5, 16)} ${p.competicion.padEnd(16)} ${p.local} - ${p.visitante}: ${p.prob.map(x => Math.round(x * 100)).join('/')} ${p.signo}${p.arbitro ? ' · ' + p.arbitro.nombre : ''}${p.resultado ? ' (' + p.resultado.join('-') + ')' : ''}`);
