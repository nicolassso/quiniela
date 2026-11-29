// Árbitros: los lee de los PDF de designaciones que publica la RFEF (Comité Técnico de Árbitros).
// Uso normal: lo llama actualizar.mjs (mira la página de designaciones y lee los PDF nuevos).
// Para rellenar temporadas pasadas: node scripts/arbitros.mjs --historico 2025-26 2026-27
import fs from 'node:fs';
import path from 'node:path';
import { getDocumentProxy, extractText } from 'unpdf';
import { canonico, normalizar } from './equipos.mjs';

const RAIZ = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), '..');
const FICH = path.join(RAIZ, 'data', 'arbitros.json');
const WEB = 'https://rfef.es';
const AGENTE = { 'User-Agent': 'quiniela-grupo/1.0 (uso privado)' };
const espera = (ms) => new Promise(ok => setTimeout(ok, ms));

export function cargarDesignaciones() {
  return fs.existsSync(FICH) ? JSON.parse(fs.readFileSync(FICH, 'utf8')) : { pdfs: [], partidos: [] };
}
function guardar(d) { fs.mkdirSync(path.dirname(FICH), { recursive: true }); fs.writeFileSync(FICH, JSON.stringify(d, null, 1)); }

// Distancia de edición pequeña (para ESPANOL ~ ESPANYOL)
function casiIgual(a, b) {
  if (a === b) return true;
  if (a.length < 5 || b.length < 5 || Math.abs(a.length - b.length) > 1) return false;
  let i = 0, j = 0, dif = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) { i++; j++; continue; }
    if (++dif > 1) return false;
    if (a.length > b.length) i++; else if (b.length > a.length) j++; else { i++; j++; }
  }
  return dif + (a.length - i) + (b.length - j) <= 1;
}
const RELLENO = new Set(['CD', 'FC', 'CF', 'UD', 'SD', 'RC', 'CE', 'RCD', 'CLUB', 'DE', 'DEL', 'LA', 'EL', 'REAL', 'SAD', 'CP', 'AD', 'UE', 'FUTBOL', 'BALOMPIE', 'S', 'A']);
const fichas = (s) => normalizar(s).split(' ').filter(Boolean);

// Parecido entre un nombre oficial largo ("RCD Espanyol de Barcelona") y un equipo conocido
function puntuar(texto, equipo) {
  const c1 = canonico(texto), c2 = canonico(equipo);
  if (c1 && c2) return c1 === c2 ? 3 : 0;
  const ta = fichas(texto), tb = fichas(equipo);
  let p = 0;
  for (const y of tb) {
    if (ta.some(x => casiIgual(x, y) || (x.length >= 5 && y.length >= 5 && (x.startsWith(y) || y.startsWith(x))))) p += RELLENO.has(y) ? 0.3 : 1;
    else if (!RELLENO.has(y)) p -= 0.3;
  }
  const sobran = ta.filter(x => !RELLENO.has(x) && !tb.some(y => casiIgual(x, y))).length;
  return p - 0.1 * sobran;
}

function mejorEn(texto, lista) {
  let best = null, bp = 0;
  for (const u of lista) { const p = puntuar(texto, u); if (p > bp) { bp = p; best = u; } }
  return { equipo: best, puntos: bp };
}
// Primero busca entre los equipos de esa competición; si no, entre todos
function mejorEquipo(texto, universo, preferidos) {
  if (preferidos?.length) {
    const r = mejorEn(texto, preferidos);
    if (r.puntos >= 0.5) return r;
    const c = canonico(texto);
    if (c && preferidos.includes(c + ' B')) return { equipo: c + ' B', puntos: 3 };
  }
  return mejorEn(texto, universo);
}

// Lee el texto de un PDF y saca partido -> árbitro
export function leerTextoDesignacion(texto, universo, porComp = {}) {
  const out = [];
  const comp = /Primera Divisi/i.test(texto) ? 'SP1' : /Segunda Divisi/i.test(texto) ? 'SP2' : /Copa/i.test(texto) ? 'COPA' : 'OTRA';
  const re = /(\d{2})-(\d{2})-(\d{4})\s+(.+?)\s+(\d{1,2}:\d{2})\s*\n?\s*Árbitro:\s*(.+?)\s+4º/g;
  let m;
  while ((m = re.exec(texto))) {
    const [, dd, mm, yyyy, equipos, , arbitro] = m;
    const t = equipos.split(/\s+/);
    let mejor = null;
    for (let k = 1; k < t.length; k++) {
      const pref = porComp[comp];
      const a = mejorEquipo(t.slice(0, k).join(' '), universo, pref), b = mejorEquipo(t.slice(k).join(' '), universo, pref);
      const p = a.puntos + b.puntos;
      if (!mejor || p > mejor.p) mejor = { p, a, b, ta: t.slice(0, k).join(' '), tb: t.slice(k).join(' ') };
    }
    if (!mejor) continue;
    out.push({
      fecha: `${yyyy}-${mm}-${dd}`, comp,
      local: mejor.a.puntos >= 0.5 ? mejor.a.equipo : mejor.ta,
      visitante: mejor.b.puntos >= 0.5 ? mejor.b.equipo : mejor.tb,
      textoPDF: equipos.trim(),
      arbitro: arbitro.trim(),
    });
  }
  return out;
}

async function leerPDF(url) {
  const r = await fetch(url, { headers: AGENTE });
  if (!r.ok) return null;
  const pdf = await getDocumentProxy(new Uint8Array(await r.arrayBuffer()));
  return (await extractText(pdf, { mergePages: true })).text;
}

function añadir(d, nuevos, url) {
  for (const n of nuevos) {
    const i = d.partidos.findIndex(p => p.fecha === n.fecha && p.local === n.local && p.visitante === n.visitante);
    if (i >= 0) d.partidos[i] = { ...n, pdf: url }; else d.partidos.push({ ...n, pdf: url });
  }
  if (!d.pdfs.includes(url)) d.pdfs.push(url);
}

// Uso semanal: página de designaciones -> noticias nuevas -> PDF
export async function actualizarDesignaciones(universo) {
  const d = cargarDesignaciones();
  let nuevos = 0;
  try {
    const html = await (await fetch(`${WEB}/es/federacion/arbitros/designaciones`, { headers: AGENTE })).text();
    const noticias = [...new Set([...html.matchAll(/href="(\/es\/noticias\/designaciones[^"]+)"/g)].map(x => x[1]))];
    for (const n of noticias) {
      const art = await (await fetch(WEB + n, { headers: AGENTE })).text();
      const pdfs = [...new Set([...art.matchAll(/(\/sites\/default\/files\/[^"'\s<>?]*designaciones[^"'\s<>?]*\.pdf)/gi)].map(x => x[1]))];
      for (const p of pdfs) {
        const url = WEB + p;
        if (d.pdfs.includes(url)) continue;
        const texto = await leerPDF(url);
        if (texto) { const l = leerTextoDesignacion(texto, universo); añadir(d, l, url); nuevos += l.length; }
        await espera(300);
      }
    }
  } catch (e) { console.warn('Aviso árbitros:', e.message); }
  if (nuevos) guardar(d);
  return { datos: d, nuevos };
}

// Relleno de temporadas pasadas probando los nombres de archivo habituales
async function historico(temporadas, universo) {
  const d = cargarDesignaciones();
  const dias = ['lunes', 'martes', 'miercoles', 'jueves', 'viernes', 'sabado', 'domingo'];
  for (const t of temporadas) {
    for (const [div, max] of [['1a', 38], ['2a', 42]]) {
      let vaciasSeguidas = 0;
      for (let j = 1; j <= max && vaciasSeguidas < 2; j++) {
        let hay = false;
        for (const dia of dias) {
          for (const suf of ['', '_0']) {
            const url = `${WEB}/sites/default/files/designaciones_${div}_division_masculina_-_temp_${t}_-_jornada_${j}_${dia}${suf}.pdf`;
            if (d.pdfs.includes(url)) { hay = true; continue; }
            const texto = await leerPDF(url).catch(() => null);
            await espera(150);
            if (!texto) continue;
            hay = true;
            añadir(d, leerTextoDesignacion(texto, universo), url);
          }
        }
        vaciasSeguidas = hay ? 0 : vaciasSeguidas + 1;
        console.log(`${t} ${div} jornada ${j}: ${hay ? 'ok' : 'sin PDF'} (total ${d.partidos.length})`);
      }
      guardar(d);
    }
  }
}

if (process.argv[2] === '--historico') {
  const { historico: hist } = await import('./datos.mjs');
  const { jugados } = await hist(3);
  const universo = [...new Set(jugados.flatMap(p => [p.local, p.visitante]))];
  await historico(process.argv.slice(3), universo);
}
