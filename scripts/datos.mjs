// Descarga de datos: football-data.co.uk (resultados y cuotas) y ESPN (partidos, alineaciones).
import fs from 'node:fs';
import path from 'node:path';

const RAIZ = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), '..');
const CACHE = path.join(RAIZ, 'data', 'historico');

async function bajar(url, intentos = 3) {
  for (let i = 1; ; i++) {
    try {
      const r = await fetch(url, { headers: { 'User-Agent': 'quiniela-grupo/1.0' } });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      return await r.text();
    } catch (e) {
      if (i >= intentos) throw new Error(`${url}: ${e.message}`);
      await new Promise(ok => setTimeout(ok, 1500 * i));
    }
  }
}

export function codigoTemporada(fecha = new Date()) {
  const y = fecha.getUTCFullYear() % 100, m = fecha.getUTCMonth() + 1;
  const ini = m >= 7 ? y : y - 1;
  return String(ini).padStart(2, '0') + String(ini + 1).padStart(2, '0');
}

function temporadaAnterior(cod, n) {
  const ini = (Number(cod.slice(0, 2)) - n + 100) % 100;
  return String(ini).padStart(2, '0') + String((ini + 1) % 100).padStart(2, '0');
}

function num(x) { const v = parseFloat(x); return Number.isFinite(v) ? v : null; }

function fechaFD(d, t) {
  // dd/mm/yyyy (o yy). La hora de football-data es la de Reino Unido; basta para ordenar.
  const [dd, mm, yy] = d.split('/');
  const y = yy.length === 2 ? 2000 + Number(yy) : Number(yy);
  return new Date(Date.UTC(y, Number(mm) - 1, Number(dd), ...(t ? t.split(':').map(Number) : [12, 0])));
}

export function leerCSV(texto, div) {
  const lineas = texto.replace(/^﻿/, '').split(/\r?\n/).filter(l => l.trim());
  if (!lineas.length) return [];
  const cab = lineas[0].split(',');
  const out = [];
  for (const l of lineas.slice(1)) {
    const c = l.split(','), f = {};
    cab.forEach((k, i) => { f[k] = c[i]; });
    if (!f.HomeTeam || !f.Date) continue;
    if (div && f.Div !== div) continue;
    const cuota = (p) => {
      const h = num(f[p + 'H']), d = num(f[p + 'D']), a = num(f[p + 'A']);
      return h && d && a ? [h, d, a] : null;
    };
    out.push({
      div: f.Div,
      fecha: fechaFD(f.Date, f.Time),
      local: f.HomeTeam.trim(),
      visitante: f.AwayTeam.trim(),
      gl: num(f.FTHG), gv: num(f.FTAG),
      // cuotas: media de casas; si no, Bet365. Las de cierre (C) si existen.
      cuotas: cuota('AvgC') || cuota('Avg') || cuota('B365C') || cuota('B365'),
      cuotasApertura: cuota('Avg') || cuota('B365'),
      arbitro: f.Referee || null,
    });
  }
  return out;
}

// Partidos jugados de Primera y Segunda, esta temporada y `atras` anteriores
export async function historico(atras = 7, hoy = new Date()) {
  fs.mkdirSync(CACHE, { recursive: true });
  const actual = codigoTemporada(hoy);
  const todos = [];
  for (let n = 0; n <= atras; n++) {
    const t = temporadaAnterior(actual, n);
    for (const div of ['SP1', 'SP2']) {
      const fich = path.join(CACHE, `${t}_${div}.csv`);
      let texto;
      if (n > 0 && fs.existsSync(fich)) texto = fs.readFileSync(fich, 'utf8');
      else {
        try {
          texto = await bajar(`https://www.football-data.co.uk/mmz4281/${t}/${div}.csv`);
          if (n > 0) fs.writeFileSync(fich, texto);
        } catch (e) { console.warn('Aviso:', e.message); continue; }
      }
      for (const p of leerCSV(texto)) { p.temporada = t; todos.push(p); }
    }
  }
  const jugados = todos.filter(p => p.gl !== null && p.gv !== null);
  jugados.sort((a, b) => a.fecha - b.fecha);
  return { jugados, temporadaActual: actual };
}

// Próximos partidos con cuotas (media de varias casas)
export async function proximos() {
  try {
    const t = await bajar('https://www.football-data.co.uk/fixtures.csv');
    return leerCSV(t).filter(p => p.div === 'SP1' || p.div === 'SP2');
  } catch (e) { console.warn('Aviso:', e.message); return []; }
}

// ---------- ESPN ----------
const ESPN = 'https://site.api.espn.com/apis/site/v2/sports/soccer';
export const LIGAS_ESPN = ['esp.1', 'esp.2', 'esp.copa_del_rey', 'esp.super_cup'];

async function json(url) {
  try { return JSON.parse(await bajar(url)); } catch (e) { console.warn('Aviso:', e.message); return null; }
}

function ymd(d) { return d.toISOString().slice(0, 10).replace(/-/g, ''); }

function deAmericana(x) {
  if (x == null) return null;
  const v = parseFloat(String(x).replace('+', ''));
  if (!Number.isFinite(v) || v === 0) return null;
  return v > 0 ? 1 + v / 100 : 1 + 100 / -v;
}

function eventoESPN(e, liga) {
  const c = e.competitions?.[0] || {};
  const loc = c.competitors?.find(x => x.homeAway === 'home');
  const vis = c.competitors?.find(x => x.homeAway === 'away');
  const ml = c.odds?.[0]?.moneyline;
  let cuotas = null;
  if (ml) {
    const q = ['home', 'draw', 'away'].map(k => deAmericana(ml[k]?.close?.odds ?? ml[k]?.open?.odds));
    if (q.every(Boolean)) cuotas = q;
  }
  const estado = e.status?.type || c.status?.type || {};
  return {
    id: e.id, liga,
    fecha: new Date(e.date),
    local: loc?.team?.displayName, visitante: vis?.team?.displayName,
    idLocal: loc?.team?.id, idVisitante: vis?.team?.id,
    terminado: !!estado.completed,
    empezado: estado.state === 'in' || estado.state === 'post',
    gl: loc?.score != null ? Number(loc.score) : null,
    gv: vis?.score != null ? Number(vis.score) : null,
    cuotas,
  };
}

// Todos los partidos españoles que ESPN tiene entre dos fechas
export async function partidosESPN(desde, hasta) {
  const out = [];
  for (const liga of LIGAS_ESPN) {
    for (let d = new Date(desde); d <= hasta; d = new Date(d.getTime() + 86400000)) {
      const j = await json(`${ESPN}/${liga}/scoreboard?dates=${ymd(d)}`);
      for (const e of j?.events || []) out.push(eventoESPN(e, liga));
    }
  }
  return out;
}

// Titulares de un partido (si ya se conocen) -> {home:[nombres], away:[nombres]}
export async function titulares(liga, idEvento) {
  const j = await json(`${ESPN}/${liga}/summary?event=${idEvento}`);
  const out = { home: [], away: [] };
  for (const r of j?.rosters || []) {
    const lista = (r.roster || []).filter(p => p.starter).map(p => p.athlete?.displayName).filter(Boolean);
    out[r.homeAway] = lista;
  }
  return out;
}

// Últimos partidos de liga de un equipo en ESPN (para saber quién suele ser titular)
export async function ultimosPartidos(liga, idEquipo, n = 5) {
  const ligaLiga = liga.startsWith('esp.copa') || liga.startsWith('esp.super') ? null : liga;
  const ligas = ligaLiga ? [ligaLiga] : ['esp.1', 'esp.2'];
  for (const l of ligas) {
    const j = await json(`${ESPN}/${l}/teams/${idEquipo}/schedule`);
    const ev = (j?.events || []).filter(e => e.competitions?.[0]?.status?.type?.completed);
    if (ev.length) return ev.slice(-n).map(e => ({ liga: l, id: e.id }));
  }
  return [];
}
