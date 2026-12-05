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
- **Sin commit:** todo lo posterior a `487a3cc` (P3, `run-all.mjs`, documentación, capturas del API 34 y aviso de IA en el borrador).

**Siguiente paso:**
1. Si la API no está levantada, `npm run api` (comprueba que dice HTTP y HTTPS).
2. Commit de lo pendiente cuando el usuario lo pida (toca solo pruebas y documentación; no hace falta `revisor-seguridad`).
3. Fase 2 (Firebase + AES-GCM): el usuario crea el proyecto en Firebase. Antes, explicarle el plan y esperar su visto bueno.
4. Fase 3 (scripts de emuladores y escenarios) y fase 5 (rendimiento y auditoría, necesita Docker Desktop).
4. Pasar D8 y las novedades al informe. Commit cuando el usuario lo pida (revisor-seguridad ya revisó).
5. Pendiente menor: confirmar la causa de las capturas nativas en blanco o negro (D2) con `-gpu swiftshader_indirect`.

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
