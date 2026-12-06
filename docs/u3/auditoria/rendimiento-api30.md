# Rendimiento en el emulador (api30)

Generado por `npm run perf:medir -- --etiqueta api30` (`scripts/auditoria/medir-rendimiento.mjs`) el 2026-12-06. Dispositivo: sdk_gphone_x86_64 (Android 11, API 30). Paquete `io.ionic.starter`. Las cifras de un emulador sirven para **comparar antes y después** en el mismo emulador, no como valores absolutos de un teléfono real.

## Arranque en frío (3 repeticiones)

| Métrica | Media | Mínimo | Máximo |
|---|---|---|---|
| TotalTime (ms) | 996 | 561 | 1677 |
| WaitTime (ms) | 998 | 563 | 1678 |

Muestras de TotalTime: 1677, 751, 561 ms.

## Memoria (dumpsys meminfo)

| Concepto | MB |
|---|---|
| PSS total | 116.8 |
| Java heap | 9.9 |
| Native heap | 18.1 |
| Graphics | 0.0 |

## Fluidez (dumpsys gfxinfo tras desplazarse)

| Métrica | Valor |
|---|---|
| Fotogramas renderizados | 111 |
| Fotogramas janky | 44 (39.64 %) |
| Percentil 50 / 90 / 95 / 99 (ms) | 13 / 24 / 27 / 30 |

## WebView (CDP, Performance.getMetrics)

| Métrica | Valor |
|---|---|
| JSHeapUsedSize | 6.1 MB |
| Nodes (DOM) | 530 |
| LayoutCount | 0 |
| ScriptDuration | 0.000 s |
| TaskDuration | 0.000 s |
