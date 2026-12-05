# Contexto de la Evaluación U3 (traspaso entre sesiones y PCs)

Este documento es la **fuente de verdad** para retomar el trabajo en cualquier PC o sesión nueva.
Claude lo actualiza al terminar cada fase, en la sección [Estado actual](#8-estado-actual).

---

## 1. Cómo retomar

**En un PC nuevo**
1. `git clone https://github.com/Drayer-dm/TaskLists.git` y después `git checkout feature/u3-emuladores`.
2. Instalar el entorno siguiendo la [sección 9](#9-guía-de-instalación-del-entorno).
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
| iOS | No se emula | En Linux no hay simulador de iOS. Se cubren 3 versiones de Android en 2 tamaños de pantalla, más la web en Chromium y WebKit con Playwright |
| Imágenes de emulador | **Google Play x86_64** | Permiten actualizar el WebView: la app exige Chrome 119 o superior (`.browserslistrc`) |
| Método de trabajo | Explicar y después delegar en subagentes | Sustituye al método de la U2, en el que el usuario escribía el código a mano |

---

## 5. Matriz de emuladores

| Emulador | Perfil | Android | Imagen | Para qué |
|---|---|---|---|---|
| `Medium_Phone_API_37.0` | Teléfono mediano | 17 (API 37) | Google Play x86_64 | Versión actual. WebView 145 |
| `Tablet_API_34` | Medium Tablet | 14 (API 34) | Google Play x86_64 | Pantalla grande, versión intermedia |
| `Pixel_4_API_30` | Pixel 4 | 11 (API 30) | Google Play x86_64 | Versión antigua, permiso "solo esta vez", probable WebView viejo |

SDK necesario: platforms **android-36** (`compileSdkVersion` del proyecto) y 37, build-tools 36, **Command-line Tools (latest)**, Emulator y Platform-Tools.

---

## 6. Hallazgos a verificar en la fase 1 (candidatos para la bitácora)

- **H1.** `npm run build` usa `environment.prod.ts`, con `apiUrl = http://localhost:3000/api`. Dentro del emulador, `localhost` es el propio emulador y no el PC. Solución prevista: `adb reverse tcp:3000 tcp:3000`, o `10.0.2.2`.
- **H2.** La app corre en `https://localhost` (esquema por defecto de Capacitor) y llama a la API por `http`. Posible bloqueo por contenido mixto en el WebView. Mirarlo con `chrome://inspect`.
- **H3.** El WebView que trae de fábrica Android 11 probablemente sea más viejo que Chrome 119, y la app podría salir en blanco. Opciones: actualizar el WebView desde Play Store o fijar `android.minWebViewVersion` en `capacitor.config.ts` para mostrar un aviso claro.
- **H4.** Los CORS de la API ya permiten `https://localhost` (Capacitor Android): **no** debería fallar por CORS.

---

## 7. Arquitectura rápida (para encargos)

- `src/app/services/`: `auth.service.ts` (PBKDF2, Preferences), `task.service.ts` (Preferences por usuario), `camera.service.ts`, `location.service.ts`, `sync.service.ts`, `network.service.ts`, `permissions.ts`
- `src/app/api/`: `task-api.service.ts` (API propia), `todo-import.service.ts` (DummyJSON), `weather.service.ts` (Open-Meteo), `interceptors.ts`
- `api/server.mjs`: servidor Node sin dependencias (CORS con lista blanca, límite de peticiones, validación, `If-Match`)
- `e2e/`: Playwright (auth, tasks, peripherals, api) · `android/`: Capacitor 8, AGP 8.13, Gradle 8.14.3, minSdk 24, compile/target 36

---

## 8. Estado actual

**Última actualización: 2026-12-05.** El usuario se cambia a un PC más potente.

- El PC anterior (4 núcleos, 15 GB) iba al límite: carga de 13 con Android Studio, emulador y Gradle a la vez, y 3,2 GB de RAM libres.
- **Fase 0 (PC anterior):** Android Studio, SDK (platforms 36 y 37, build-tools 36), emulador `Medium_Phone_API_37.0`, Ionic CLI, Appium + uiautomator2, Chromium de Playwright y `rar` instalados. **Faltaban:** Command-line Tools, imágenes de las API 34 y 30 y sus dos emuladores. **En el PC nuevo hay que repetir la fase 0 entera.**
- **Fase 1, empezada:** rama `feature/u3-emuladores` creada. `npm run build` y `npx cap sync android` funcionan. El emulador de API 37 arranca (Android 17, WebView 145.0.7632.218). **El APK de depuración compila:** `./gradlew assembleDebug` terminó con BUILD SUCCESSFUL en 9 min 6 s (338 tareas, la primera vez descargando Gradle) y generó `app-debug.apk` de 8,7 MB. Solo dio avisos de `flatDir` propios de Capacitor, sin importancia. **Todavía no se ha instalado en el emulador:** H1 a H4 siguen sin verificar.
- Base verificada: 163/163 pruebas unitarias y 15/15 de API en verde.

**Siguiente paso:** en el PC nuevo, completar la fase 0 (sección 9). Después seguir con la fase 1: compilar el APK, instalarlo en los 3 emuladores y verificar H1 a H4, anotando cada caso en la bitácora.

---

## 9. Guía de instalación del entorno

Pensada para Ubuntu. Si el PC nuevo usa Windows, Claude la adapta.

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

---

## 10. Archivos que NO están en el repo

Quedaron en el PC anterior, en `~/proyectos/EVA_02_Duran_Drayer/`, fuera de git:
- `EVU2_DURAN_DRAYER.docx`: informe de la U2. Sirve de modelo de formato.
- `capturas_informe/build.js`: generador del informe U2 con la librería `docx` (Arial 12, 1,15, portada, numeración). Se puede reutilizar en la fase 6. **No se sube al repo** porque tiene datos personales en la portada.
- `capturas_informe/*.png`, `shots.mjs`, `desk.mjs`: capturas y scripts de la U2.
- `referencia_paso3_gps/` y `android_respaldo_teleport/`: material antiguo de la U2, ya no hace falta.

Si se quieren en el PC nuevo, copiarlos a mano (USB o nube) **fuera** de la carpeta del repo.
