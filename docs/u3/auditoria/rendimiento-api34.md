# Rendimiento en el emulador (api34)

Generado por `npm run perf:medir -- --etiqueta api34` (`scripts/auditoria/medir-rendimiento.mjs`) el 2026-12-06. Dispositivo: sdk_gphone64_x86_64 (Android 14, API 34, AVD Tablet_API_34). Paquete `io.ionic.starter`. Las cifras de un emulador sirven para **comparar antes y después** en el mismo emulador, no como valores absolutos de un teléfono real.

## Arranque en frío (5 repeticiones)

| Métrica | Media | Mínimo | Máximo |
|---|---|---|---|
| TotalTime (ms) | 3389 | 1082 | 7033 |
| WaitTime (ms) | 6378 | 1086 | 11518 |

Muestras de TotalTime: 7033, 2053, 1082 ms.

## Memoria (dumpsys meminfo)

| Concepto | MB |
|---|---|
| PSS total | 94.9 |
| Java heap | 12.5 |
| Native heap | 20.4 |
| Graphics | 0.0 |

## Fluidez (dumpsys gfxinfo tras desplazarse)

| Métrica | Valor |
|---|---|
| Fotogramas renderizados | 3 |
| Fotogramas janky | 3 (100.00 %) |
| Percentil 50 / 90 / 95 / 99 (ms) | 34 / 400 / 400 / 400 |

## WebView (CDP, Performance.getMetrics)

| Métrica | Valor |
|---|---|
| JSHeapUsedSize | 5.7 MB |
| Nodes (DOM) | 437 |
| LayoutCount | 0 |
| ScriptDuration | 0.000 s |
| TaskDuration | 0.000 s |
