'use strict';
const SIG = ['1', 'X', '2'];
const COMP = { 'esp.1': 'LaLiga', 'esp.2': 'Segunda', 'esp.copa_del_rey': 'Copa del Rey', 'esp.super_cup': 'Supercopa' };
let datos = null, filtro = 'todos', texto = '';
const abiertos = new Set();

const $ = (s) => document.querySelector(s);
const pc = (x) => (x == null ? '–' : Math.round(x * 100) + '%');
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const fondo = (p) => `background: rgba(25,135,84,${(0.08 + p * 0.8).toFixed(2)}); color: ${p > 0.5 ? '#fff' : 'inherit'}`;
const sinAcentos = (s) => String(s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const signoReal = (r) => (r[0] > r[1] ? '1' : r[0] === r[1] ? 'X' : '2');
const horaTxt = (iso) => new Date(iso).toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Madrid' });
const diaTxt = (iso) => new Date(iso).toLocaleDateString('es-ES', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'Europe/Madrid' });

// Fijo, doble o triple según lo abierto que esté el partido
function sugerencia(p) {
  const o = [0, 1, 2].sort((a, b) => p[b] - p[a]);
  if (p[o[0]] >= 0.5) return { tipo: 'fijo', signos: SIG[o[0]] };
  if (p[o[0]] + p[o[1]] >= 0.75) return { tipo: 'doble', signos: o.slice(0, 2).sort().map(k => SIG[k]).join('') };
  return { tipo: 'triple', signos: '1X2' };
}

function racha(r) { return r ? `<span class="racha">${r.map(x => `<span class="${x}">${x}</span>`).join('')}</span>` : ''; }

function detalle(p) {
  let h = `<div class="bloque"><h3>Probabilidades</h3><table class="mini"><tr><th></th><th>1</th><th>X</th><th>2</th></tr>`;
  for (const [n, v] of [['Casas de apuestas', p.probCuotas], ['Modelo (tabla y forma)', p.probModelo], ['Probabilidad final', p.prob]])
    h += `<tr class="${n.startsWith('Prob') ? 'final' : ''}"><td>${n}</td>${[0, 1, 2].map(i => `<td>${v ? pc(v[i]) : '–'}</td>`).join('')}</tr>`;
  h += `</table>`;
  h += p.cuotas ? `<div class="peq">Cuotas ${p.cuotas.map(c => c.toFixed(2)).join(' · ')} (${esc(p.fuenteCuotas)})</div>` : `<div class="peq">Aún no hay cuotas: solo cuenta el modelo.</div>`;
  h += `</div>`;

  const fila = (n, v) => { const m = v.indexOf(Math.max(...v)); return `<tr><td>${esc(n)}</td>${v.map((x, k) => `<td class="${k === m ? 'fuerte' : ''}">${pc(x)}</td>`).join('')}</tr>`; };
  const elige = (v) => ['0', '1', '2', 'M'][v.indexOf(Math.max(...v))];
  h += `<div class="bloque"><h3>Pleno al 15 (si es el partido 15)</h3><table class="mini"><tr><th>Goles</th><th>0</th><th>1</th><th>2</th><th>M</th></tr>${fila(p.local, p.pleno.local)}${fila(p.visitante, p.pleno.visitante)}</table>
    <div class="peq">Pronóstico ${elige(p.pleno.local)} - ${elige(p.pleno.visitante)} · marcador más probable ${p.marcador.goles.join('-')} (${pc(p.marcador.prob)}) · M = 3 o más</div></div>`;

  const t = p.tabla || {};
  h += `<div class="bloque"><h3>Clasificación</h3><table class="mini">`;
  for (const [lado, nombre, sd] of [['local', p.local, p.sinDatos?.[0]], ['visitante', p.visitante, p.sinDatos?.[1]]]) {
    const f = t[lado];
    h += f ? `<tr><td>${esc(nombre)}</td><td>${f.pos}º ${f.division}</td><td>${f.pts} pts</td><td>${f.gf}-${f.gc}</td><td>${racha(f.racha)}</td></tr>`
      : `<tr><td>${esc(nombre)}</td><td colspan="4">${sd ? 'Categoría inferior (sin datos, se estima)' : '–'}</td></tr>`;
  }
  h += `</table></div>`;

  const a = p.arbitro;
  h += `<div class="bloque"><h3>Árbitro</h3>`;
  if (!a) h += `<div class="peq">La RFEF aún no lo ha publicado (suele hacerlo 2 o 3 días antes).</div>`;
  else {
    h += `<div><b>${esc(a.nombre)}</b> · ${a.partidos} partidos suyos en las dos últimas temporadas${a.pct ? ` · 1 ${pc(a.pct[0])}, X ${pc(a.pct[1])}, 2 ${pc(a.pct[2])}` : ''}</div>`;
    const eq = (n, r) => r.partidos ? `<div>${esc(n)} con él: ${r.ganados}G ${r.empatados}E ${r.perdidos}P</div>` : '';
    h += eq(p.local, a.local) + eq(p.visitante, a.visitante);
    h += `<div class="peq">Efecto en el pronóstico: ${a.efecto > 0 ? '+' : ''}${(a.efecto * 100).toFixed(1)} puntos hacia el ${a.efecto >= 0 ? '1' : '2'} (con pocos partidos cuenta poco).</div>`;
  }
  h += `</div>`;

  const b = p.bajas || {};
  h += `<div class="bloque"><h3>Bajas</h3>`;
  if (b.fuente) {
    h += `<div class="peq">Titulares habituales que no salen (${esc(b.fuente)})</div>`;
    h += `<div>${esc(p.local)}: ${b.local.length ? b.local.map(n => `<span class="etq">${esc(n)}</span>`).join('') : 'ninguna'}</div>`;
    h += `<div>${esc(p.visitante)}: ${b.visitante.length ? b.visitante.map(n => `<span class="etq">${esc(n)}</span>`).join('') : 'ninguna'}</div>`;
  } else h += `<div class="peq">La alineación sale 1 hora antes del partido; entonces se comprueba quién falta.</div>`;
  h += `</div>`;

  const hh = p.h2h || {};
  h += `<div class="bloque"><h3>Historial entre ellos</h3>`;
  if (!hh.n) h += `<div class="peq">No hay partidos entre ellos en Primera ni Segunda desde 2019.</div>`;
  else {
    h += `<div>Últimos ${hh.n}: ${esc(p.local)} ${hh.ganaLocal} · empates ${hh.empates} · ${esc(p.visitante)} ${hh.ganaVisitante}</div><table class="mini">`;
    for (const x of hh.partidos) h += `<tr><td>${x.fecha.slice(0, 4)}</td><td>${esc(x.local)}</td><td>${x.gl}-${x.gv}</td><td>${esc(x.visitante)}</td></tr>`;
    h += `</table>`;
  }
  return h + `</div>`;
}

function pintar() {
  const lista = datos.partidos.filter(p => {
    if (filtro === 'copa' && !p.competicion.includes('copa') && !p.competicion.includes('super')) return false;
    if (filtro !== 'todos' && filtro !== 'copa' && p.competicion !== filtro) return false;
    if (texto && !sinAcentos(p.local + ' ' + p.visitante).includes(texto)) return false;
    return true;
  });
  let html = '', dia = '';
  for (const p of lista) {
    const d = diaTxt(p.hora);
    if (d !== dia) {
      if (dia) html += '</tbody></table>';
      html += `<h3 class="dia">${d}</h3><table><thead><tr><th class="izq">Partido</th><th>1</th><th>X</th><th>2</th><th>Signo</th></tr></thead><tbody>`;
      dia = d;
    }
    const s = sugerencia(p.prob);
    const real = p.resultado && !p.enJuego ? signoReal(p.resultado) : null;
    const clase = real ? (real === p.signo ? 'ok' : 'ko') : '';
    html += `<tr class="fila" data-id="${p.id}">
      <td class="partido izq">${esc(p.local)} - ${esc(p.visitante)}${p.resultado ? `<span class="res">${p.resultado.join('-')}</span>` : ''}${p.enJuego ? ' <span class="vivo">EN JUEGO</span>' : ''}
        <small>${horaTxt(p.hora)} · ${esc(COMP[p.competicion] || p.competicion)}${p.arbitro ? ' · ' + esc(p.arbitro.nombre) : ''}</small></td>
      ${p.prob.map((x, k) => `<td class="pct ${SIG[k] === p.signo ? 'elegido' : ''}" style="${fondo(x)}">${pc(x)}</td>`).join('')}
      <td class="signo ${clase}">${p.signo}${s.tipo !== 'fijo' && !real ? `<small>${s.tipo} ${s.signos}</small>` : ''}</td></tr>`;
    if (abiertos.has(p.id)) html += `<tr class="detalle"><td colspan="5">${detalle(p)}</td></tr>`;
  }
  if (dia) html += '</tbody></table>';
  $('#lista').innerHTML = html || '<p class="ayuda">No hay partidos con ese filtro.</p>';

  const a = datos.aciertos;
  $('#resumen').innerHTML = a ? `Aciertos del signo desde el ${new Date(a.desde).toLocaleDateString('es-ES')}: <b>${a.acertados} de ${a.partidos}</b> (${pc(a.acertados / a.partidos)}).` : '';
  $('#actualizado').textContent = 'Actualizado: ' + new Date(datos.actualizado).toLocaleString('es-ES', { timeZone: 'Europe/Madrid' });
  $('#pesoCuotas').textContent = Math.round((datos.pesoCuotas ?? 0.9) * 100);
}

async function inicio() {
  datos = await (await fetch('data/semana.json?t=' + Date.now())).json();
  pintar();
}

document.querySelectorAll('#filtros button').forEach(b => b.addEventListener('click', () => {
  document.querySelectorAll('#filtros button').forEach(x => x.classList.toggle('activo', x === b));
  filtro = b.dataset.f; pintar();
}));
$('#buscar').addEventListener('input', e => { texto = sinAcentos(e.target.value.trim()); pintar(); });
$('#lista').addEventListener('click', e => {
  const tr = e.target.closest('tr.fila'); if (!tr) return;
  const id = tr.dataset.id;
  abiertos.has(id) ? abiertos.delete(id) : abiertos.add(id);
  pintar();
});
inicio();
