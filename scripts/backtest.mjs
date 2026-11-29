// Prueba el sistema con temporadas pasadas: ¿cuánto acierta cada fuente y qué pesos van mejor?
// Uso: node scripts/backtest.mjs [temporada, p. ej. 2526]
import { historico } from './datos.mjs';
import { ajustarEquipos, matriz, unoXdos, probsDeCuotas, mezclar, desplazar, goles, equipoInferior } from './modelo.mjs';
import { efectoH2H } from './factores.mjs';

const objetivo = process.argv[2] || '2526';
const { jugados } = await historico(8, new Date());
if (process.env.APERTURA) jugados.forEach(p => { p.cuotas = p.cuotasApertura; });
const prueba = jugados.filter(p => p.temporada === objetivo && p.cuotas && p.fecha.getUTCMonth() !== 7);
console.log(`Temporada ${objetivo}: ${prueba.length} partidos con cuotas`);

const semanas = new Map();
for (const p of prueba) {
  const k = Math.floor(p.fecha / (7 * 86400000));
  if (!semanas.has(k)) semanas.set(k, []);
  semanas.get(k).push(p);
}

const pesos = [0, 0.5, 0.6, 0.7, 0.8, 0.9, 1];
const ll = Object.fromEntries(pesos.map(w => [w, 0]));
let llH2H = 0, aciertos = 0, n = 0;
const res = (p) => (p.gl > p.gv ? 0 : p.gl === p.gv ? 1 : 2);

for (const [k, lista] of semanas) {
  const corte = new Date(k * 7 * 86400000);
  const mod = ajustarEquipos(jugados, corte);
  const seg = [...new Set(jugados.filter(p => p.div === 'SP2' && p.temporada === objetivo).map(p => p.local))];
  const inf = equipoInferior(mod, seg);
  for (const p of lista) {
    const [lh, la] = goles(mod, p.local, p.visitante, inf);
    const pm = unoXdos(matriz(lh, la));
    const pc = probsDeCuotas(p.cuotas);
    const r = res(p);
    for (const w of pesos) ll[w] -= Math.log(mezclar(pm, pc, w)[r]);
    const base = mezclar(pm, pc, 0.7);
    const h = efectoH2H(jugados.filter(x => x.fecha < corte), p.local, p.visitante);
    llH2H -= Math.log(desplazar(base, h.efecto)[r]);
    if (base.indexOf(Math.max(...base)) === r) aciertos++;
    n++;
  }
}
console.log('Pérdida logarítmica media (más bajo = mejor):');
for (const w of pesos) console.log(`  peso cuotas ${w.toFixed(1)}: ${(ll[w] / n).toFixed(4)}`);
console.log(`  0.7 + historial entre ellos: ${(llH2H / n).toFixed(4)}`);
console.log(`Acierto del signo más probable (peso 0.7): ${(100 * aciertos / n).toFixed(1)} %`);
