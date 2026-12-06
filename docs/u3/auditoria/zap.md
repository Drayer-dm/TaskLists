# OWASP ZAP (escaneo de la API)

Generado por `npm run audit:zap` (`scripts/auditoria/zap.mjs`) el 2026-12-05. Imagen `zaproxy/zap-stable`. La API se levantó en un contenedor `node:24-alpine` dentro de una red Docker propia, **sin publicar puertos al host** y con el código montado en solo lectura. Informes completos (HTML y JSON) en `auditoria-salida/zap/` (fuera de git). Contenedores y red borrados al terminar.

Notas del montaje:

- `firebase-admin` carga sin problemas en Linux (no usa módulos nativos). En modo `--demo` consulta al emulador de Auth que el usuario del token existe; dentro del contenedor lo responde un sustituto mínimo (`auth-falso.mjs`), solo para ese contenedor aislado.
- Los escaneos activos llevan una cabecera `Authorization` con un token de demostración sin firma, para llegar a `GET/PUT/DELETE /api/tasks` y no quedarse en el 401.
- `RATE_LIMIT_MAX` va muy alto en este contenedor para que el limitador (429) no oculte las respuestas reales; el limitador se prueba en `pentest-api.md`.
- Peticiones que recibió la API durante los escaneos: **1604** (por estado: 200: 38, 204: 49, 401: 2, 404: 928, 405: 7, 412: 570, 422: 10).

## Escaneos ejecutados

| Escaneo | Duración | Alto | Medio | Bajo | Informativo |
|---|---|---|---|---|---|
| Baseline /api/health (HTTP) | 33 s | 0 | 0 | 1 | 1 |
| Baseline /api/tasks sin token (HTTP) | 29 s | 0 | 0 | 0 | 1 |
| Baseline /api/health (HTTPS) | 30 s | 0 | 0 | 2 | 2 |
| Full scan activo de /api/ (HTTP, con token de demostración) | 126 s | 0 | 0 | 0 | 1 |
| Full scan activo de /api/tasks (HTTP, con token de demostración) | 127 s | 0 | 0 | 1 | 1 |
| API scan activo con OpenAPI (HTTP, con token de demostración) | 17 s | 0 | 0 | 1 | 2 |

## Alertas distintas (5)

| Riesgo | Alerta | Escaneos | Instancias | ¿Real? | Corrección propuesta |
|---|---|---|---|---|---|
| Bajo | Cross-Origin-Resource-Policy Header Missing or Invalid | 4 | 7 | Real (bajo) | Añadir `Cross-Origin-Resource-Policy: same-origin` a SECURITY_HEADERS de `api/server.mjs` (no rompe CORS: la app usa fetch con CORS, que no depende de esa cabecera). |
| Bajo | Strict-Transport-Security Header Not Set | 1 | 5 | Real (bajo), solo con dominio público | Añadir `Strict-Transport-Security: max-age=31536000; includeSubDomains` únicamente a las respuestas HTTPS cuando la API tenga un dominio con certificado válido. Con `localhost` y certificado propio no aporta. |
| Informativo | Non-Storable Content | 6 | 23 | Esperado (decisión de diseño) | La API responde `Cache-Control: no-store` a propósito para que nada con datos de usuario quede en cachés. No requiere acción. |
| Informativo | Re-examine Cache-control Directives | 1 | 1 | Falso positivo | Ya envía `no-store`; ZAP pide además `no-cache, must-revalidate`, que no cambia nada con `no-store`. Opcional. |
| Informativo | A Client Error response code was returned by the server | 1 | 21 | Esperado | Son las respuestas 404, 412 y 422 que provoca el escáner con entradas inválidas: es la validación funcionando. |
