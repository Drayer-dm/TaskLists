# Rendimiento en el emulador (api37)

Generado por `npm run perf:medir -- --etiqueta api37` (`scripts/auditoria/medir-rendimiento.mjs`) el 2026-12-06. Dispositivo: sdk_gphone64_x86_64 (Android 17, API 37, AVD Medium_Phone_API_37.0). Paquete `io.ionic.starter`. Las cifras de un emulador sirven para **comparar antes y después** en el mismo emulador, no como valores absolutos de un teléfono real.

## Arranque en frío (5 repeticiones)

| Métrica | Media | Mínimo | Máximo |
|---|---|---|---|
| TotalTime (ms) | 5152 | 1450 | 11557 |
| WaitTime (ms) | 5158 | 1453 | 11559 |

Muestras de TotalTime: 11557, 8989, 1988, 1778, 1450 ms.

## Memoria (dumpsys meminfo)

| Concepto | MB |
|---|---|
| PSS total | 108.1 |
| Java heap | 15.7 |
| Native heap | 18.3 |
| Graphics | 0.0 |

## Fluidez (dumpsys gfxinfo tras desplazarse)

| Métrica | Valor |
|---|---|
| Fotogramas renderizados | 75 |
| Fotogramas janky | 9 (12.00 %) |
| Percentil 50 / 90 / 95 / 99 (ms) | 10 / 34 / 57 / 250 |

## WebView (CDP, Performance.getMetrics)

| Métrica | Valor |
|---|---|
| JSHeapUsedSize | 6.5 MB |
| Nodes (DOM) | 530 |
| LayoutCount | 0 |
| ScriptDuration | 0.000 s |
| TaskDuration | 0.000 s |
