# Bitácora de depuración con emuladores (U3)

Registro de cada problema real encontrado al ejecutar la app en los emuladores. Es la evidencia del criterio "Implementa técnicas de depuración utilizando emuladores" (40 puntos).
Se anota **en el momento**: nunca se reconstruye al final.

## Formato de cada entrada

```
### D<n>. <título corto>
- Fecha / emulador: AAAA-MM-DD · <AVD> (Android X, API N, WebView V)
- Síntoma: qué se ve o qué falla, y cómo se reproduce
- Herramienta: chrome://inspect (consola o red del WebView) · Logcat · depurador de Android Studio · Android Profiler · Lighthouse · adb
- Causa: explicación verificada (no una suposición)
- Solución: cambio hecho (archivo y commit)
- Verificación: prueba automatizada o manual que lo demuestra
- Evidencia: capturas de antes y después (docs/u3/capturas/...)
- Impacto: estabilidad / rendimiento / seguridad / compatibilidad
```

## Entradas

Herramienta común de la fase 1: el WebView de la app se inspecciona desde el PC con el protocolo de DevTools (CDP). Hay dos vías: `adb forward tcp:9222 localabstract:webview_devtools_remote_<pid>` (lo mismo que hace `chrome://inspect`) o el modo Android de Playwright (`_android.devices()` → `device.webView({ pkg: 'io.ionic.starter' })`), que da red, consola y capturas del WebView.

### D1. El emulador no responde: arranque de 242 s, ANR del sistema y `am start` agotado
- Fecha / emulador: 2026-12-05 · Medium_Phone_API_37.0 (Android 17, API 37, WebView 145.0.7632.218)
- Síntoma: el emulador tarda 242 s en arrancar (antes, 96 s) y `adb shell am start -W` agota la espera a los 17 s. Logcat muestra ANR de `com.google.android.apps.nexuslauncher` y `com.google.android.dialer`. La carga media del Android emulado sube de 36,9 a 47 y el WebView no expone su canal de depuración.
- Herramienta: `adb shell cat /proc/loadavg`, `dumpsys activity` / `dumpsys window`, `logcat -b main,system,crash` y, en el PC, `Get-Process` y `Win32_OperatingSystem`.
- Causa: la RAM del PC estaba agotada, con 1,2 GB libres de 15,6. Se repartía así: `qemu-system-x86_64` 4,7 GB, los demonios de Gradle y Kotlin (inactivos desde la compilación del APK) 2,3 GB, una instalación de npm en paralelo y las aplicaciones del usuario. Sin memoria, el Android emulado se queda sin CPU ni E/S.
- Solución: `gradlew --stop` y cierre del demonio de Kotlin. Regla de trabajo: parar los demonios después de compilar, un emulador a la vez y no compilar ni instalar dependencias con el emulador abierto.
- Verificación: la RAM libre pasa de 1,2 a 3,2 GB. La carga del emulador baja de 47 a 4,0 y después a 0,7, aparece `webview_devtools_remote_<pid>` y las peticiones a la API responden en 6–36 ms.
- Evidencia: valores medidos arriba. `[PENDIENTE: captura del Administrador de tareas, la saca el usuario]`
- Impacto: rendimiento y estabilidad.
- Recaída (2026-12-05, `Pixel_4_API_30`): se arrancó el emulador mientras en el PC corrían a la vez lint, las pruebas unitarias y de API y Playwright con Chromium. El arranque tardó 332 s (lo normal son 7 s desde snapshot y 256 s en frío) y `adb install` falló con `Failure calling service package: Broken pipe` y `Can't find service: activity`: el `system_server` de Android se reinició. Luego `adb emu kill` se quedó colgado y hubo que cerrar `qemu-system-x86_64` por su PID. Confirma la regla: **nada pesado en el PC mientras arranca o trabaja un emulador.**

### D2. Las capturas de pantalla salen en negro aunque la app se dibuja
- Fecha / emulador: 2026-12-05 · Medium_Phone_API_37.0 (GPU del PC: NVIDIA RTX 5060 vía el traductor OpenGL del emulador)
- Síntoma: `adb exec-out screencap -p` y `adb emu screenrecord screenshot` devuelven una imagen de 1080×2400 completamente negra (720 de 720 muestras), incluso con el sistema en calma.
- Herramienta: `dumpsys window` (la ventana de la app está en `mDrawState=HAS_DRAWN` e `isOnScreen=true`) y `Page.captureScreenshot` por CDP, que sí muestra la pantalla de login.
- Causa: `[POR CONFIRMAR]` el emulador dibuja con la GPU del PC (`hw.gpu.mode=auto`) y las capturas no leen esa imagen. Para confirmarlo hay que repetir con `-gpu swiftshader_indirect`.
- Solución provisional: sacar las capturas desde el WebView por CDP (Playwright `page.screenshot`).
- Dato nuevo (2026-12-05): en `Pixel_4_API_30` falla de forma **intermitente**. La primera captura salió bien (1080×2280, con la barra de estado y el fondo `#F6F4EE` de la app); la siguiente, minutos después y tras reinstalar la app, salió con todos los píxeles transparentes (`#000000` con alfa 0, que se ve blanca). No es exclusivo del API 37. Al principio lo había anotado como "funciona en API 30" contando solo píxeles negros, y la imagen transparente lo desmintió: hay que mirar la paleta, no solo contar el negro (`capturas/fase1-api30-screencap-transparente.png`). En `Tablet_API_34`, `screencap` con `adb pull` salió bien las dos veces que se probó (2560×1600, escritorio y Play Store).
- Evidencia: `capturas/fase1-api37-arranque.png` y `capturas/fase1-api37-emu.png` (negras), frente a `capturas/fase1-api37-webview-login.png`.
- Impacto: herramientas de depuración y evidencia.

### D3. La app no llega a la API del PC desde el emulador (H1)
- Fecha / emulador: 2026-12-05 · Medium_Phone_API_37.0
- Síntoma: Home muestra "Sin conexión con el servidor." y `GET http://localhost:3000/api/tasks` falla 3 veces (con los reintentos del interceptor) con `net::ERR_CONNECTION_REFUSED`.
- Herramienta: Playwright en modo Android, escuchando la red y la consola del WebView.
- Causa: el APK usa `environment.prod.ts` (`apiUrl = http://localhost:3000/api`). Dentro del emulador, `localhost` es el propio dispositivo y la API corre en el PC.
- Solución: `adb reverse tcp:3000 tcp:3000`, que redirige el puerto del dispositivo al del PC. Queda automatizado en el hook `before` de las pruebas Appium (`e2e-android/wdio.conf.ts`).
- Verificación: tras el túnel, `200 GET` y `200 PUT`, y el estado pasa a "Sincronizado · 12:42".
- Evidencia: `capturas/fase1-api37-h1-antes.png` y `capturas/fase1-api37-h1-despues.png`.
- Impacto: estabilidad y funcionalidad.

### D4. Contenido mixto (H2) y CORS (H4): comprobados, sin fallo
- Fecha / emulador: 2026-12-05 · Medium_Phone_API_37.0
- H2: la app corre en `https://localhost` (`isSecureContext = true`) y llama a `http://localhost:3000` sin ningún aviso de contenido mixto, porque Chromium trata `localhost` como origen "potencialmente confiable". **Descartado.**
- H4: todas las respuestas llevan `Access-Control-Allow-Origin: https://localhost` y la petición previa `OPTIONS` responde 204. **Correcto.**
- Herramienta: eventos `Network.*` de CDP.
- Impacto: seguridad y compatibilidad. Sin cambios.

### D5. Error `UNIMPLEMENTED` en la consola al abrir la app: falso positivo
- Fecha / emulador: 2026-12-05 · Medium_Phone_API_37.0
- Síntoma: la consola del WebView muestra `{message: not implemented, code: UNIMPLEMENTED}`.
- Herramienta: Logcat, etiqueta `Capacitor`: `Sending plugin error ... "pluginId":"Keyboard","methodName":"getResizeMode"`. Además, lectura del código de `@ionic/core`.
- Causa: Ionic consulta `Keyboard.getResizeMode()`, que `@capacitor/keyboard` solo implementa en iOS. Ionic captura ese código (`if (o.code !== 'UNIMPLEMENTED') throw o`), y lo que sale en consola es solo el registro de depuración del puente de Capacitor.
- Solución: ninguna. Queda documentado para no volver a investigarlo.
- Impacto: ninguno.

### D6. `PUT` de sincronización cancelado justo después de recibir 200 (abierta)
- Fecha / emulador: 2026-12-05 · Medium_Phone_API_37.0
- Síntoma: en 2 de 4 `PUT`, CDP registra `responseReceived 200` y, 2–3 ms después, `loadingFailed net::ERR_ABORTED canceled=true`. Ningún `GET` falla. El estado final es "Sincronizado" y el servidor guarda los cambios.
- Herramienta: script de eventos `Network.*` de CDP con marcas de tiempo.
- Causa: `[SIN DETERMINAR]`. No es el timeout del interceptor, porque ocurre a los 18–31 ms y no a los 8 s, y la app sí recibe la respuesta, ya que el flujo continúa. Pendiente: comparar en Chrome de escritorio y con el backend XHR (sin `withFetch()`).
- Impacto: bajo, sin pérdida de datos comprobada.

### D7. Pantalla en blanco en Android 11: el WebView 83 no entiende el JS de Angular 22 (H3)
- Fecha / emulador: 2026-12-05 · Pixel_4_API_30 (Android 11, API 30, WebView 83.0.4103.106)
- Síntoma: la app abre una pantalla vacía, solo con el color de fondo, y se queda así. `am start -W` agota la espera (11,7 s).
- Herramienta:
  - `adb shell dumpsys webviewupdate`: WebView `com.google.android.webview 83.0.4103.106`.
  - Logcat, etiquetas `Capacitor` y `Capacitor/Console`: `Uncaught SyntaxError: Unexpected token '{'` en `main-UQ5HBC2O.js`, línea 1, columna 3908.
  - CDP (`adb forward` a `webview_devtools_remote_<pid>`): `app-root` vacío y sin `ion-app`, es decir, Angular no llegó a arrancar.
- Causa: en la columna 3908 de `main-*.js` hay `static{`, un bloque estático de clase (ES2022) que Angular 22 genera en las definiciones de componentes. Chromium lo admite desde la versión 94. El 83 lo rechaza como error de sintaxis y no se ejecuta ningún JS de la app. Es coherente con `.browserslistrc` (`Chrome >=119`, el mínimo de Angular 22).
- Solución, en dos partes:
  1. `android.minWebViewVersion: 119` y `server.errorPath: 'assets/webview-desactualizado.html'` en `capacitor.config.ts`: si el WebView es más antiguo, Capacitor muestra una página de aviso (HTML y CSS planos, con CSP restrictiva) en lugar de la pantalla en blanco. Una prueba unitaria (`src/app/webview-config.spec.ts`) comprueba que el 119 coincide con `.browserslistrc`.
  2. Actualizar Android System WebView desde Play Store (hecho en el API 30 y en el API 34).
- Verificación de la parte 1, con el APK nuevo y el mismo WebView 83:
  - Logcat muestra `Handling local request: https://localhost/assets/webview-desactualizado.html`: Capacitor carga el aviso en lugar de la app.
  - Por CDP, la página muestra "Versión de WebView detectada: 83".
  - Un toque real en "Abrir en Google Play" (`adb shell input tap`, con coordenadas sacadas de `getBoundingClientRect() × devicePixelRatio` más el origen del WebView en `uiautomator dump`) lanza `ActivityTaskManager: START u0 {act=android.intent.action.VIEW dat=https://play.google.com/...}`: Play Store se abre fuera de la app.
  - Ruido en consola, sin efecto: la CSP bloquea la petición automática de `/favicon.ico`, y Capacitor registra `Error injecting safe area CSS ... 'style' of null` al inyectar CSS en la página de aviso.
- Android 14 (`Tablet_API_34`, WebView 113.0.5672.136, 2560×1600), 2026-12-05: con el mismo APK (HTTPS + aviso), Logcat muestra `Handling local request: https://localhost/assets/webview-desactualizado.html` y la página dice "Versión de WebView detectada: 113". El aviso se adapta bien a la tableta (`capturas/fase1-api34-webview113-aviso-cdp.png`). El 113 sí entiende `static{}` (Chromium 94+), así que aquí la app quizá arrancaría, pero está por debajo del mínimo que soporta Angular 22 (119) y podría fallar en otras funciones. Capacitor muestra el aviso por `minWebViewVersion` sin ejecutar la app, que es lo que se busca: no se ejecuta en un navegador que no está soportado.
- Verificación de la parte 2: el usuario inició sesión en Play Store dentro del emulador y actualizó Android System WebView. `dumpsys webviewupdate` pasa a `com.google.android.webview 139.0.7258.158`. Con el mismo APK, Logcat muestra `Loading app at https://localhost` sin `SyntaxError`, y por CDP la app está en `/login` con `ion-app` montado (`capturas/fase1-api30-webview-actualizado.png`). Appium en el API 30: pasan 6 de 7 (smoke ×3, auth, gps y permiso-denegado; la cámara queda omitida), en 227 s. Falla `sin-conexion` por otro problema distinto, D8.
- Verificación de la parte 2 en Android 14 (`Tablet_API_34`): el usuario inició sesión en Play Store, pero la actualización no llegó a aplicarse (la ficha seguía mostrando "Update" y no había descargas en cola). Se pulsó "Update" con `adb shell input tap` y en unos 30 s `dumpsys webviewupdate` pasó a `com.google.android.webview 158.0.8127.92`. Con el mismo APK, por CDP la app está en `https://localhost/login` con `ion-app` montado, y `fetch('https://localhost:3443/api/health')` devuelve 200 (`capturas/fase1-api34-webview158-actualizado.png`). Appium en el API 34 con HTTPS: **7 aprobadas y 1 omitida (cámara)**; las 6 specs en 185 s (264 s contando el arranque de wdio), incluida `sin-conexion`.
- Evidencia: `capturas/fase1-api30-webview83-antes.png` (pantalla en blanco) y `capturas/fase1-api30-webview83-aviso-cdp.png` (aviso), ambas por CDP.
- Impacto: compatibilidad. En un teléfono real con el WebView sin actualizar, la app no se puede usar.

### D8. Android 11 bloquea la sincronización: `ERR_CLEARTEXT_NOT_PERMITTED`
- Fecha / emulador: 2026-12-05 · Pixel_4_API_30 (Android 11, WebView 139.0.7258.158, ya actualizado)
- Síntoma: Home muestra "Sin conexión con el servidor." aunque el emulador tiene red y `adb reverse tcp:3000 tcp:3000` está activo. En Appium falla `sin-conexion` en la primera sincronización, antes de cortar la red. El log de la API confirma que durante toda la batería del API 30 no llegó ni una petición de la app.
- Herramienta:
  - Log de la API (`npm run api`), `adb reverse --list` y `dumpsys connectivity` (Wi‑Fi y datos conectados).
  - CDP: `fetch('http://localhost:3000/api/health')` desde el WebView, con `Network.enable` y `Log.enable` (script `cdp-fetch-net.mjs`).
- Causa: CDP devuelve `Network.loadingFailed` con `errorText: net::ERR_CLEARTEXT_NOT_PERMITTED`. La app apunta a `targetSdk 36` y no tiene `networkSecurityConfig`, así que Android prohíbe el HTTP sin cifrar (es así por defecto desde `targetSdk 28`), y el WebView respeta esa política. La API se llama por `http://localhost:3000`. Por qué en el API 37 (Android 17, WebView 145) la misma petición sí pasaba: `[POR CONFIRMAR]`.
- Alternativas: (a) permitir HTTP solo hacia `localhost` en debug, o (b) pasar la API a HTTPS. El usuario eligió **(b)**, porque así no hace falta ninguna excepción para enviar HTTP sin cifrar.
- Solución:
  - `npm run certs` genera un certificado autofirmado para `localhost` con la librería `selfsigned`. La clave privada queda en `certs/` (fuera de git).
  - La API escucha además en HTTPS (puerto 3443) con el mismo manejador y estado que el HTTP 3000.
  - El APK usa `https://localhost:3443/api`.
  - `network_security_config` prohíbe HTTP en todas las variantes y, solo en debug, confía en el certificado local **solo para `localhost`** (`domain-config`; al principio era `debug-overrides`, que valía para todos los dominios, y se cambió tras la revisión de seguridad).
  - La API y Appium escuchan solo en `127.0.0.1`. La revisión detectó que antes escuchaban en todas las interfaces, con la red del PC clasificada como Pública.
- Verificación: tras recompilar e instalar, `fetch('https://localhost:3443/api/health')` desde el WebView 139 del API 30 devuelve **200** (CDP: `responseReceived 200`). Appium con HTTPS en el API 30: **7 aprobadas y 1 omitida (cámara), en 367 s**, incluida `sin-conexion`, que sincroniza antes y después de cortar la red.
- Evidencia: salida de `cdp-fetch-net.mjs` antes (`ERR_CLEARTEXT_NOT_PERMITTED`) y después (200). Los scripts de diagnóstico están en `D:\ionic\prueba\EVA_02_Duran_Drayer\diagnostico\`, fuera del repo.
- Impacto: compatibilidad y seguridad. En un teléfono real con Android 11 la sincronización no funcionaría nunca.

## Incidencias de las pruebas automatizadas en emulador (Appium)

Son fallos de las propias pruebas, no de la app, encontrados al ejecutarlas por primera vez en el emulador.

### P1. Cuatro specs fallan al llegar a Home: el selector encuentra dos elementos
- Fecha / emulador: 2026-12-05 · Medium_Phone_API_37.0
- Síntoma: `auth`, `gps`, `permiso-denegado` y `sin-conexion` fallan con `strict mode violation: $("app-home ion-input") resolved to 2 elements`. La prueba de humo pasa.
- Herramienta: salida del reporter `spec` de WebdriverIO, con la pila hasta `e2e-android/helpers/auth.ts`.
- Causa: `waitForHome()` esperaba un `ion-input`, pero Home tiene dos (título y descripción), y WebdriverIO 10 falla en modo estricto cuando `$()` encuentra más de uno.
- Solución: esperar al botón "Agregar" (`app-home ion-button.add-button`), que es único.
- Verificación: al repetirlas, pasan `auth`, `permiso-denegado` y `sin-conexion`.
- Además: `ng lint` no revisaba `e2e-android/` (salían 11 errores de ESLint). Se añade la carpeta a `lintFilePatterns` en `angular.json`.

### P2. GPS: la ubicación de la tarea se lee vacía aunque está en el DOM
- Fecha / emulador: 2026-12-05 · Medium_Phone_API_37.0
- Síntoma: `expect(app-location).toHaveText(/-33.437.., -70.650../)` recibe `""`.
- Herramienta: spec de diagnóstico temporal que compara `textContent` y `getBoundingClientRect()` (con `browser.execute`), `isDisplayed({ withinViewport })`, `getText()` e `isKeyboardShown()` (contexto nativo).
- Hipótesis descartada: el teclado no tapa la lista (`isKeyboardShown = false`).
- Causa: la fila nueva queda bajo el formulario, fuera de la pantalla (`top = 1021` frente a un viewport de 914 px). En el DOM el texto es correcto (`-33.43780, -70.65049 · ±5 m`), pero WebDriver solo devuelve el texto visible y, fuera de la pantalla, da `""`. Playwright no lo nota porque `toContainText` lee el DOM.
- Solución: `scrollIntoView()` antes de comprobar el texto, como haría el usuario (`e2e-android/specs/gps.e2e.ts`).
- Verificación: tras desplazarse, `getText()` devuelve las coordenadas. El GPS del emulador da -70.65049 en lugar de -70.65050, dentro de la tolerancia de la prueba. Batería completa en el API 37: 7 pruebas aprobadas y 1 omitida (cámara), en 96 s.

### P3. Tras un arranque en frío, las primeras specs no encuentran el WebView (API 37)
- Fecha / emulador: 2026-12-05 · Medium_Phone_API_37.0 (WebView 145.0.7632.218), con HTTPS
- Síntoma: con el emulador apagado, Appium lo arranca (`appium:avd`) y `auth` y `gps` fallan con "No apareció el contexto WEBVIEW_io.ionic.starter en 60000 ms". Las 4 specs siguientes pasan. Resultado: 5 aprobadas, 2 fallidas y 1 omitida, en 560 s.
- Herramienta:
  - log de la spec (`e2e-android/logs/auth.e2e-0-0.log`): `getContexts` devuelve solo `NATIVE_APP` durante los 60 s;
  - log del servidor Appium: "Screen already unlocked" y, en `gps`, "Skipping the webview 'WEBVIEW_5483' ... since it has reported having no web pages";
  - `dumpsys package com.google.android.webview`, tras arrancar de nuevo.
- Hipótesis descartadas: pantalla bloqueada (Appium la encuentra desbloqueada) y actualización del WebView por Play Store durante la prueba (sigue en 145.0.7632.218, con `lastUpdateTime` del 2026-11-11).
- Causa (las mediciones de la verificación la confirman): justo después de un arranque en frío el sistema sigue ocupado, y el primer arranque del WebView tarda más que los 60 s que espera `switchToWebview`. Qué ocupa exactamente al sistema en ese momento no se ha medido. Con el emulador ya encendido (arranque de 95 s, lanzado a mano), la misma batería pasa entera: **7 aprobadas y 1 omitida, en 324 s**. Aun así, `auth` tarda 1 min 25 s, frente a 34 s en el API 34.
- Impacto: `npm run test:android` (`run-all.mjs`) deja que Appium arranque en frío cada AVD, así que la batería de un solo comando puede fallar sin que la app tenga ningún error.
- Solución (aprobada por el usuario): el hook `before` de `e2e-android/wdio.conf.ts` espera hasta 240 s a que el WebView de la app tenga página (`waitForAppWebview` en `helpers/context.ts`) e imprime cuánto tardó. Si se agota, guarda el final de Logcat en `e2e-android/logs/webview-timeout-<fecha>.txt`. Ojo: WebdriverIO 10 solo registra los errores de este hook (`executeHooksWithArgs` los captura), así que en ese caso la spec falla después en `switchToWebview()`.
- Al verificarlo apareció otro fallo, ya presente: `npm run test:android` no arrancaba (`ERR_PACKAGE_PATH_NOT_EXPORTED`), porque `run-all.mjs` buscaba `@wdio/cli/package.json` y el paquete solo exporta `"."`. Ahora toma `node_modules/@wdio/cli/bin/wdio.js` desde la raíz del repo y avisa si no existe. Hasta entonces las baterías se habían lanzado emulador a emulador con `wdio run`. También se silencia el stderr de `adb` en `run-all.mjs`: al apagar cada emulador salía "could not connect to TCP port 5554", que ya se capturaba con try/catch.
- Verificación: `npm run test:android`, con los 3 emuladores apagados y arranque en frío, da **OK en los 3 en 22 min 23 s** (API 37: 6 min 3 s; API 34: 8 min 23 s; API 30: 7 min 56 s), con 7 aprobadas y 1 omitida en cada uno. Primer WebView tras el arranque en frío: **41,4 s (API 37), 71,3 s (API 34) y 43,3 s (API 30)**; en las specs siguientes, entre 0,3 y 1,7 s. El 71,3 s del API 34 habría fallado con el margen anterior de 60 s, lo que confirma la causa.

### Pendientes de la fase 1
- H3: observado en Android 11 (D7) y en Android 14 (`Tablet_API_34`, WebView 113): en los dos sale el aviso y, tras actualizar el WebView, la app arranca.
- Candidato visual (tableta): en 2560×1600 el formulario de login ocupa la mitad izquierda y deja vacía la mitad derecha. No está centrado (`capturas/fase1-api34-webview158-actualizado.png`).
- Candidato visual: el título "TaskList" de la cabecera sale comprimido en horizontal (ver las capturas). También pasa en Android 11 con WebView 139 (`capturas/fase1-api30-webview-actualizado.png`), así que no depende de la versión. Hay que comprobar si ocurre en el navegador.
- Candidato visual: en el login, la pestaña inactiva "CREAR CUENTA" parece usar otra tipografía, más ancha, que la activa "INGRESAR" (misma captura).
