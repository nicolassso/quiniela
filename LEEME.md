# Quiniela del grupo

Web con la probabilidad de 1, X y 2 de cada partido de la quiniela, al estilo de la página de Eduardo Losilla. Se actualiza sola cada hora.

## Lo único que hay que hacer cada semana

Editar `jornada.json` (se puede hacer desde el móvil, en GitHub) con los 15 partidos de la jornada:

```json
{
 "jornada": 27,
 "temporada": "2026/27",
 "fecha": "2026-12-06",
 "partidos": [
  { "local": "BETIS", "visitante": "SEVILLA", "arbitro": "Nombre del árbitro" },
  { "local": "OVIEDO", "visitante": "GIJÓN" }
 ]
}
```

- **fecha**: un día de la jornada (sirve para encontrar los partidos).
- Los nombres se pueden escribir como en el boleto (R.SOCIEDAD, AT.MADRID, ATH.CLUB...).
- El partido 15 es el del Pleno al 15.

Campos opcionales en cada partido:

| Campo | Para qué |
|---|---|
| `"arbitro": "Nombre"` | Lo publica el Comité de Árbitros 2 o 3 días antes. Se va guardando y, cuando un árbitro tiene 8 partidos guardados, empieza a contar. |
| `"bajas_local": ["Jugador"]` / `"bajas_visitante": [...]` | Bajas importantes conocidas antes de la alineación. Cuando sale la alineación (1 h antes), se usa esa en su lugar. |
| `"cuotas": [1.80, 3.40, 4.50]` | Cuotas 1, X y 2 apuntadas a mano, si la web no las encuentra (por ejemplo, en Copa). |
| `"nota": "texto"` | Comentario que se ve en el partido. |

## De dónde salen los datos (todo gratis)

- **football-data.co.uk**: resultados de Primera y Segunda desde 2019 y cuotas medias de varias casas.
- **ESPN**: calendario (también Copa), horarios, alineaciones, resultados y cuotas de DraftKings cuando no hay otras.
- **Árbitros**: se apuntan a mano (no hay fuente gratis).
- La web de Eduardo Losilla no se copia: sus condiciones prohíben reproducir su contenido sin permiso.

## Cómo se calcula

1. **Cuotas** de las casas pasadas a probabilidad (quitando su margen): 90 % del peso.
2. **Modelo de goles** con los resultados recientes (pesan más los últimos meses): 10 %. Si no hay cuotas, cuenta solo el modelo.
3. Ajustes pequeños: **bajas** (titulares habituales que faltan) y **árbitro** (si tiene bastantes partidos guardados).
4. El **historial entre los dos equipos** se enseña pero no cuenta.

Probado con 2024/25 y 2025/26 (`npm run backtest -- 2526`): las cuotas solas son lo que mejor predice; el modelo apenas añade y el historial entre equipos empeora. El signo más probable acierta en torno al 51-52 % de los partidos.

## Comandos

```
node scripts/actualizar.mjs        # recalcula la jornada
node scripts/backtest.mjs 2526     # prueba con una temporada pasada
```
