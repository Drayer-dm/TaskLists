# Contexto de la Evaluación U3 (traspaso entre sesiones y PCs)

Este documento es la **fuente de verdad** para retomar el trabajo en cualquier PC o sesión nueva.
Claude lo actualiza al terminar cada fase, en la sección [Estado actual](#8-estado-actual).

---

## 1. Cómo retomar

**En un PC nuevo**
1. `git clone https://github.com/Drayer-dm/TaskLists.git` y después `git checkout feature/u3-emuladores`.
2. Instalar el entorno siguiendo la [sección 9](#9-guía-de-instalación-del-entorno) (9.1 Ubuntu · 9.2 Windows).
3. Abrir Claude Code **en la carpeta del repo**: así carga `CLAUDE.md` solo, y ese archivo manda leer este.
4. Primer mensaje sugerido: *"Lee docs/u3/CONTEXTO_U3.md y seguimos donde quedamos"*.

**En el mismo PC, si se cierra la ventana:** la conversación queda guardada. Se reabre desde la lista de sesiones de la app o con `claude --continue` / `claude --resume`. Si se empieza una sesión nueva, también sirve este documento.

---

## 2. Qué pide la U3

**Resultado de aprendizaje:** usar emuladores para probar y depurar aplicaciones móviles durante el desarrollo.

**Rúbrica (100 puntos, nota 4,0 con el 60 %).** Los tres criterios tratan de emuladores:

| Criterio | Máx. | Qué se espera para el nivel máximo |
|---|---|---|
| Configurar emuladores en distintas plataformas y versiones de SO | 30 | Entornos de prueba complejos, herramientas avanzadas, simulación de dispositivos y automatización |
| Depurar con emuladores (estabilidad y rendimiento) | **40** | Dominio experto: resolver problemas complejos y optimizar el rendimiento |
| Pruebas automatizadas en emuladores | 30 | Suites robustas y sofisticadas, con el proceso de pruebas automatizado |

**Requisitos funcionales de la pauta.** La mayoría ya está hecha desde la U2:
- Cámara para adjuntar fotos a las tareas ✅ · GPS donde se crea cada tarea ✅
- Sincronizar con una API remota ✅ · importar tareas de una API externa ✅ · datos extra por tarea (clima) ✅
- Almacenamiento local sin conexión (Capacitor Preferences) ✅ · login multiusuario ✅ (propio, con PBKDF2)
- Pruebas automatizadas de cámara y GPS ✅ en Vitest y Playwright. **Falta: en emulador con Appium**
- **Falta:** autenticación con **Firebase Authentication o Auth0**, **cifrado de datos sensibles** y **auditorías de seguridad y pruebas de penetración**
- Tecnologías que nombra la pauta: Ionic CLI, Node, Capacitor (cámara y geolocalización), "herramientas **como** Jest y Appium"

**Formato de entrega:** informe Word o PDF de **6 páginas como máximo**. Portada con título, asignatura, logo, profesora y alumnos. Arial 12, interlineado 1,15, texto justificado, páginas numeradas. Nombre del archivo: `EVU3_DURAN_DRAYER`. Además, **todo el código en `.rar`**. Es grupal (hasta 3 personas) y vale el 30 % de la nota final.

---

## 3. Plan por fases

| Fase | Qué | Quién | Resultado |
|---|---|---|---|
| 0 | Completar el entorno | Usuario | Android Studio + SDK + 3 emuladores + herramientas |
| 1 | App en los emuladores | Jefe + programador | APK funcionando en Android 11, 14 y 17. **Se abre la bitácora de depuración** |
| 2 | Seguridad de la pauta | Programador → revisor-seguridad | Firebase Auth + cifrado AES-GCM de los datos locales |
| 3 | Entorno de emuladores reproducible | Programador | Scripts para crear y arrancar emuladores (`avdmanager`) y escenarios: GPS (`adb emu geo fix`), sin red, rotación, batería |
| 4 | Pruebas automatizadas en emuladores | Programador | Appium + WebdriverIO (contextos NATIVE_APP ↔ WEBVIEW): login, tarea con foto, GPS, modo sin conexión, permiso denegado; en los 3 emuladores con un solo comando |
| 5 | Rendimiento + auditoría | Revisor-seguridad → programador | Android Profiler, Lighthouse, `npm audit`, **MobSF** (APK) y **OWASP ZAP** (API) en Docker, con hallazgos corregidos |
| 6 | Entrega | Redactor → jefe | `EVU3_DURAN_DRAYER.docx` (6 páginas como máximo) + `.rar` |

**Por qué este orden**
- Sin la app corriendo en el emulador no se puede depurar, probar con Appium ni auditar el APK.
- La **bitácora de depuración se lleva desde la fase 1**. Es el criterio que más vale (40 puntos) y lo que se evalúa es la evidencia real: síntoma, herramienta, causa, solución y captura de antes y después.
- Firebase (fase 2) va antes que Appium (fase 4) porque cambia el login y si no habría que reescribir las pruebas.

Las capturas de las ventanas de Android Studio (Profiler, Logcat, Device Manager) las saca el usuario. Las pantallas del emulador se pueden sacar con `adb exec-out screencap -p > archivo.png`.

---

## 4. Decisiones tomadas

| Tema | Decisión | Por qué |
|---|---|---|
| Jest | **Se mantiene Vitest** | La pauta dice "*como* Jest", así que es un ejemplo. Vitest tiene la misma API, es el corredor oficial de Angular 22 y ya hay 163 pruebas. Se justifica en el informe |
| E2E en emulador | **Appium + WebdriverIO + UiAutomator2** | La app es híbrida: los permisos son nativos y la interfaz es web. Appium cambia de contexto; Playwright no puede |
| Autenticación | **Firebase Authentication** (propuesta; falta que el usuario cree el proyecto en console.firebase.google.com) | Plan gratuito, funciona en el WebView de Capacitor y tiene un emulador local para las pruebas automatizadas |
| iOS | No se emula | Sin macOS no hay simulador de iOS (se trabaja en Windows 11; antes, en Ubuntu). Se cubren 3 versiones de Android en 2 tamaños de pantalla, más la web en Chromium y WebKit con Playwright |
| Imágenes de emulador | **Google Play x86_64** | Permiten actualizar el WebView: la app exige Chrome 119 o superior (`.browserslistrc`) |
| Método de trabajo | Explicar y después delegar en subagentes | Sustituye al método de la U2, en el que el usuario escribía el código a mano |
| WebView antiguo (H3, D7) | **Las dos cosas:** `android.minWebViewVersion: 119` + `server.errorPath` con página de aviso, **y** actualizar el WebView desde Play Store (el usuario inicia sesión en el emulador) | El aviso evita la pantalla en blanco en un teléfono real; la actualización hace que la app funcione en los emuladores |
| HTTP bloqueado en Android (D8) | **API por HTTPS** en el puerto 3443 con certificado local (`npm run certs`), elegido por el usuario frente a permitir HTTP hacia `localhost` en debug | Ninguna excepción para enviar HTTP sin cifrar. Release no confía en el certificado local; debug solo para `localhost` (`domain-config`) |
| Red de la API y Appium | **Solo `127.0.0.1`** (`API_HOST` para cambiarlo) y Appium con `address: '127.0.0.1'` | Revisión de seguridad: la red del PC es Pública y el cortafuegos dejaba entrar a Node |
| Fase 2: login (aprobado el 2026-12-05) | **Firebase Auth con correo y contraseña**, SDK web (`firebase`, `initializeAuth` + `indexedDBLocalPersistence`), sin plugin nativo. Configuración en `.env` (fuera de git) y `.env.example` sin valores. Se eliminan las cuentas locales PBKDF2 | Funciona igual en Android y web, y mantiene la sesión sin internet. Google Sign-In no funciona dentro de un WebView |
| Fase 2: API | **`firebase-admin` verifica el ID token** (firma, proyecto y caducidad). El usuario pasa a ser el `uid` y desaparece el registro por "primer contacto" | Librería oficial antes que una verificación de JWT propia. Quita el riesgo de que el primero que llegue se apropie de un usuario |
| Fase 2: cifrado | **AES-GCM de 256 bits** (Web Crypto), con llave aleatoria por usuario guardada en el **Android Keystore** (plugin de almacenamiento seguro) y un IV nuevo en cada guardado. En la web, llave no extraíble en IndexedDB (más débil, se documenta). `allowBackup="false"`. Se borran las cuentas y tareas antiguas sin cifrar | La llave queda fuera de los archivos de la app y una copia de esos archivos no sirve sin ella |
| Fase 2: pruebas | Unitarias con mocks; API y Playwright con el **emulador de Firebase Auth**; Appium con el **proyecto real y cuentas de prueba** (credenciales en `.env`). La prueba de registro borra su cuenta | En Android el emulador de Firebase solo habla HTTP sin cifrar, y habría que abrir la excepción que se rechazó en D8 |

---

## 5. Matriz de emuladores

| Emulador | Perfil | Android | Imagen | Para qué |
|---|---|---|---|---|
| `Medium_Phone_API_37.0` | Teléfono mediano, 1080×2400 | 17 (API 37) | Google Play x86_64 | Versión actual. WebView 145 |
| `Tablet_API_34` | Medium Tablet, 2560×1600 | 14 (API 34) | Google Play x86_64 (`android-34-ext8`) | Pantalla grande, versión intermedia. WebView 113 de fábrica |
| `Pixel_4_API_30` | Pixel 4, 1080×2280 | 11 (API 30) | Google Play x86_64 | Versión antigua, permiso "solo esta vez". WebView 83 de fábrica |

Los tres tienen 2 GB de RAM, GPU del PC, teclado del PC, Play Store, cámara trasera `virtualscene` y delantera `emulated`. `avdmanager` crea los emuladores con Play Store, GPU y teclado desactivados aunque la imagen sea de Google Play: hay que corregir el `config.ini` (`PlayStore.enabled=true`, `hw.gpu.enabled=yes`, `hw.keyboard=yes`).

SDK necesario: platforms **android-36** (`compileSdkVersion` del proyecto) y 37, build-tools 36, **Command-line Tools (latest)**, Emulator y Platform-Tools.

---

## 6. Hallazgos a verificar en la fase 1 (candidatos para la bitácora)

> Resultado (2026-12-05), detalle en la bitácora: **H1 confirmado** y resuelto con `adb reverse` (D3), **H2 descartado** y **H4 correcto** (D4). **H3 confirmado** en Android 11 (D7: pantalla en blanco por `static{}` de ES2022), resuelto con el aviso y la actualización del WebView a 139. Falta Android 14. Hallazgo nuevo: **D8** (`ERR_CLEARTEXT_NOT_PERMITTED` en Android 11), resuelto con HTTPS.

- **H1.** `npm run build` usa `environment.prod.ts`, con `apiUrl = http://localhost:3000/api`. Dentro del emulador, `localhost` es el propio emulador y no el PC. Solución prevista: `adb reverse tcp:3000 tcp:3000`, o `10.0.2.2`.
- **H2.** La app corre en `https://localhost` (esquema por defecto de Capacitor) y llama a la API por `http`. Posible bloqueo por contenido mixto en el WebView. Mirarlo con `chrome://inspect`.
- **H3.** La app exige Chrome 119 o superior, y el WebView de fábrica es más viejo en **dos** emuladores: 83 en Android 11 y 113 en Android 14 (comprobado con `adb shell dumpsys webviewupdate`). La app podría salir en blanco en ambos. Opciones: actualizar el WebView desde Play Store o fijar `android.minWebViewVersion` en `capacitor.config.ts` para mostrar un aviso claro.
- **H4.** Los CORS de la API ya permiten `https://localhost` (Capacitor Android): **no** debería fallar por CORS.

---

## 7. Arquitectura rápida (para encargos)

- `src/app/services/`: `auth.service.ts` (PBKDF2, Preferences), `task.service.ts` (Preferences por usuario), `camera.service.ts`, `location.service.ts`, `sync.service.ts`, `network.service.ts`, `permissions.ts`
- `src/app/api/`: `task-api.service.ts` (API propia), `todo-import.service.ts` (DummyJSON), `weather.service.ts` (Open-Meteo), `interceptors.ts`
- `api/server.mjs`: servidor Node sin dependencias (CORS con lista blanca, límite de peticiones, validación, `If-Match`)
- `e2e/`: Playwright (auth, tasks, peripherals, api) · `android/`: Capacitor 8, AGP 8.13, Gradle 8.14.3, minSdk 24, compile/target 36

---

## 8. Estado actual

**Última actualización: 2026-12-05.** Se trabaja en el PC nuevo: Windows 11, Ryzen 5 8500G (6 núcleos y 12 hilos), 15,6 GB de RAM. Tiene más CPU que el anterior (4 núcleos) pero la misma RAM, así que conviene **un emulador abierto a la vez**, y Appium recorrerá los 3 en serie.

- PC anterior (Ubuntu, 4 núcleos, 15 GB): iba al límite. Allí el APK de depuración llegó a compilar (BUILD SUCCESSFUL en 9 min 6 s la primera vez, `app-debug.apk` de 8,7 MB) con el emulador de API 37 (Android 17, WebView 145.0.7632.218).
- **Fase 0 en Windows: completa.** Node 26.5, Ionic CLI 7.2, Android Studio 2026.2 (en `D:\AndroidStudio`), SDK en `D:\Android\Sdk` y emuladores en `D:\Android\avd` (`ANDROID_AVD_HOME`). En el SDK: build-tools 36, platforms 36 y 37, Command-line Tools 24.0 y las imágenes Google Play x86_64 de las API 37, 34 (`android-34-ext8`, que es la base) y 30. Los 3 emuladores de la sección 5 arrancan; primer arranque en frío: API 30 en 181 s, API 34 en 207 s y API 37 en 96 s. El SDK y los emuladores se movieron desde C: porque la instalación de imágenes llenó el disco (0 GB libres); D: tiene más de 400 GB libres. La aceleración del emulador funciona con WHPX (`emulator -accel-check`). Además: JDK 21 Temurin (`JAVA_HOME` del sistema), `ANDROID_HOME`, `ANDROID_SDK_ROOT` y `PATH` del usuario, Appium 4.0.2 + uiautomator2 10.4.3, WinRAR, `npm ci` y Chromium de Playwright. Gradle 8.14.3 descargado: arranca con el JDK 21 (`gradlew.bat --version`).
- **Pendiente de la fase 0:** Docker Desktop, que se necesita en la fase 5. En el SDK hay unos 30 GB de imágenes que el proyecto no usa (ATD, automotive, 16 KB), y la `android-36.1 / google_apis_ps16k` quedó con el `package.xml` corrupto por el disco lleno: provoca un aviso en cada `sdkmanager`/`avdmanager`. Se pueden desinstalar. Ojo: `sdkmanager` avisa de que está obsoleto y de que lo sustituye la CLI `android sdk` (para los scripts de la fase 3).
- **Base verificada en Windows:** 163/163 pruebas unitarias, 15/15 de API, 28/28 e2e (Playwright, Mobile Chrome) y lint limpio.
- **Ajustes de portabilidad de Linux a Windows** (todavía sin commit):
  - `test:api` era `node --test api/`. En Windows, Node toma la carpeta como si fuera un módulo y falla. Ahora es `node --test "api/*.test.mjs"`: el patrón lo expande Node, así que funciona en los dos sistemas.
  - Con `core.autocrlf=true`, los archivos se descargaban con CRLF y Prettier marcaba 81. Se añade `.gitattributes` con `* text=auto eol=lf` (los `.bat` y `.cmd` se dejan tal cual).
  - npm 11 avisa de que no ejecutó los scripts de instalación de esbuild, lmdb, msgpackr-extract y @parcel/watcher. No hace falta: se comprobó que cargan con sus binarios precompilados.
- **Fase 1:** `npm run build` y `npx cap sync android` funcionan. El APK compila con el JDK 21 en **1 min 42 s** la primera vez (338 tareas; en el PC anterior, 9 min 6 s), y genera `app-debug.apk` de 8,7 MB.
- **Fase 1 en el API 37: hecha.** La bitácora ya tiene las entradas D1 a D6 (falta de RAM en el PC, capturas en negro, H1, H2/H4, `UNIMPLEMENTED` y `PUT` cancelado). Para inspeccionar el WebView se usa CDP (`adb forward` o Playwright `_android`); los scripts de diagnóstico no están en el repo.
- **Reglas de trabajo aprendidas (D1):** después de compilar hay que ejecutar `cd android; .\gradlew.bat --stop` (los demonios de Gradle y Kotlin ocupan 2,3 GB). Además, un solo emulador a la vez y nada de compilar ni ejecutar `npm install` con el emulador abierto.
- **Fase 4 adelantada (pruebas en emulador):** el `programador` montó `e2e-android/` (Appium 4 + WebdriverIO 10 + UiAutomator2), con `npm run test:android` para los 3 AVD en serie y `npm run test:android:one` para uno (variable `AVD`). En el API 37 pasan las 7 pruebas de 6 specs (smoke ×3, auth, gps, permiso-denegado y sin-conexion) en 96 s. La de la cámara está en `it.skip`: abre la app de cámara del sistema, cuya interfaz cambia según la versión de Android, y antes hay que mapearla en cada API. Para llegar a verde se corrigieron 2 fallos de las pruebas (bitácora P1 y P2), y `ng lint` ahora revisa también `e2e-android/` (`angular.json`). Faltan las API 30 y 34.
- **Informe:** el borrador está en `docs/u3/informe/INFORME_U3_BORRADOR.md`, con marcadores `[PENDIENTE]` y `[FIGURA n]`. La sección 3 tiene D1–D7; **faltan D8, la recaída de D1 y el dato nuevo de D2** (copiarlos de la bitácora).
- **Fase 1 en `Pixel_4_API_30` (2026-12-05):**
  - D7: con el WebView 83 la app quedaba en blanco. Ahora muestra el aviso (`src/assets/webview-desactualizado.html`, verificado con un toque real en "Abrir en Google Play"). El usuario inició sesión en Play Store dentro del emulador y actualizó el WebView a **139.0.7258.158**, que se conserva entre arranques.
  - Appium con HTTP: 6/7, y `sin-conexion` fallaba por D8.
  - D8 resuelto con HTTPS: `npm run certs` + API en 127.0.0.1:3000 (HTTP) y 127.0.0.1:3443 (HTTPS) + `environment.prod.ts` en `https://localhost:3443/api` + `network_security_config` (main sin HTTP en claro; debug confía en `@raw/api_local_cert` solo para `localhost`). Verificado: `fetch('https://localhost:3443/api/health')` desde el WebView 139 devuelve **200**.
  - `revisor-seguridad` revisó todo: veredicto "commit con cambios menores", y las correcciones ya están aplicadas (loopback, Appium en 127.0.0.1, `domain-config`, robustez del generador y del arranque, `icacls` en Windows, más pruebas). Pruebas: 167 unitarias, 20 de API, 28 e2e (Playwright) y lint, en verde.
  - **Appium en el API 30 con HTTPS: 7/7 aprobadas (cámara omitida) en 367 s**, incluida `sin-conexion`. Fase 1 del API 30 cerrada.
- **Regla de trabajo reforzada (recaída de D1):** nada pesado en el PC (lint, pruebas, Playwright, `npm install`, Gradle) mientras un emulador arranca o trabaja. Hay que ir en serie. Si `adb emu kill` se cuelga, se cierra `qemu-system-x86_64` por su PID, nunca todos los `java` ni todos los `node`.
- **Pendientes recomendados por la revisión (no bloquean):** `npm audit fix` sin `--force` en un commit aparte (14 avisos moderados nuevos de WebdriverIO; el crítico de `cross-spawn` y el alto de `tar` ya existían). Además, el usuario puede quitar en el Firewall de Windows el permiso "Público" de Node.js. **Ojo con el `.rar` de entrega:** generarlo con `git archive` o excluyendo lo ignorado, porque `certs/` tiene la clave privada y `e2e-android/logs/` y `api/data/` tienen datos de prueba.
- **Commit `487a3cc`** ("Prepara la U3: app en emuladores, pruebas Appium y API por HTTPS") en `feature/u3-emuladores`, sin push. Lo posterior (notas del API 34 y capturas) sigue sin commit.
- **Fase 1 en `Tablet_API_34` (2026-12-05):** con el WebView 113 sale el aviso (D7). El usuario inició sesión en Play Store; la actualización se aplicó al pulsar "Update" por adb y el WebView pasó a **158.0.8127.92**. Por CDP: app en `/login` con `ion-app` y `fetch` HTTPS a la API → 200. **Appium con HTTPS: 7/7 aprobadas (cámara omitida), 6 specs en 185 s.** Fase 1 del API 34 cerrada.
- **Informe:** el `redactor` pasó D7 (completo, con Android 11 y 14), D8 y las novedades de D1 a D4 a la sección 3.3. Aviso suyo: la sección 3 probablemente pasa de 1,8 páginas, así que hay que recortar antes de la entrega (comprobarlo en el Word). También hay una **declaración de uso de IA**, al final del borrador y sin nombres. La versión para el Word, con asignatura y profesora, está en `D:\ionic\prueba\EVA_02_Duran_Drayer\AVISO_USO_IA.md`, fuera del repo.

- **Appium en el API 37 con HTTPS:**
  - si Appium arranca el emulador en frío: 5/7 (`auth` y `gps` no encuentran el WebView en 60 s, bitácora **P3**);
  - con el emulador ya encendido: **7/7 en 324 s**.
  - Los 3 emuladores pasan con HTTPS. Fase 1 cerrada, salvo P3, que afecta a la robustez de `npm run test:android`.
- **Aviso de IA en Word:** el generador está en el scratchpad de la sesión. Falta `npm install docx` en una carpeta temporal (no hay pandoc, LibreOffice ni python-docx en este PC).

- **P3 corregido:** espera de preparación de hasta 240 s al WebView en el hook `before` de `wdio.conf.ts`, con volcado de Logcat si se agota. También se arregló `run-all.mjs`, que nunca había llegado a arrancar en Windows (`ERR_PACKAGE_PATH_NOT_EXPORTED` con `@wdio/cli/package.json`). **`npm run test:android` con arranque en frío: OK en los 3 emuladores en 22 min 23 s.** Primer WebView: 41,4 s (API 37), 71,3 s (API 34) y 43,3 s (API 30). La sección 4 del informe la rellena el `redactor` con estos datos.
- **Commit `5e7be42`** ("Cierra la fase 1 en los 3 emuladores y estabiliza Appium tras un arranque en frío"): P3, `run-all.mjs`, documentación, capturas del API 34 y aviso de IA en el borrador. Sin push.

### Fase 2 (Firebase + AES-GCM): estado al 2026-12-05, SIN commit

Plan aprobado por el usuario (decisiones en la sección 4). Todo lo de abajo está en el árbol de trabajo de `feature/u3-emuladores`, sin commit.

**Proyecto Firebase real** (lo creó el usuario):
- Nombre `tasklist-u3`, sin Analytics. App web registrada.
- "Correo electrónico/contraseña" activo y protección contra enumeración activa.
- **Política de contraseñas con mínimo 8, activada.**
- API key restringida por el usuario. Firebase ya la limitaba a sus APIs; sigue funcionando para el login.
- `.env` (fuera de git) tiene `FIREBASE_API_KEY`, `FIREBASE_AUTH_DOMAIN`, `FIREBASE_PROJECT_ID`, `FIREBASE_APP_ID` y `FIREBASE_USE_EMULATOR=false`, más la cuenta de prueba `E2E_EMAIL`/`E2E_PASSWORD`, creada por el usuario en la consola.
- **Nunca imprimir esos valores.** Para comprobarlos: `scratchpad/verificar-env.mjs` (formato y una consulta inofensiva con un correo inexistente → `INVALID_LOGIN_CREDENTIALS`) y `scratchpad/buscar-secretos.mjs repo|<carpeta>`. El scratchpad puede perderse: son dos scripts cortos.

**Qué está hecho:**
- **Configuración:**
  - `scripts/generar-config-firebase.mjs` genera `src/environments/firebase.generated.ts` (ignorado) desde `.env`.
  - Hooks `pre*` en `package.json`. `prebuild` usa `--produccion`, que falla sin la configuración real, con el emulador o con un proyecto `demo-*`.
  - `--demo` fuerza `demo-tasklist` + emulador e ignora `.env`.
  - Configuración incompleta o proyecto real con emulador → error.
  - `.env.example` versionado y sin valores.
- **App:**
  - `AuthService` con Firebase (`initializeAuth` + `indexedDBLocalPersistence`), login por correo y errores genéricos en español. `user()` devuelve `{uid, email}` e `idToken()` el token.
  - El interceptor envía `Authorization: Bearer <ID token>` solo a nuestra API.
  - `legacy-cleanup.ts` borra las claves antiguas sin cifrar.
- **Cifrado:**
  - `encrypted-storage.service.ts` + `data-key-store.ts`: AES-GCM 256, IV de 12 bytes nuevo en cada guardado, AAD = clave de almacenamiento, envoltorio `{"v":1,"iv","ct"}`.
  - DEK por usuario en `@aparajita/capacitor-secure-storage` (cifrada con una llave del Keystore dentro de SharedPreferences) o en IndexedDB no extraíble en la web.
  - Estados de lectura: `empty`, `ok`, `corrupt` y `unavailable` (fallo del Keystore). Con `unavailable` se bloquean los guardados y la sincronización, se reintenta cada 5 s y Home muestra un aviso.
  - El texto plano nunca se acepta. Cola de escritura por clave.
  - `invalidData` de la DEK cuenta como "sin llave"; `osError` como `unavailable`.
- **Android:** `allowBackup="false"` + `dataExtractionRules` (excluye todo). 9 plugins.
- **API** (`api/server.mjs`):
  - `firebase-admin` verifica el ID token (sin `checkRevoked`). Identidad = uid validado, datos en un `Map` y `db.<projectId>.json` (esquema v2).
  - `clasificarErrorVerificador`: token → 401, red/otro → 503, y en el log solo el código.
  - Emulador solo con `demo-*`. `--demo` para e2e.
- **Pruebas:**
  - 222 unitarias, 38 de API y 32 de Playwright (emulador `demo-tasklist` vía `firebase.json`; app e2e en el 4300 con la configuración `e2e` de `angular.json`; API `--demo` en el 3100/3543 con `api/data/e2e-db.json`).
  - Lint en verde.
  - Appium: `loginWithTestAccount()` vacía antes la lista en el servidor; `auth.e2e` registra `e2e+<ts>@example.com` y la borra en `after()`.
  - Contraseñas fuera de los logs: `setValue(..., {mask:true})`, `logLevel: 'warn'` y `e2e-android/appium-log-filters.json`.
- **Revisión de seguridad hecha** ("commit con cambios menores"). Sus hallazgos 1-7, 9 y 11 están corregidos y verificados.
- **Dependencias nuevas:** `firebase`, `firebase-admin`, `@aparajita/capacitor-secure-storage` y `firebase-tools` (dev).

**En curso al guardar esto:**
- Batería de Appium en los 3 emuladores (`npm run test:android`) con Firebase real, la API real reiniciada (`npm run api`) y el APK recompilado con `npm run build`. Salida en `scratchpad/appium-fase2.log`.
- Al terminar:
  1. Anotar el resultado.
  2. Comprobar que `E2E_PASSWORD` no aparece en `e2e-android/logs/` (`node scratchpad/buscar-secretos.mjs e2e-android/logs`).
  3. Si algo falla, diagnosticar. La prueba más frágil es `sin-conexion`, por el refresco del token sin red.
- Los logs viejos de Appium (con una contraseña inventada en claro) se apartaron a `scratchpad/logs-appium-antiguos/`.

**Aprobado por el usuario, pendiente de hacer (políticas de la app):**
1. La pantalla "Permisos y privacidad" (`src/app/permissions/`) pasa a "Privacidad, permisos y condiciones":
   - **Política de privacidad**, solo con datos reales:
     - correo y contraseña → Firebase (Google), la app no guarda la contraseña;
     - tareas → cifradas en el teléfono + nuestra API;
     - ubicación precisa → en la tarea, en el teléfono y en la API;
     - zona aproximada (2 decimales, ~1 km) → Open-Meteo, para el clima;
     - fotos → solo en el teléfono, nunca se envían;
     - DummyJSON → solo descarga.
     - Además: conservación, cómo borrar, derechos (ley chilena de datos personales: 19.628 / 21.719; citar con prudencia), versión y fecha.
   - **Permisos** (INTERNET, ACCESS_FINE/COARSE_LOCATION, CAMERA, ACCESS_NETWORK_STATE): qué hace cada uno, cuándo se pide, qué pasa si se rechaza y cómo revocarlo.
   - **Condiciones de uso:** app académica, uso aceptable, cuenta personal.
   - El texto dice que es una plantilla académica, no asesoría legal.
2. **Consentimiento:** casilla obligatoria al registrarse, con enlace a la política.
3. **"Eliminar mi cuenta":**
   - pide la contraseña de nuevo (`reauthenticateWithCredential`);
   - borra las tareas del servidor con un endpoint nuevo `DELETE /api/tasks`;
   - borra los datos locales y la DEK;
   - borra la cuenta de Firebase (`deleteUser`).
   - Google Play lo exige a las apps que crean cuentas.
4. `docs/PRIVACIDAD.md` con el mismo texto, como URL pública. Sin datos personales: el contacto queda como marcador y los nombres solo en el Word.
5. **Pruebas:** unitarias, de API, Playwright (registro con la casilla y eliminar cuenta en el emulador) y Appium si procede. Después, `revisor-seguridad` otra vez (toca autenticación y un endpoint).
- **Reparto:** `programador` (app, API y pruebas) y `redactor` (textos), sin editar los mismos archivos a la vez. No ejecutar pruebas pesadas mientras un emulador trabaja.

**Después:**
1. **Commit** de la fase 2, cuando el usuario lo pida. El mensaje debe decir que se añadieron Firebase, el cifrado y las políticas.
2. **Bitácora:** casos de la fase 2. Por ejemplo, los hallazgos del revisor como casos de depuración: 401 frente a 503 por DNS; Keystore pasajero que borraba datos.
3. **Informe, sección 5:**
   - Firebase Auth;
   - AES-GCM: precisar que la DEK va cifrada con una llave del Keystore dentro de SharedPreferences, y que el refresh token de Firebase queda en la IndexedDB del WebView sin cifrar;
   - políticas;
   - `npm audit`.
4. Fase 3 (scripts de emuladores y escenarios) y fase 5 (Profiler, Lighthouse, `npm audit`, MobSF y ZAP; necesita Docker Desktop):
   - `npm audit`: 4 avisos altos de `@grpc/grpc-js` dentro de `firebase` → Firestore, que no se usa. No usar `--force`, que bajaría a firebase 9; valorar `overrides`.
   - Falta CSP en `src/index.html`.
5. **Riesgo residual:** un `osError` permanente del Keystore deja el aviso para siempre. Posible botón "Restablecer datos locales".
6. **Pendiente menor:** causa de las capturas nativas en negro (D2), probar `-gpu swiftshader_indirect`.

**Sesión del 2026-12-05 por la tarde (desde las 19:00): el usuario no está en casa y pidió terminar hoy de forma autónoma. Se cortó para reiniciar Windows (instalación de Docker).**
- **Appium de la fase 2:** la batería se cortó con la sesión anterior.
  - API 37: `auth.e2e` falló con "No such context found" al cambiar al WebView, una carrera tras el arranque en frío.
  - `gps.e2e`: `signInWithPassword` respondió "API key not valid…" mientras el usuario cambiaba la restricción de la clave. Pasajero: después la clave funciona.
  - La cuenta temporal `e2e+1796506561357@example.com` probablemente no llegó a crearse (falló antes del registro). Si existe, se borra a mano en la consola de Firebase.
- **Docker:** a las 19:02 hubo una desinstalación explícita y no había WSL. El usuario reinicia Windows para instalarlo. Si no queda listo: auditoría del APK con `apkanalyzer` y pentest propio de la API, dejando scripts de MobSF y ZAP para más tarde. El Profiler de Android Studio no se puede manejar sin el usuario: mediciones con adb y CDP.
- **Hecho:** `docs/PRIVACIDAD.md` (redactor, revisado por el jefe), versión 1.0, 5 de diciembre de 2026.
- **Al cortar estaban EN CURSO (pueden haber quedado a medias: revisar `git diff` y ejecutar las pruebas):**
  1. `programador` de **políticas**:
     - ruta pública `privacidad` con el contenido de `docs/PRIVACIDAD.md` y una prueba de sincronía con el Markdown;
     - la página `permisos` pasa a llamarse "Privacidad, permisos y condiciones", con "Tu cuenta" → "Eliminar mi cuenta";
     - casilla de consentimiento obligatoria al registrarse (modal con la política) y `politica-aceptada:<uid>`;
     - `AuthService.deleteAccount(password)`: reautentica y luego borra, en este orden, `DELETE /api/tasks`, los datos locales y la DEK (`DataKeyStore.delete`) y `deleteUser`. Si falla el servidor, aborta;
     - `DELETE /api/tasks` en la API;
     - pruebas unitarias, de API y Playwright;
     - en Appium: casilla en el registro y eliminar la cuenta desde la interfaz;
     - arreglos de Appium: reintento de `switchContext` ante "No such context found" y mensaje de error REST con el estado HTTP y el texto recortado.
     - Archivos: `src/app/**`, `api/server*.mjs`, `e2e/**` y `e2e-android/**`.
  2. **(TERMINADO y verificado por el jefe: 19/19 en `npm run test:scripts`, y `crear-avds --comprobar` dice OK en los 3 AVD. Falta probar los escenarios contra un emulador encendido.)** `programador` de **fase 3**: `scripts/emuladores/` (`lib.mjs`, `crear-avds.mjs` con `--comprobar`, `arrancar.mjs`, `escenario.mjs` con gps, gps-ruta, sin-red/con-red, red-lenta/red-normal, rotar/vertical/horizontal, bateria-baja/bateria-cargando/bateria-normal y restaurar) más pruebas `node:test`, el script `test:scripts` y un README. Solo toca `scripts/emuladores/**` y los `scripts` de `package.json`.
- **Pendiente de lanzar:** un `programador` para `scripts/auditoria/`:
  - pentest de la API (tokens falsos o sin firma, CORS, métodos, tamaños, JSON malformado, `__proto__`, límite de peticiones, cabeceras, TLS < 1.2), con informe en `docs/u3/auditoria/`;
  - `auditar-apk.mjs` (apkanalyzer: permisos, debuggable, backup, `dataExtractionRules`, cleartext, NSC, exportados);
  - `medir-rendimiento.mjs` (`am start -W` ×5, meminfo, gfxinfo y CDP `Performance.getMetrics`);
  - `mobsf.ps1` y `zap.ps1` para Docker.
- **Después:**
  1. Lighthouse (sirviendo `www/`);
  2. `npm audit`;
  3. revisión de seguridad final;
  4. batería de Appium en los 3 emuladores;
  5. informe (secciones 2.5, 3.4, 5 y 6) recortado a 6 páginas;
  6. Word `EVU3_DURAN_DRAYER.docx`: portada con el nombre de la profesora (dato solo en el Word local y en portada.json, fuera del repo) y la asignatura Desarrollo de aplicaciones móviles, solo en el Word local, nunca en el repo;
  7. `.rar` con `git ls-files -co --exclude-standard`.
- Commits: el usuario no los ha pedido en esta sesión.
- **Tras el reinicio (19:21): Docker Desktop 29.10.1 con WSL 2 FUNCIONA.** Para usarlo: `C:\Program Files\Docker\Docker\resources\bin\docker.exe`, que no está en el PATH de las terminales viejas. Con Docker encendido quedan unos 5 GB de RAM libres: pararlo antes de la batería con emuladores (`docker desktop stop`).
  - **Políticas TERMINADAS** (revisado por el jefe): **275 unitarias, 43 de API y 39 de Playwright**, lint en verde.
    - **App:** `privacy.content.ts` + `privacy.page` (`/privacidad`, pública), el organismo `policy-document` (página + modal del registro), `policy-consent.service` (`politica-aceptada:<uid>`) y `user-data-keys.ts`.
    - **Borrado:** `AuthService.deleteAccount`, en el orden acordado: reautenticar → `DELETE /api/tasks` (si falla, aborta) → `removeUserData` + DEK → `deleteUser`. Durante el borrado, la señal `deletingAccount` frena la sincronización.
    - **API:** `DELETE` solo para el uid del token, idempotente y con el límite de peticiones.
    - **Appium:** `deleteAccountFromUi`, la casilla en el registro, el reintento de `switchToWebview` y los mensajes REST enmascarados. Los selectores están sin probar en un emulador.
  - **Prueba intermitente:** `auth.service.spec` falla en algunas ejecuciones porque `vi.mock('firebase/...')` no se aplica según el orden de carga del builder de Angular (el jefe lo confirmó: 1 fallo en 2 ejecuciones). **RESUELTO:** `FIREBASE_AUTH_API` (`InjectionToken` con el SDK) y el spec con un doble, sin ningún `vi.mock` en `src/`. 5/5 verdes del programador más 2/2 del jefe, con el lint en verde.
  - **Auditoría TERMINADA** (`scripts/auditoria/`, con resúmenes en `docs/u3/auditoria/`; npm `audit:apk|lighthouse|mobsf|zap|pentest` y `perf:medir`):
    - **APK:** sin claves privadas, sin la contraseña y sin tráfico en claro; `allowBackup=false` y `dataExtractionRules`. Exportados solo `MainActivity` y `ProfileInstallReceiver` (protegido con `DUMP`).
    - **Lighthouse móvil:** rendimiento 91 (64 en la primera ejecución en frío; tomar la mediana), accesibilidad 94 (`viewport` con `user-scalable=no`), buenas prácticas 100 y SEO 82 (sin meta descripción y `robots.txt` no válido). Unos 118 KiB de JavaScript sin usar.
    - **MobSF:** 50/100 (3 altos, 10 medios); los altos son del build de depuración. Hay JUnit empaquetado en el APK, conviene excluirlo.
    - **ZAP:** 6 escaneos y 1.604 peticiones, 0 altas y 0 medias. La API corre en `node:24-alpine` dentro de una red Docker interna, con `auth-falso.mjs` solo dentro del contenedor.
    - **Pentest:** 84/88. Fallos bajos: falta `Cross-Origin-Resource-Policy`; los textos aceptan caracteres de control; el 405 va sin `Allow`; no hay HSTS (aplazable, hace falta un dominio público).
    - Imágenes Docker descargadas: MobSF 2,56 GB, ZAP 3,49 GB y `node:24-alpine`.
    - Siguiente:
      1. corregir los 3 fallos bajos de la API, el `viewport`, la meta descripción y `robots.txt` (Lighthouse antes/después);
      2. medir el rendimiento con `perf:medir` en los 3 emuladores con el APK final.
  - **Revisión de seguridad final: "commit con cambios menores".** Sin secretos, inyección, XSS ni IDOR; las correcciones anteriores siguen en su sitio.
    - (1) El nombre de la profesora estaba en este archivo → **corregido por el jefe** (0 coincidencias en archivos versionables; antes de cada commit, buscar con `git grep -i` los apellidos de la profesora).
    - (2) Datos recreados tras eliminar la cuenta (otro dispositivo con un token válido; sincronización en curso) y (3) carrera TOCTOU en `PUT` → **programador de la API, en curso**: lápidas `deletedUids` con 410 durante 2 h, `PUT` sin `await` entre comprobar y escribir, más CORP, `Allow` en el 405 y caracteres de control.
    - Al **programador de la app, en curso**:
      - (2) parte cliente: volver a comprobar `deletingAccount`, `whenIdle` y el 410;
      - (4) escritura tardía que recrea la DEK: uid cerrado;
      - (8) mensaje si falla `deleteUser`;
      - (5) quitar `@capacitor/haptics`, que solo añadía el permiso VIBRATE;
      - (6) la política, versión 1.1: clima y `externalId` sincronizados, y "este teléfono";
      - (7) posible JPEG original sin cifrar en la caché, a verificar con `adb shell run-as io.ionic.starter ls -lR cache files`;
      - `overrides` de `@grpc/grpc-js`;
      - Lighthouse: `viewport` sin `user-scalable=no`, meta descripción y `robots.txt`.
    - Aceptado y documentado: (9) el consentimiento se guarda, pero no se vuelve a pedir si cambia la versión (alcance académico); (11) los apellidos del equipo están en `appName` desde la U2.
    - Pendiente de verificar en el emulador: el filtro de logs de Appium con escrituras reales (`/value`).
  - **Correcciones finales HECHAS** (verificadas por el jefe):
    - **API, 51 pruebas:** lápidas con 410, `PUT` sin TOCTOU, CORP, `Allow` y caracteres de control → 422.
    - **App:**
      - **289 unitarias y 39 de Playwright;**
      - ganchos `addDeleteAccountHooks`, `whenIdle`, el 410 → `accountGone` y el uid cerrado en `removeUserData`;
      - mensaje propio si falla `deleteUser`;
      - `@capacitor/haptics` quitado (sin VIBRATE) y `@capacitor/filesystem` borra la foto temporal;
      - `overrides` de grpc → `npm audit --omit=dev` = 0;
      - política 1.1;
      - `index.html` con `viewport`, `description` y `lang="es"`, y `robots.txt`.
    - **Lighthouse después:** 96/100/100/100 (antes 91/94/100/82). La comparación está en `docs/u3/auditoria/lighthouse.md`.
    - **Informe:**
      - el redactor lo reescribió a unas 1.850 palabras y salen 9 páginas en el PDF;
      - el jefe quitó el salto de página del anexo en `generar-informe.mjs` y unió las dos capturas en `informe/figura1-webview.png` (11 cm);
      - rellenados los `[DATO]` de las pruebas, Lighthouse, el pentest y `npm audit`. Faltan los de la batería, el rendimiento y los escenarios, y el último recorte.
    - **Bitácora:** el redactor está añadiendo D9-D12 y P4-P5.
    - APK final compilado a las 20:08. Docker y WSL apagados (8,3 GB libres). API real arrancada. **Batería final `npm run test:android` en curso** (log en el scratchpad, `appium-final.log`).
    - Después: rendimiento (`perf:medir`), escenarios y la comprobación de la foto en cada emulador.
  - **Batería final: dos intentos fallidos por la misma causa (P6).**
    - Las pruebas que inician sesión daban "Firebase (signInWithPassword): HTTP 400 · API key not valid" en los 3 emuladores; las de humo pasaban.
    - Causa: `.env` tenía 3 líneas pegadas desde la consola con comillas y coma final (`"…",`). El lector de Node (`loadEnvFile`/`parseEnv`) las limpia, así que la app, la API y las comprobaciones funcionaban. Pero `@wdio/cli` hace `import "dotenv/config"` antes de `wdio.conf.ts`, y dotenv conserva la cadena tal cual; `loadEnvFile` no pisa valores existentes.
    - Arreglo: el jefe normalizó `.env` con el valor que da Node (mismos valores, sin mostrarlos) y `wdio.conf.ts` impone `parseEnv(readFileSync(.env))`.
    - **Tercer intento en curso** (`scratchpad/appium-final-3.log`).
    - Probables cuentas huérfanas en Firebase (el registro por la interfaz funcionó, pero su borrado por REST falló): `e2e+1796512243172`, `…2780010`, `…3345506`, `…3753004`, `…4171294` y `…4703326` (y quizá `…6561357`), todas `@example.com`. Las borra el usuario en la consola (Authentication → Usuarios, filtrar por "e2e+"), porque sin contraseña ni cuenta de servicio no se pueden borrar desde aquí.
  - **CIERRE DEL 2026-12-05, unas 22:00 (se acabó el plan del usuario):**
    - **Appium:** pasan los 3 emuladores, 8 aprobadas y 1 omitida en cada uno. API 37 en 6 min 33 s y API 30 en 6 min 38 s (tercera batería, tras P6); la tableta en 7 min 35 s (tras P7). En los logs no hay secretos (22 escrituras `**SECURE**`). P6 y P7 están en la bitácora, que ya tiene 19 casos.
    - **Fase 3 verificada en el emulador real:** `emu:arrancar` y los 8 escenarios funcionan.
    - **Rendimiento** (`docs/u3/auditoria/rendimiento-api{37,34,30}.md`). `medir-rendimiento.mjs` corregido (calentamiento, tiempo agotado y `pidof` tolerante).
    - **Informe** rellenado (sin `[DATO]` en el cuerpo). `EVU3_DURAN_DRAYER.docx` y `.pdf` en `D:\ionic\prueba\EVA_02_Duran_Drayer\` = **7 páginas (portada + 6)**.
    - **2026-12-06, entregables generados** (fuera del repo, en `D:\ionic\prueba\EVA_02_Duran_Drayer\`):
      - `EVU3_DURAN_DRAYER.docx` y `.pdf`: 7 páginas (portada + 6), con el alumno ya puesto en `informe\portada.json`. El logo sigue de marcador: el usuario puede poner la ruta de la imagen en `"logo"` y regenerar.
      - `EVU3_DURAN_DRAYER_codigo.rar`: 257 archivos y 1,42 MB, a partir de `git ls-files -co --exclude-standard` (`Rar.exe a -m5 -scfl`). Sin `.env`, `certs/`, `node_modules` ni logs, y sin secretos de `.env` (comprobado).
    - **Logo del IPSS en la portada:** el usuario pasó la imagen, convertida a `informe\logo-ipss.png` con el Chromium de Playwright, a 7 cm de ancho. Siguen siendo 7 páginas.
    - **Commit `4cefc58`** ("Completa la U3: Firebase Auth, cifrado, políticas, auditorías y emuladores"), 115 archivos, sin push. Antes se comprobó que no entraban secretos ni nombres.
    - **Refuerzos del 2026-12-06 por la tarde:**
      - **Android Studio Profiler: HECHO.** Al principio se quedaba en "Loading" porque el agente `perfd` no se desplegaba contra un emulador colgado y no se reintentaba. Se resolvió reiniciando Android Studio y arrancando el emulador desde su Device Manager. Hay captura de "View Live Telemetry" en el Pixel 4 (`docs/u3/capturas/fase5-profiler-telemetria-api30.png`, Figura 2 del informe): memoria estable en ~182 MB y picos de CPU por toque.
      - **Prueba de cámara en Appium: HECHA, pasa en los 3 emuladores** (`camara.e2e.ts` + `helpers/camara.ts`).
        - La prueba pulsa "Wait" ante "System UI isn't responding" y repite el obturador si no surte efecto.
        - El Pixel 4 usa la cámara trasera `emulated`, porque `virtualscene` falla en Android 11 (P8); actualizado en `config.ini` y en la matriz.
        - **Verifica D12 en el dispositivo:** `run-as … find cache files -iname *.jp*g` no devuelve nada.
        - La bitácora tiene 20 casos (D1-D12, P1-P8).
      - Con Android Studio abierto, los emuladores lanzados por `arrancar.mjs` se colgaron dos veces (adb "offline" o "authorizing" y la CPU casi parada). Arrancado desde el Device Manager de Android Studio (Cold Boot), sí funcionó. `arrancar.mjs` ahora espera al gestor de paquetes antes de instalar.
      - **Entregables regenerados el 2026-12-07** (en `D:\ionic\prueba\EVA_02_Duran_Drayer\`):
        - `.docx` y `.pdf` con 7 páginas (portada + 6), con el logo y la Figura 2;
        - `.rar` con 259 archivos y 1,58 MB.
        - Antes se comprobó que no hubiera secretos de `.env` (0 coincidencias en 259 archivos), archivos sensibles ni nombres de la profesora.
        - `npm run lint` y `npm run test:scripts` (19/19) en verde.
    - **PENDIENTE (lo hace el usuario o lo pide):**
      1. Abrir el `.docx` en Word y comprobar que siguen siendo 6 páginas más la portada (el recuento es el de LibreOffice).
      2. Borrar en la consola de Firebase las cuentas huérfanas `e2e+…@example.com`.
      3. **Commit** de los cambios de cámara, Profiler y documentación, cuando el usuario lo pida. Antes, buscar con `git grep -i` los apellidos de la profesora.
  - **(Histórico) En curso, tres programadores en paralelo y sin archivos en común:**
    1. **Políticas:** reanudado para terminar lo que quedó cortado.
    2. **Auditoría** (`scripts/auditoria/` + `docs/u3/auditoria/` + `auditoria-salida/`, ignorado por git):
       - `auditar-apk`, `lighthouse`, `mobsf` (Docker, 127.0.0.1:8000), `zap` (API en un contenedor `node:24-alpine` dentro de una red Docker interna + `zap-baseline`/`zap-full-scan`), `pentest-api` (puertos 3200/3643) y `medir-rendimiento` (lo ejecuta el jefe con un emulador encendido);
       - los fallos reales de la API no los corrige ese programador: los describe.
    3. **Generador del Word**, fuera del repo, en `D:\ionic\prueba\EVA_02_Duran_Drayer\informe\`:
       - `generar-informe.mjs`: borrador Markdown → `EVU3_DURAN_DRAYER.docx` (carta, Arial 12, 1,15, justificado, numeración desde la página 2), más `portada.json` con el nombre de la profesora (dato solo en el Word local y en portada.json, fuera del repo) y marcadores para los alumnos y el logo;
       - `convertir-pdf.mjs`: Gotenberg en 127.0.0.1:3300, para contar las páginas.

**Siguiente paso (al retomar):**
1. Comprobar el estado: `git status`, `adb devices` y que la API esté levantada (`npm run api` en modo real: debe decir "verificando tokens del proyecto …" sin aviso de emulador).
2. Si la batería de Appium no llegó a terminar, repetirla: `npm run test:android`, con la API real arrancada y el APK de `npm run build`.
3. Hacer las políticas de la app (lista de arriba, ya aprobada).

---

## 9. Guía de instalación del entorno

### 9.1 Ubuntu

1. **Node** con nvm (versión 26) y **Java 21** (`sudo apt install openjdk-21-jdk`).
2. **Android Studio:** extraer el `.tar.gz` en `~/.local/share/android-studio`, sin sudo, para que pueda actualizarse solo. Crear el acceso `~/.local/share/applications/android-studio.desktop` y el enlace `~/.local/bin/android-studio`. Claude puede hacer este paso.
3. Asistente **Standard** con el SDK en `~/Android/Sdk`. En el **SDK Manager**: Android 16 (API 36), las imágenes Google Play x86_64 de las API 37, 34 y 30, y en SDK Tools las **Command-line Tools (latest)**.
4. **Device Manager:** crear los 3 emuladores de la [sección 5](#5-matriz-de-emuladores).
5. Variables de entorno. Mejor en `~/.profile`, para que las vean también las apps del menú y las shells no interactivas; requiere volver a iniciar sesión:
   ```bash
   export JAVA_HOME=/usr/lib/jvm/java-21-openjdk-amd64
   export ANDROID_HOME="$HOME/Android/Sdk"
   export ANDROID_SDK_ROOT="$ANDROID_HOME"
   export PATH="$PATH:$ANDROID_HOME/platform-tools:$ANDROID_HOME/emulator:$ANDROID_HOME/cmdline-tools/latest/bin"
   ```
6. `npm i -g @ionic/cli appium`, luego `appium driver install uiautomator2` y `appium driver doctor uiautomator2`.
7. Dentro del repo: `npm install` y `npx playwright install chromium`.
8. `sudo apt install rar` y **Docker** (para MobSF y ZAP en la fase 5).
9. Comprobar que el KVM esté accesible (`ls -l /dev/kvm`) para que el emulador vaya acelerado.

### 9.2 Windows 11

1. **Node 26** (instalada: 26.5) y **JDK 21**: `winget install EclipseAdoptium.Temurin.21.JDK`. El instalador define `JAVA_HOME` del sistema y lo pone primero en el `PATH`. No hay que usar el Java 25 de Android Studio para Gradle (ver `CLAUDE.md`).
2. **Android Studio** con su instalador. El asistente Standard deja el SDK en `%LOCALAPPDATA%\Android\Sdk`, en C:. Si C: tiene poco espacio, mejor ponerlo en otro disco (aquí `D:\Android\Sdk`, y los emuladores en `D:\Android\avd`): cada imagen ocupa de 2 a 8 GB y cada emulador unos 7 GB.
3. **SDK Manager:** igual que el paso 3 de la subsección 9.1. Marcar "Show Package Details" para ver las imágenes de sistema.
4. **Emuladores:** los de la [sección 5](#5-matriz-de-emuladores). Claude los crea con `avdmanager` y corrige su `config.ini` (ver la nota de la sección 5), o se crean a mano desde el Device Manager. Si faltan las Command-line Tools, se pueden instalar con un `sdkmanager` temporal descomprimido **fuera** de `<SDK>\.temp`, porque `sdkmanager` vacía esa carpeta al instalar y se borra a sí mismo.
5. **Variables del usuario:** `ANDROID_HOME` y `ANDROID_SDK_ROOT` = la carpeta del SDK, y `ANDROID_AVD_HOME` = la de los emuladores si no es la predeterminada. Añadir al `PATH` `platform-tools`, `emulator` y `cmdline-tools\latest\bin`. Las terminales abiertas antes no las ven.
6. `npm i -g @ionic/cli appium` y `appium driver install uiautomator2`.
7. Dentro del repo: `npm ci` y `npx playwright install chromium`.
8. `winget install RARLab.WinRAR` y, para la fase 5, `winget install Docker.DockerDesktop` (usa WSL2).
9. Aceleración: `emulator -accel-check` debe decir que WHPX está instalado y es usable. Es el equivalente al KVM de Linux.
10. Compilar: `cd android; .\gradlew.bat assembleDebug`.

---

## 10. Archivos que NO están en el repo

Quedaron en el PC anterior, en `~/proyectos/EVA_02_Duran_Drayer/`, fuera de git:
- `EVU2_DURAN_DRAYER.docx`: informe de la U2. Sirve de modelo de formato.
- `capturas_informe/build.js`: generador del informe U2 con la librería `docx` (Arial 12, 1,15, portada, numeración). Se puede reutilizar en la fase 6. **No se sube al repo** porque tiene datos personales en la portada.
- `capturas_informe/*.png`, `shots.mjs`, `desk.mjs`: capturas y scripts de la U2.
- `referencia_paso3_gps/` y `android_respaldo_teleport/`: material antiguo de la U2, ya no hace falta.

Si se quieren en el PC nuevo, copiarlos a mano (USB o nube) **fuera** de la carpeta del repo.

En el PC con Windows, esos archivos van fuera del repo, por ejemplo en `D:\ionic\prueba\EVA_02_Duran_Drayer\`.
