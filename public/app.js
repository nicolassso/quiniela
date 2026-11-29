'use strict';
const TIPOS = {
  basico: { dobles: 0, triples: 0, texto: 'Un solo signo por partido: el más probable.' },
  medio: { dobles: 4, triples: 0, texto: '4 dobles en los partidos más dudosos.' },
  valiente: { dobles: 4, triples: 2, texto: '4 dobles y 2 triples en los partidos más abiertos.' },
};
const SIG = ['1', 'X', '2'];
let datos = null, tipo = 'basico';
const abiertos = new Set();

const $ = (s) => document.querySelector(s);
const pc = (x) => (x == null ? '–' : Math.round(x * 100) + '%');
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const fondo = (p) => `background: rgba(25,135,84,${(0.08 + p * 0.8).toFixed(2)}); color: ${p > 0.5 ? '#fff' : 'inherit'}`;

function elegirSignos(probs, dobles, triples) {
  const signos = probs.map(p => [SIG[p.indexOf(Math.max(...p))]]);
  const idx = [...probs.keys()];
  const trip = new Set(idx.slice().sort((a, b) => Math.max(...probs[a]) - Math.max(...probs[b])).slice(0, triples));
  trip.forEach(i => { signos[i] = SIG.slice(); });
  const ganancia = (p) => p.slice().sort((x, y) => y - x)[1];
  idx.filter(i => !trip.has(i)).sort((a, b) => ganancia(probs[b]) - ganancia(probs[a])).slice(0, dobles).forEach(i => {
    const p = probs[i];
    signos[i] = [0, 1, 2].sort((a, b) => p[b] - p[a]).slice(0, 2).sort().map(k => SIG[k]);
  });
  return signos.map(s => s.join(''));
}

const signoReal = (r) => (r[0] > r[1] ? '1' : r[0] === r[1] ? 'X' : '2');
const hora = (iso) => iso ? new Date(iso).toLocaleString('es-ES', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Madrid' }) : '';
const COMP = { 'esp.1': 'LaLiga', 'esp.2': 'Segunda', 'esp.copa_del_rey': 'Copa del Rey', 'esp.super_cup': 'Supercopa' };

function racha(r) { return r ? `<span class="racha">${r.map(x => `<span class="${x}">${x}</span>`).join('')}</span>` : ''; }

function detalle(p) {
  const filas = [
    ['Casas de apuestas', p.probCuotas],
    ['Modelo (tabla y forma)', p.probModelo],
    ['Probabilidad final', p.prob],
  ];
  let h = `<div class="bloque"><h3>Probabilidades</h3><table class="mini"><tr><th></th><th>1</th><th>X</th><th>2</th></tr>`;
  for (const [n, v] of filas) h += `<tr class="${n.startsWith('Prob') ? 'final' : ''}"><td>${n}</td>${[0, 1, 2].map(i => `<td>${v ? pc(v[i]) : '–'}</td>`).join('')}</tr>`;
  h += `</table>`;
  if (p.cuotas) h += `<div class="peq">Cuotas ${p.cuotas.map(c => c.toFixed(2)).join(' · ')} (${esc(p.fuenteCuotas)})</div>`;
  else h += `<div class="peq">Aún no hay cuotas: solo cuenta el modelo.</div>`;
  h += `</div>`;

  const t = p.tabla || {};
  h += `<div class="bloque"><h3>Clasificación</h3><table class="mini">`;
  for (const [lado, nombre, sd] of [['local', p.local, p.sinDatos?.[0]], ['visitante', p.visitante, p.sinDatos?.[1]]]) {
    const f = t[lado];
    h += f ? `<tr><td>${esc(nombre)}</td><td>${f.pos}º ${f.division}</td><td>${f.pts} pts</td><td>${f.gf}-${f.gc}</td><td>${racha(f.racha)}</td></tr>`
      : `<tr><td>${esc(nombre)}</td><td colspan="4">${sd ? 'Categoría inferior (sin datos)' : '–'}</td></tr>`;
  }
  h += `</table></div>`;

  const b = p.bajas || {};
  h += `<div class="bloque"><h3>Bajas</h3>`;
  if (b.fuente) {
    h += `<div class="peq">${esc(b.fuente)}</div>`;
    h += `<div>${esc(p.local)}: ${b.local.length ? b.local.map(n => `<span class="etq">${esc(n)}</span>`).join('') : 'ninguna'}</div>`;
    h += `<div>${esc(p.visitante)}: ${b.visitante.length ? b.visitante.map(n => `<span class="etq">${esc(n)}</span>`).join('') : 'ninguna'}</div>`;
  } else h += `<div class="peq">La alineación sale 1 hora antes del partido; entonces se comprueba quién falta.</div>`;
  h += `</div>`;

  const a = p.arbitro;
  h += `<div class="bloque"><h3>Árbitro</h3>`;
  if (!a) h += `<div class="peq">Sin apuntar.</div>`;
  else {
    h += `<div><b>${esc(a.nombre)}</b> · ${a.partidos} partidos guardados${a.pct ? ` · con él: 1 ${pc(a.pct[0])}, X ${pc(a.pct[1])}, 2 ${pc(a.pct[2])}` : ''}</div>`;
    const eq = (n, r) => r.partidos ? `<div>${esc(n)}: ${r.ganados}G ${r.empatados}E ${r.perdidos}P en ${r.partidos}</div>` : '';
    h += eq(p.local, a.local) + eq(p.visitante, a.visitante);
    if (!a.efecto) h += `<div class="peq">Todavía no hay bastantes partidos suyos para que cuente.</div>`;
  }
  h += `</div>`;

  const hh = p.h2h || {};
  h += `<div class="bloque"><h3>Historial entre ellos</h3>`;
  if (!hh.n) h += `<div class="peq">No hay partidos entre ellos en Primera ni Segunda desde 2019.</div>`;
  else {
    h += `<div>Últimos ${hh.n}: ${esc(p.local)} ${hh.ganaLocal} · empates ${hh.empates} · ${esc(p.visitante)} ${hh.ganaVisitante}</div><table class="mini">`;
    for (const x of hh.partidos) h += `<tr><td>${x.fecha.slice(0, 4)}</td><td>${esc(x.local)}</td><td>${x.gl}-${x.gv}</td><td>${esc(x.visitante)}</td></tr>`;
    h += `</table>`;
  }
  h += `</div>`;
  h += `<div class="bloque"><h3>Marcador más probable</h3>${p.marcador.goles.join('-')} (${pc(p.marcador.prob)}) · goles esperados ${p.golesEsperados.map(x => x.toFixed(1)).join(' - ')}</div>`;
  if (p.nota) h += `<div class="bloque"><h3>Nota</h3>${esc(p.nota)}</div>`;
  return h;
}

function pintar() {
  const ps = datos.partidos;
  const t = TIPOS[tipo];
  $('#ayudaTipo').textContent = t.texto;
  const signos = elegirSignos(ps.slice(0, 14).map(p => p.prob), t.dobles, t.triples);
  let html = '';
  let ok = 0, jug = 0;
  ps.forEach((p, i) => {
    const s = i < 14 ? signos[i] : p.signo;
    const real = p.resultado ? signoReal(p.resultado) : null;
    if (real && i < 14) { jug++; if (s.includes(real)) ok++; }
    const clase = real ? (s.includes(real) ? 'ok' : 'ko') : '';
    const info = [COMP[p.competicion], hora(p.hora)].filter(Boolean).join(' · ');
    html += `<tr class="fila" data-i="${i}"><td class="num">${p.num}</td>
      <td class="partido izq">${esc(p.local)} - ${esc(p.visitante)}${p.resultado ? `<span class="res">${p.resultado.join('-')}</span>` : ''}${p.enJuego ? ' <span class="vivo">EN JUEGO</span>' : ''}<small>${esc(info)}</small></td>
      ${p.prob.map((x, k) => `<td class="pct ${s.includes(SIG[k]) && i < 14 ? 'elegido' : ''}" style="${fondo(x)}">${pc(x)}</td>`).join('')}
      <td class="signo ${clase}">${i < 14 ? s : 'P15'}</td></tr>`;
    if (abiertos.has(i)) html += `<tr class="detalle"><td colspan="6">${detalle(p)}</td></tr>`;
  });
  $('#tabla tbody').innerHTML = html;

  const p15 = ps[14];
  if (p15?.pleno) {
    const fila = (n, v) => {
      const m = v.indexOf(Math.max(...v));
      return `<tr><td class="izq">${esc(n)}</td>${v.map((x, k) => `<td class="pct ${k === m ? 'elegido' : ''}" style="${fondo(x)}">${pc(x)}</td>`).join('')}</tr>`;
    };
    const elige = (v) => ['0', '1', '2', 'M'][v.indexOf(Math.max(...v))];
    $('#pleno').innerHTML = `<h2>Pleno al 15 · ${esc(p15.local)} - ${esc(p15.visitante)}</h2>
      <table><thead><tr><th class="izq">Goles</th><th>0</th><th>1</th><th>2</th><th>M</th></tr></thead>
      <tbody>${fila(p15.local, p15.pleno.local)}${fila(p15.visitante, p15.pleno.visitante)}</tbody></table>
      <p class="ayuda">Pronóstico: <b>${elige(p15.pleno.local)} - ${elige(p15.pleno.visitante)}</b> (M = 3 o más goles)</p>`;
  }
  const apuestas = signos.reduce((n, s) => n * s.length, 1);
  $('#resumen').innerHTML = `<b>${apuestas}</b> apuesta${apuestas > 1 ? 's' : ''} con este tipo.` +
    (jug ? ` Aciertos hasta ahora: <b>${ok} de ${jug}</b>.` : '');

  const av = datos.avisos || [];
  $('#avisos').innerHTML = av.length ? `<h2>Avisos</h2><ul>${av.map(a => `<li>${esc(a)}</li>`).join('')}</ul>` : '';
  $('#subtitulo').textContent = `Jornada ${datos.jornada} · temporada ${datos.temporada} · ${new Date(datos.fecha + 'T12:00:00Z').toLocaleDateString('es-ES', { day: 'numeric', month: 'long', year: 'numeric' })}`;
  $('#actualizado').textContent = 'Actualizado: ' + new Date(datos.actualizado).toLocaleString('es-ES', { timeZone: 'Europe/Madrid' });
  $('#pesoCuotas').textContent = Math.round((datos.pesoCuotas ?? 0.9) * 100);
}

async function cargar(j) {
  const url = j ? `data/jornadas/${j}.json` : 'data/actual.json';
  datos = await (await fetch(url + '?t=' + Date.now())).json();
  abiertos.clear();
  pintar();
}

async function inicio() {
  try {
    const ind = await (await fetch('data/indice.json?t=' + Date.now())).json();
    $('#selJornada').innerHTML = ind.map(x => `<option value="${x.jornada}">Jornada ${x.jornada}${x.aciertos ? ` (${x.aciertos.acertados}/${x.aciertos.jugados})` : ''}</option>`).join('');
  } catch { /* sin índice */ }
  await cargar();
  $('#selJornada').value = datos.jornada;
}

$('#selJornada').addEventListener('change', e => cargar(e.target.value));
document.querySelectorAll('.tipos button').forEach(b => b.addEventListener('click', () => {
  document.querySelectorAll('.tipos button').forEach(x => x.classList.toggle('activo', x === b));
  tipo = b.dataset.tipo; pintar();
}));
$('#tabla tbody').addEventListener('click', e => {
  const tr = e.target.closest('tr.fila'); if (!tr) return;
  const i = Number(tr.dataset.i);
  abiertos.has(i) ? abiertos.delete(i) : abiertos.add(i);
  pintar();
});
inicio();
