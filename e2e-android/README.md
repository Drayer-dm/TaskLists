# Pruebas e2e en emulador Android (Appium + WebdriverIO)

Prueban la app **compilada** (APK) dentro de un emulador. La app es híbrida: la interfaz es web (WebView) y los
permisos son diálogos nativos de Android, así que cada prueba cambia entre el contexto `WEBVIEW_io.ionic.starter` y
`NATIVE_APP`.

## Requisitos previos

- Node 26, Appium 4 global (`appium` en el PATH) con el driver `uiautomator2`.
- Variables de entorno: `ANDROID_HOME` (SDK), `ANDROID_AVD_HOME` y `JAVA_HOME` (JDK 21).
- Emuladores creados: `Medium_Phone_API_37.0`, `Tablet_API_34` y `Pixel_4_API_30`.
- **`.env`** (copia de `.env.example`, fuera de git) con la configuración del **proyecto real** de Firebase
  (`FIREBASE_API_KEY`, `FIREBASE_AUTH_DOMAIN`, `FIREBASE_PROJECT_ID`, `FIREBASE_APP_ID`) y la **cuenta de prueba**
  (`E2E_EMAIL`, `E2E_PASSWORD`, creada de antemano en la consola de Firebase). `wdio.conf.ts` carga el `.env` y falla con
  un mensaje claro si faltan `E2E_EMAIL`, `E2E_PASSWORD` o `FIREBASE_API_KEY`. Estas pruebas NO usan el emulador de
  Firebase (en Android solo hablaría HTTP sin cifrar).
- **API real** arrancada con `npm run api` (sin `--demo`, con el mismo `.env`): hace falta el HTTPS del 3443. Si no hay
  ninguna, `wdio.conf.ts` levanta una con base de datos temporal. Las pruebas la usan para vaciar la lista de la cuenta de
  prueba antes de cada spec.
- Certificado local de la API (una vez por PC): `npm run certs`. Crea `certs/` y la copia pública que el APK de debug
  incluye en `android/app/src/debug/res/raw/`. Sin él, `assembleDebug` falla con "Falta el certificado local de la API".
- APK de depuración compilado con la configuración **de producción** de Firebase (`npm run build` la genera desde `.env`;
  después de `npm run certs`):
  ```bash
  npm run build && npx cap sync android && (cd android && ./gradlew assembleDebug)
  ```
  Se usa `android/app/build/outputs/apk/debug/app-debug.apk`.
- **WebView 119 o superior** en el emulador (la app lo exige). Hoy solo `Medium_Phone_API_37.0` lo cumple; el de la API 34
  (WebView 113) y el de la API 30 (WebView 83) necesitan actualizar el WebView antes.
- Nunca dos emuladores a la vez (15,6 GB de RAM). `run-all.mjs` se niega a empezar si hay otro AVD encendido.

## Cómo ejecutar (siempre desde la raíz del repo)

```bash
npm run test:android                       # los 3 emuladores, en serie, con tabla de resultados
npm run test:android -- Tablet_API_34      # solo los AVD indicados
npm run test:android:one                   # un AVD (por defecto Medium_Phone_API_37.0)
```

Para elegir el AVD con `test:android:one`:

```powershell
$env:AVD = 'Tablet_API_34'; npm run test:android:one      # PowerShell
```

```bash
AVD=Tablet_API_34 npm run test:android:one                # Linux / Git Bash
```

`npm run typecheck:android` comprueba los tipos (también lo ejecuta `npm run lint`).

Qué hace `wdio.conf.ts` solo:

- Levanta Appium (`command: 'appium'`) con **solo** `--allow-insecure=uiautomator2:chromedriver_autodownload`, para que
  Appium descargue el chromedriver que corresponde a la versión de WebView de cada emulador.
- Levanta la API (`node api/server.mjs`: HTTP en 3000 y HTTPS en 3443, base de datos temporal) si no responde ya, y la
  apaga al final solo si la levantó él. Comprueba que el HTTPS responde (verificando el certificado) y, si faltan los
  certificados, falla pidiendo `npm run certs`.
- Los logs no llevan contraseñas: `logLevel: 'warn'` (con `'info'` WebdriverIO guardaba `elementSendKeys(..., "clave")`),
  las contraseñas se escriben con `setValue(..., { mask: true })` y Appium arranca con `--log-filters`
  (`appium-log-filters.json`), que sustituye el cuerpo de las peticiones `.../value` por `**SECURE**` en
  `wdio-appium.log`.
- Hace `adb reverse tcp:3443 tcp:3443` antes de cada spec: la app habla con `https://localhost:3443/api` (Android
  bloquea el HTTP sin cifrar). El puerto 3000 ya no se redirige.
- Al empezar cada sesión espera hasta 4 minutos a que el WebView de la app tenga página (incidencia P3). Tras un arranque
  en frío del emulador el sistema está ocupado y el primer WebView puede tardar más de los 60 s de `switchToWebview()`,
  lo que hacía fallar las primeras specs sin que la app tuviera errores. Imprime cuánto tardó
  (`[preparación] WebView de la app listo en X,X s`). Si se agota, guarda el final de Logcat en
  `e2e-android/logs/webview-timeout-<fecha>.txt`. WebdriverIO solo registra los errores de este hook, así que la spec
  arranca igual y falla después en `switchToWebview()`.
- Cada spec reinstala la app (`fullReset`) y no concede permisos de antemano.
- Los logs van a `e2e-android/logs/` (ignorado por git).

## Qué cubre cada spec (`specs/`)

| Spec                      | Qué comprueba                                                                                                                |
| ------------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| `smoke.e2e.ts`            | La app arranca, existe el contexto WEBVIEW y se ve el login.                                                                 |
| `auth.e2e.ts`             | Registro: crea desde la interfaz una cuenta `e2e+<marca de tiempo>@example.com`, llega a la lista y **la borra** en `after`. |
| `gps.e2e.ts`              | Ubicación simulada (Santiago), explicación de la app, permiso nativo "mientras se usa", la tarea muestra la ubicación.       |
| `permiso-denegado.e2e.ts` | Explicación de la app, permiso nativo "Denegar", la tarea se crea sin ubicación.                                             |
| `sin-conexion.e2e.ts`     | Sin red (`svc wifi/data disable`) la tarea queda en local; al volver la red, "Sincronizado".                                 |
| `camara.e2e.ts`           | Cámara del sistema (permisos, obturador y confirmación), foto adjunta en la tarea y sin JPEG original en la app (D12).       |

## Helpers (`helpers/`)

- `context.ts`: `switchToWebview()` y `switchToNative()`.
- `permisos.ts`: `permitir()`, `permitirSoloEstaVez()` y `denegar()`; tabla de `resource-id` por versión de Android.
- `auth.ts`: `loginWithTestAccount()` (cuenta de `.env`; antes vacía su lista en el servidor), `registerNewAccount()`,
  `deleteTestAccount()` y `resetTestAccountTasks()`. **Es el único archivo que conoce el login de la interfaz.**
- `firebase.ts`: API REST de Firebase Auth (`signInWithPassword`, `delete`) contra el proyecto real, con `FIREBASE_API_KEY`.
- `gps.ts`: `setLocation()` (Appium `setGeoLocation`, con `adb emu geo fix` de respaldo).
- `tareas.ts`: agregar tarea, ventana de explicación de permiso, fila de tarea.
- `adb.ts` y `api.ts`: llamadas a `adb`, ciclo de vida de la API y `vaciarTareasEnServidor()` (GET + PUT vacío con
  `If-Match` por `https://localhost:3443/api`, verificando el certificado local con `ca`).

## Qué falta

- La cámara `virtualscene` del emulador de Android 11 falla al disparar ("CameraDevice was already closed"): el Pixel 4
  usa la trasera `emulated` (bitácora P8). Si se recrea el AVD con `npm run emu:crear`, la matriz ya lo aplica.
- Con el emulador recién arrancado y saturado aparecen avisos de "System UI isn't responding": los helpers pulsan
  "Wait" (`esperarSiNoResponde`), pero conviene dejar que la carga baje antes de una batería larga.
- `sin-conexion.e2e.ts` es la prueba más frágil: depende de que el emulador informe bien el corte de red. Si falla de
  forma intermitente, pasarla a `describe.skip`.
- Página de permisos (`/permisos`) y segunda denegación ("Denegar y no volver a preguntar"): sin cubrir.
