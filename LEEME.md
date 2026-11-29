# Quiniela del grupo

Web con la probabilidad de 1, X y 2 de **todos los partidos españoles de la semana** (Primera, Segunda y Copa), al estilo de la página de Eduardo Losilla. Se actualiza sola cada hora y **no hay que tocar nada a mano**.

Web: https://nicolassso.github.io/quiniela/

La lista oficial de 15 partidos de Loterías no se puede leer automáticamente: su web bloquea los accesos automáticos. Por eso la web muestra todos los partidos de la semana, y en ella se buscan los del boleto (hay un buscador por equipo).

## De dónde salen los datos (todo gratis y automático)

| Dato | Fuente |
|---|---|
| Partidos, horarios, resultados y alineaciones | ESPN |
| Resultados desde 2019 y cuotas medias de varias casas | football-data.co.uk |
| Cuotas cuando no hay otras (Copa) | DraftKings, vía ESPN |
| Árbitros | PDF de designaciones de la RFEF (Comité Técnico de Árbitros) |

De Eduardo Losilla no se copia nada: sus condiciones prohíben reproducir su contenido.

## Cómo se calcula

1. **Cuotas** de las casas, pasadas a probabilidad y sin su margen: 90 % del peso.
2. **Modelo de goles** con los resultados recientes (pesan más los últimos meses): 10 %. Si no hay cuotas, cuenta solo el modelo. Los equipos de categorías inferiores (Copa) se estiman.
3. Ajustes pequeños:
   - **Bajas**: titulares habituales que no salen en la alineación, que se publica 1 hora antes.
   - **Árbitro**: cuenta desde el primer partido, pero cuantos menos partidos suyos haya, menos pesa.
4. El **historial entre los dos equipos** se muestra, pero no cuenta.

Prueba con 2024/25 y 2025/26 (`npm run backtest -- 2526`): las cuotas solas son lo que mejor predice; el modelo apenas añade y el historial entre equipos empeora. El signo más probable acierta en torno al 51-52 % de los partidos.

## Comandos

```
npm ci                              # instala lo necesario (una vez)
node scripts/actualizar.mjs         # recalcula la semana
node scripts/backtest.mjs 2526      # prueba con una temporada pasada
node scripts/arbitros.mjs --historico 2026-27   # vuelve a leer todos los PDF de árbitros
```
