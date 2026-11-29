// Nombres de equipos: los pasa todos a un nombre único (el de football-data.co.uk).

export function normalizar(s) {
  return String(s || '')
    .normalize('NFD').replace(/[̀-ͯ]/g, '')
    .toUpperCase()
    .replace(/Ç/g, 'C')
    .replace(/[.\-_'’]/g, ' ')
    .replace(/[^A-Z0-9 ]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

// nombre de football-data -> otras formas de escribirlo (quiniela, ESPN...)
const ALIAS = {
  'Alaves': ['DEPORTIVO ALAVES'],
  'Ath Bilbao': ['ATHLETIC', 'ATHLETIC CLUB', 'ATH CLUB', 'ATHLETIC BILBAO', 'BILBAO', 'ATH BILBAO'],
  'Ath Madrid': ['AT MADRID', 'ATL MADRID', 'ATLETICO', 'ATLETICO MADRID', 'ATLETICO DE MADRID', 'ATM'],
  'Barcelona': ['BARCA', 'FC BARCELONA'],
  'Betis': ['REAL BETIS', 'R BETIS'],
  'Celta': ['CELTA VIGO', 'RC CELTA', 'CELTA DE VIGO'],
  'Espanol': ['ESPANYOL', 'RCD ESPANYOL'],
  'La Coruna': ['DEPORTIVO', 'DEPOR', 'DEPORTIVO LA CORUNA', 'DEPORTIVO CORUNA', 'R C DEPORTIVO', 'RC DEPORTIVO', 'CORUNA'],
  'Real Madrid': ['R MADRID'],
  'Santander': ['RACING', 'RACING SANTANDER', 'R SANTANDER', 'RACING S'],
  'Sociedad': ['R SOCIEDAD', 'REAL SOCIEDAD'],
  'Vallecano': ['RAYO', 'RAYO VALLECANO'],
  'Andorra': ['FC ANDORRA'],
  'Celta B': ['CELTA FORTUNA', 'RC CELTA FORTUNA', 'CELTA B'],
  'Las Palmas': ['UD LAS PALMAS', 'U D LAS PALMAS'],
  'Oviedo': ['R OVIEDO', 'REAL OVIEDO'],
  'Sabadell': ['CD SABADELL', 'CE SABADELL'],
  'Sociedad B': ['R SOCIEDAD B', 'REAL SOCIEDAD B', 'REAL SOCIEDAD II', 'SANSE'],
  'Sp Gijon': ['SPORTING', 'SPORTING GIJON', 'GIJON', 'SP GIJON'],
  'Valladolid': ['R VALLADOLID', 'REAL VALLADOLID'],
  'Zaragoza': ['R ZARAGOZA', 'REAL ZARAGOZA'],
  'Cartagena': ['FC CARTAGENA'],
  'Mirandes': ['CD MIRANDES'],
  'Huesca': ['SD HUESCA'],
  'Leganes': ['CD LEGANES'],
  'Almeria': ['UD ALMERIA'],
  'Girona': ['GIRONA FC'],
  'Mallorca': ['RCD MALLORCA'],
  'Cadiz': ['CADIZ CF'],
  'Granada': ['GRANADA CF'],
  'Tenerife': ['CD TENERIFE'],
  'Eibar': ['SD EIBAR'],
  'Burgos': ['BURGOS CF'],
  'Malaga': ['MALAGA CF'],
};

const MAPA = new Map();
for (const [canon, lista] of Object.entries(ALIAS)) {
  MAPA.set(normalizar(canon), canon);
  for (const a of lista) MAPA.set(normalizar(a), canon);
}

// Palabras que no sirven para distinguir equipos
const RELLENO = new Set(['CD', 'FC', 'CF', 'UD', 'SD', 'RC', 'CE', 'RCD', 'CLUB', 'DE', 'R', 'REAL', 'C', 'D', 'SAD', 'CP', 'AD', 'UE', 'RIVER', 'ATL', 'AT']);

export function canonico(nombre, conocidos) {
  const n = normalizar(nombre);
  if (MAPA.has(n)) return MAPA.get(n);
  if (conocidos) {
    for (const c of conocidos) if (normalizar(c) === n) return c;
  }
  return null;
}

function fichas(nombre) {
  return normalizar(nombre).split(' ').filter(t => t && !RELLENO.has(t));
}

// Parecido entre dos nombres de 0 a 1 (para equipos que no están en la lista)
export function parecido(a, b) {
  const ca = canonico(a), cb = canonico(b);
  if (ca && cb) return ca === cb ? 1 : 0;
  const ta = fichas(a), tb = fichas(b);
  if (!ta.length || !tb.length) return 0;
  let comunes = 0;
  for (const x of ta) {
    if (tb.some(y => x === y || (x.length >= 4 && y.length >= 4 && (x.startsWith(y) || y.startsWith(x))))) comunes++;
  }
  return comunes / Math.max(ta.length, tb.length);
}
