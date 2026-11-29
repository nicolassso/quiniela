// Calcula las probabilidades de la jornada de jornada.json y deja el resultado en public/data/.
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

const RAIZ = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), '..');
const leer = (f, def) => (fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, 'utf8')) : def);
const escribir = (f, d) => { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, JSON.stringify(d, null, 1)); };
const r3 = (x) => Math.round(x * 1000) / 1000;
const r3s = (a) => a && a.map(r3);

const jornada = leer(path.join(RAIZ, 'jornada.json'));
if (!jornada?.partidos?.length) throw new Error('jornada.json no tiene partidos');
const ahora = new Date();
const fechaJ = new Date(jornada.fecha + 'T12:00:00Z');

console.log(`Jornada ${jornada.jornada}: descargando datos...`);
const { jugados, temporadaActual } = await historico(7, ahora);
const conocidos = new Set(jugados.flatMap(p => [p.local, p.visitante]));
const enTemporada = (div) => [...new Set(jugados.filter(p => p.temporada === temporadaActual && p.div === div).map(p => p.local))];
const primera = enTemporada('SP1'), segunda = enTemporada('SP2');
const fijos = await proximos();
const espn = await partidosESPN(new Date(fechaJ.getTime() - 5 * 86400000), new Date(fechaJ.getTime() + 5 * 86400000));

const mod = ajustarEquipos(jugados, ahora);
// Equipos que no juegan en Primera ni Segunda esta temporada: valoración de categoría inferior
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

const arbitrosFich = path.join(RAIZ, 'data', 'arbitros.json');
const arbitros = leer(arbitrosFich, []);
const fichJornada = path.join(RAIZ, 'public', 'data', 'jornadas', `${jornada.jornada}.json`);
const anterior = leer(fichJornada, null);

function buscarESPN(local, visitante) {
  let mejor = null, ms = 0;
  for (const e of espn) {
    const a = parecido(local, e.local), b = parecido(visitante, e.visitante);
    if (a > 0 && b > 0 && a + b > ms) { ms = a + b; mejor = e; }
  }
  return ms >= 1 ? mejor : null;
}

const cacheTitulares = new Map();
async function titularesHabituales(liga, idEquipo) {
  const k = idEquipo;
  if (cacheTitulares.has(k)) return cacheTitulares.get(k);
  const cuenta = new Map();
  const ult = await ultimosPartidos(liga, idEquipo, 5);
  for (const u of ult) {
    const t = await titulares(u.liga, u.id);
    // no sabemos de qué lado estaba: contamos los dos y nos quedamos con quien se repite
    for (const n of [...t.home, ...t.away]) cuenta.set(n, (cuenta.get(n) || 0) + 1);
  }
  const res = [...cuenta].filter(([, c]) => c >= 3).map(([n]) => n);
  cacheTitulares.set(k, res);
  return res;
}

const salida = [];
for (const [i, pj] of jornada.partidos.entries()) {
  const num = i + 1;
  const local = canonico(pj.local, conocidos) || pj.local;
  const visitante = canonico(pj.visitante, conocidos) || pj.visitante;
  const conDatos = [mod.at[local] != null, mod.at[visitante] != null];
  const ev = buscarESPN(pj.local, pj.visitante);
  const previo = anterior?.partidos?.find(p => p.num === num && p.local === pj.local && p.visitante === pj.visitante);
  const empezado = ev ? (ev.empezado || ev.fecha <= ahora) : false;

  // Resultado (si ya se jugó)
  let resultado = null;
  if (ev?.terminado && ev.gl != null) resultado = [ev.gl, ev.gv];
  else {
    const csv = jugados.find(p => p.local === local && p.visitante === visitante && Math.abs(p.fecha - fechaJ) < 6 * 86400000);
    if (csv) resultado = [csv.gl, csv.gv];
  }

  // Si el partido ya empezó, se conserva el pronóstico que había antes de empezar
  if (empezado && previo?.prob) {
    salida.push({ ...previo, resultado, enJuego: !resultado });
    continue;
  }

  // 1) Modelo de goles (tabla, forma, goles a favor y en contra)
  const [lh, la] = goles(mod, local, visitante, inferior);
  const pModelo = unoXdos(matriz(lh, la));

  // 2) Cuotas: a mano > media de casas (football-data) > ESPN
  let cuotas = null, fuenteCuotas = null;
  if (Array.isArray(pj.cuotas) && pj.cuotas.length === 3) { cuotas = pj.cuotas; fuenteCuotas = 'apuntadas a mano'; }
  else {
    const f = fijos.find(p => p.local === local && p.visitante === visitante);
    if (f?.cuotas) { cuotas = f.cuotas; fuenteCuotas = 'media de varias casas'; }
    else if (ev?.cuotas) { cuotas = ev.cuotas; fuenteCuotas = 'DraftKings (vía ESPN)'; }
  }
  const pCuotas = probsDeCuotas(cuotas);
  let prob = mezclar(pModelo, pCuotas);

  // 3) Historial entre ellos (solo informativo salvo que se le dé peso en modelo.mjs)
  const h2h = efectoH2H(jugados, local, visitante);
  prob = desplazar(prob, h2h.efecto);

  // 4) Árbitro
  const arb = efectoArbitro(arbitros, pj.arbitro, local, visitante);
  if (arb) prob = desplazar(prob, arb.efecto);

  // 5) Bajas: alineación confirmada (ESPN) o bajas apuntadas a mano
  let bajas = { fuente: null, local: [], visitante: [], efecto: 0 };
  if (ev) {
    const t = await titulares(ev.liga, ev.id);
    if (t.home.length >= 11 && t.away.length >= 11) {
      const [hl, hv] = await Promise.all([titularesHabituales(ev.liga, ev.idLocal), titularesHabituales(ev.liga, ev.idVisitante)]);
      bajas.fuente = 'alineación confirmada';
      bajas.local = hl.filter(n => !t.home.includes(n));
      bajas.visitante = hv.filter(n => !t.away.includes(n));
    }
  }
  if (!bajas.fuente && (pj.bajas_local?.length || pj.bajas_visitante?.length)) {
    bajas.fuente = 'apuntadas a mano';
    bajas.local = pj.bajas_local || []; bajas.visitante = pj.bajas_visitante || [];
  }
  bajas.efecto = efectoBajas(bajas.local.length, bajas.visitante.length);
  prob = desplazar(prob, bajas.efecto);

  // 6) Goles para el Pleno al 15 y marcador más probable, coherentes con la probabilidad final
  const [glh, gla] = golesParaProbs(prob, lh + la);
  const m = matriz(glh, gla);
  const fav = ['1', 'X', '2'][prob.indexOf(Math.max(...prob))];

  salida.push({
    num, local: pj.local, visitante: pj.visitante, equipoLocal: local, equipoVisitante: visitante,
    hora: ev?.fecha?.toISOString() || null, competicion: ev?.liga || null,
    prob: r3s(prob), probModelo: r3s(pModelo), probCuotas: r3s(pCuotas), cuotas, fuenteCuotas,
    signo: fav,
    golesEsperados: [r3(glh), r3(gla)],
    pleno: { local: r3s(pleno(m).local), visitante: r3s(pleno(m).visitante) },
    marcador: marcadorProbable(m),
    sinDatos: [!conDatos[0], !conDatos[1]],
    tabla: { local: enTabla(local), visitante: enTabla(visitante) },
    h2h: { n: h2h.n, ganaLocal: h2h.ganaLocal, empates: h2h.empates, ganaVisitante: h2h.ganaVisitante, partidos: h2h.partidos.slice(0, 5) },
    arbitro: arb,
    bajas,
    nota: pj.nota || null,
    resultado, enJuego: empezado && !resultado,
  });
}

// Árbitros: se guardan los partidos ya jugados que tenían árbitro apuntado
let nuevos = 0;
for (const [i, pj] of jornada.partidos.entries()) {
  const s = salida[i];
  if (!pj.arbitro || !s.resultado) continue;
  const clave = `${jornada.temporada}|${jornada.jornada}|${s.num}`;
  if (arbitros.some(a => a.clave === clave)) continue;
  arbitros.push({ clave, fecha: jornada.fecha, arbitro: pj.arbitro, local: s.equipoLocal, visitante: s.equipoVisitante, gl: s.resultado[0], gv: s.resultado[1] });
  nuevos++;
}
if (nuevos) escribir(arbitrosFich, arbitros);

const signoReal = (r) => (r[0] > r[1] ? '1' : r[0] === r[1] ? 'X' : '2');
const jugadosJ = salida.slice(0, 14).filter(p => p.resultado);
const datos = {
  jornada: jornada.jornada, temporada: jornada.temporada, fecha: jornada.fecha,
  actualizado: ahora.toISOString(),
  pesoCuotas: AJUSTES.peso_cuotas,
  partidos: salida,
  aciertos: jugadosJ.length ? { jugados: jugadosJ.length, acertados: jugadosJ.filter(p => signoReal(p.resultado) === p.signo).length } : null,
  avisos: salida.flatMap(p => {
    if (p.resultado) return [];
    const m = [];
    if (!p.hora) m.push('no lo encuentro en el calendario (revisa los nombres)');
    if (!p.cuotas) m.push('aún sin cuotas');
    const sd = [p.sinDatos[0] && p.local, p.sinDatos[1] && p.visitante].filter(Boolean);
    if (sd.length) m.push(`${sd.join(' y ')} sin datos (categoría inferior), se estima`);
    return m.length ? [`${p.num}. ${p.local} - ${p.visitante}: ${m.join('; ')}.`] : [];
  }),
};
escribir(fichJornada, datos);
escribir(path.join(RAIZ, 'public', 'data', 'actual.json'), datos);

// Índice de jornadas guardadas
const dir = path.join(RAIZ, 'public', 'data', 'jornadas');
const indice = fs.readdirSync(dir).filter(f => f.endsWith('.json')).map(f => {
  const d = leer(path.join(dir, f));
  return { jornada: d.jornada, temporada: d.temporada, fecha: d.fecha, aciertos: d.aciertos };
}).sort((a, b) => b.fecha.localeCompare(a.fecha));
escribir(path.join(RAIZ, 'public', 'data', 'indice.json'), indice);

console.log(`Hecho. ${salida.length} partidos.`);
for (const a of datos.avisos) console.log('  -', a);
for (const p of salida) console.log(`${String(p.num).padStart(2)} ${p.local} - ${p.visitante}: ${p.prob.map(x => Math.round(x * 100)).join(' / ')}  ${p.signo}${p.resultado ? '  (' + p.resultado.join('-') + ')' : ''}`);
