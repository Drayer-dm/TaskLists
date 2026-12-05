# TaskList: instrucciones para Claude

Responde siempre en español.

App de tareas **Ionic 9 + Angular 22 (standalone, sin zone.js) + Capacitor 8** para la asignatura *Desarrollo de aplicaciones móviles* (IP San Sebastián).
La U2 está entregada. **Ahora se trabaja la Evaluación U3**, en la rama `feature/u3-emuladores`.

## Al empezar una sesión
1. Lee **`docs/u3/CONTEXTO_U3.md`**: pauta, rúbrica, plan por fases, decisiones tomadas y **estado actual**.
2. Comprueba el estado real antes de seguir: rama, `git status`, emuladores (`emulator -list-avds`, `adb devices`).
3. Al terminar cada fase, actualiza la sección "Estado actual" de `CONTEXTO_U3.md` y la bitácora `docs/u3/BITACORA_DEPURACION.md`.

## Forma de trabajar
- **Primero se explica, después se ejecuta.** Antes de cada fase, cuéntale al usuario qué se va a hacer, cómo y por qué de esa manera. Espera su visto bueno.
- **Trabajo delegado en subagentes**, con la sesión principal como jefe técnico (Opus): planifica, reparte, revisa y responde. Los subagentes están en `.claude/agents/`:

| Subagente | Modelo | Para qué |
|---|---|---|
| `programador` | Sonnet | Implementar, corregir, refactorizar y escribir tests |
| `redactor` | Haiku | Commits, comentarios, documentación y textos del informe |
| `revisor-seguridad` | Opus | Revisión de seguridad y calidad (solo lectura). Obligatoria antes de un commit que toque autenticación, datos, endpoints o configuración |

  - Cada encargo dice qué hacer, en qué archivos, con qué restricciones y qué significa "terminado". El subagente no ve la conversación.
  - Dos subagentes nunca editan los mismos archivos a la vez.
  - Lo que devuelve un subagente es un informe, no una prueba: el jefe revisa el diff y las pruebas antes de dar algo por hecho.
  - El jefe hace directamente lo trivial: una línea, un comando o una duda.
- **El usuario instala por su cuenta** las herramientas del sistema (descargas y `sudo`). Claude le da los comandos uno por uno, coloca y configura lo instalado y comprueba que funcione.
- Nunca trabajar en `master`: una rama por tarea (`feature/...`, `fix/...`).
- Commits **solo cuando el usuario lo pida**, en español y en imperativo.

## Seguridad (no negociable)
- Nada de contraseñas, tokens ni claves en el código ni en git: usar variables de entorno y `.env` (en `.gitignore`).
- **El repo de GitHub es público**: no subir datos personales. Por ejemplo, la portada del informe (nombres del equipo y de la profesora) va solo en el `.docx` local.
- Validar la entrada en el servidor (`api/server.mjs`). CORS con lista blanca, nunca `*`.
- No desactivar autenticación, validaciones ni protecciones "para que funcione" sin explicarlo y que el usuario lo acepte.

## Comandos
```bash
npm install
npm run api          # API de sincronización en http://localhost:3000/api
npm start            # app web en http://localhost:4200
npm run lint         # ESLint + Prettier + tipos de e2e
npm run test:unit    # Vitest (163 pruebas al empezar la U3)
npm run test:api     # node:test sobre el servidor real (15 pruebas)
npm run test:e2e     # Playwright (necesita: npx playwright install chromium)
```
Android:
```bash
npm run build && npx cap sync android
(cd android && ./gradlew assembleDebug)                 # APK en android/app/build/outputs/apk/debug/
adb install -r android/app/build/outputs/apk/debug/app-debug.apk
adb reverse tcp:3000 tcp:3000                           # el emulador llega a la API del PC por localhost:3000
```
Si la shell no es interactiva, `~/.bashrc` corta antes de definir el SDK. En ese caso hay que exportarlo a mano:
`export ANDROID_HOME=$HOME/Android/Sdk; export PATH=$PATH:$ANDROID_HOME/platform-tools:$ANDROID_HOME/emulator:$ANDROID_HOME/cmdline-tools/latest/bin`
