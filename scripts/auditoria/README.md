# Auditorías de seguridad y rendimiento (fase 5 de la U3)

Scripts de Node (ESM, sin dependencias nuevas) reproducibles. Los informes completos van a `auditoria-salida/` (fuera de git) y los resúmenes con datos reales a `docs/u3/auditoria/`.

| Comando | Qué hace | Necesita | Deja |
|---|---|---|---|
| `npm run audit:apk` | Análisis estático del APK: manifiesto, permisos, firma, componentes exportados y búsqueda de claves, contraseñas y URLs `http://` dentro del APK | JDK 21 (`JAVA_HOME`), SDK de Android (`ANDROID_HOME`), APK de debug compilado | `docs/u3/auditoria/apk.md`, `auditoria-salida/apk/apk.json` |
| `npm run audit:lighthouse` | Lighthouse móvil sobre `www/` servido con un servidor estático propio en `127.0.0.1` | `npm run build`, Chromium de Playwright, internet (`npx lighthouse@latest`) | `docs/u3/auditoria/lighthouse.md`, `auditoria-salida/lighthouse/*.html\|json` |
| `npm run audit:mobsf` | MobSF en Docker analiza el APK por su API REST | Docker Desktop, APK; imagen `opensecurity/mobile-security-framework-mobsf` (2,5 GB) | `docs/u3/auditoria/mobsf.md`, `auditoria-salida/mobsf/mobsf.json\|pdf` |
| `npm run audit:zap` | OWASP ZAP (Docker) contra una copia de la API que corre en un contenedor aislado | Docker Desktop; imágenes `zaproxy/zap-stable` (3,5 GB) y `node:24-alpine` | `docs/u3/auditoria/zap.md`, `auditoria-salida/zap/*.html\|json\|log` |
| `npm run audit:pentest` | Pruebas de penetración propias contra la API real en modo demo (autenticación, IDOR, CORS, métodos, cuerpos, rutas, cabeceras, límite de peticiones y TLS) | JDK 21 (emulador de Auth de Firebase), `npm run certs` para los casos TLS | `docs/u3/auditoria/pentest-api.md`, `auditoria-salida/pentest/resultados.json` |
| `npm run perf:medir -- --etiqueta antes` | Arranque en frío ×5, memoria, fluidez y métricas del WebView por CDP, en un emulador encendido | Emulador con la app instalada (`adb devices` con un solo dispositivo, o `--serie`) | `docs/u3/auditoria/rendimiento-<etiqueta>.md`, `auditoria-salida/rendimiento/<etiqueta>.json`; con `--etiqueta despues` también `rendimiento-comparacion.md` |

## Orden recomendado y memoria

El PC tiene poca RAM: ejecutar **de uno en uno**, con ningún emulador encendido (salvo `perf:medir`) y con `cd android; .\gradlew.bat --stop` hecho antes. Los contenedores se borran solos al terminar (también si el script falla).

1. `npm run build` y compilar el APK (`gradlew assembleDebug`).
2. `npm run audit:apk`, `npm run audit:lighthouse`, `npm run audit:mobsf`, `npm run audit:zap`, `npm run audit:pentest`.
3. Con un emulador encendido: `npm run perf:medir -- --etiqueta antes`; tras optimizar, `--etiqueta despues`.

## Notas de seguridad de los scripts

- **MobSF**: la clave de su API (`MOBSF_API_KEY`) se genera aleatoria en cada ejecución, se pasa al contenedor por entorno y no se escribe en ningún archivo. Solo se publica `127.0.0.1:8000`.
- **ZAP**: la API real escucha solo en `127.0.0.1` y no se toca. Se levanta **otra copia** en un contenedor `node:24-alpine` dentro de una red Docker propia, **sin publicar puertos**, con el repositorio montado en solo lectura, `--read-only`, sin capacidades (`--cap-drop=ALL`) y base de datos en `tmpfs`. Dentro del contenedor, `auth-falso.mjs` hace de emulador de Auth mínimo (solo para ese contenedor) y `zap-hook.py` añade una cabecera `Authorization` con un token de demostración sin firma. `RATE_LIMIT_MAX` va alto en ese contenedor para que el limitador no tape las respuestas reales (el limitador se prueba en el pentest).
- **Pentest**: usa los puertos 3200-3202 y 3643-3645 y el 9099 del emulador de Auth. Si el 9099 está ocupado (Playwright), espera hasta `--esperar-min` minutos (15 por defecto). Mata solo los procesos que arrancó él.
- `audit:apk` busca la contraseña de prueba de `.env` dentro del APK, pero **nunca la imprime**: solo "aparece / no aparece".
- `docker` puede no estar en el `PATH`: los scripts lo buscan en `C:\Program Files\Docker\Docker\resources\bin`.
- `audit:mobsf -- --solo-informe` y `audit:zap -- --solo-informe` regeneran el resumen desde los informes ya guardados, sin Docker. `audit:zap -- --solo=api-openapi,full-http` repite solo algunos escaneos.

## Archivos auxiliares

- `lib.mjs`: utilidades comunes (rutas, Docker, SDK, esperas, puertos).
- `openapi.json`: descripción mínima de la API para el escaneo activo de ZAP.
- `auth-falso.mjs`, `zap-hook.py`: ver arriba (solo dentro de los contenedores de ZAP).
