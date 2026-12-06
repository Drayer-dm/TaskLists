# Entorno de emuladores reproducible

Scripts en Node (ESM, sin dependencias, Windows y Linux) para crear los 3 AVD de la U3, arrancarlos
y simular escenarios reales del dispositivo (GPS, red, rotación, batería). Antes se hacía a mano y con
comandos sueltos; ahora todo sale de una sola fuente de verdad y se puede repetir en otro PC.

Requisito: `ANDROID_HOME` (o `ANDROID_SDK_ROOT`) apuntando al SDK de Android. Si falta, los scripts lo dicen.

| Archivo          | Para qué                                                                                                                        |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| `lib.mjs`        | Lo común: rutas del SDK, matriz de AVD, validaciones, constructores de argumentos y escenarios (funciones puras) y `ejecutar()` |
| `crear-avds.mjs` | Crea o revisa los AVD y deja su `config.ini` como manda la matriz                                                               |
| `arrancar.mjs`   | Arranca un AVD, espera al fin del arranque, lo desbloquea y prepara el túnel a la API                                           |
| `escenario.mjs`  | Aplica un escenario simulado al emulador encendido                                                                              |
| `lib.test.mjs`   | Pruebas `node:test` de las funciones puras (`npm run test:scripts`)                                                             |

## Matriz de AVD

Está en `lib.mjs` (`MATRIZ`). Es la única fuente de verdad: cambiar algo allí cambia crear, revisar y arrancar.

| AVD                     | device          | imagen del sistema                                           | pantalla  | densidad |
| ----------------------- | --------------- | ------------------------------------------------------------ | --------- | -------- |
| `Medium_Phone_API_37.0` | `medium_phone`  | `system-images;android-37.0;google_apis_playstore;x86_64`    | 1080x2400 | 420      |
| `Tablet_API_34`         | `medium_tablet` | `system-images;android-34-ext8;google_apis_playstore;x86_64` | 2560x1600 | 320      |
| `Pixel_4_API_30`        | `pixel_4`       | `system-images;android-30;google_apis_playstore;x86_64`      | 1080x2280 | 440      |

Los tres llevan `hw.ramSize=2048`, `PlayStore.enabled=true`, `hw.gpu.enabled=yes`, `hw.gpu.mode=auto`,
`hw.keyboard=yes`, `hw.camera.back=virtualscene` y `hw.camera.front=emulated`. `avdmanager create avd`
deja Play Store, GPU y teclado desactivados aunque la imagen sea de Google Play, por eso `crear-avds.mjs`
corrige el `config.ini` después de crear.

## Crear y revisar: `npm run emu:crear`

```bash
npm run emu:crear                              # los 3 AVD
npm run emu:crear -- Tablet_API_34             # solo uno
npm run emu:crear -- --comprobar               # solo informa de diferencias; no toca nada (sale con 1 si hay)
npm run emu:crear -- Pixel_4_API_30 --forzar   # recrea el AVD (borra sus datos)
```

- Mira con `sdkmanager --list_installed` si está la imagen. Si falta, **imprime el comando exacto**
  (`sdkmanager "system-images;..."`) y no la instala por su cuenta.
- Si el AVD no existe: `avdmanager create avd -n <AVD> -k <imagen> -d <device>` y aplica el `config.ini`.
- Si ya existe: no lo pisa. Revisa el `config.ini`, corrige lo que difiera e informa de cada cambio.
- Localiza la carpeta del AVD por el `path=` de su `.ini` (p. ej. `Medium_Phone_API_37.0` vive en `Medium_Phone.avd`).

## Arrancar: `npm run emu:arrancar -- <AVD>`

```bash
npm run emu:arrancar -- Pixel_4_API_30
npm run emu:arrancar -- Tablet_API_34 --sin-ventana --instalar-apk
npm run emu:arrancar -- Medium_Phone_API_37.0 --timeout=300
```

1. Se niega si ya hay otro emulador en `adb devices` (RAM justa: solo uno a la vez).
2. Lanza `emulator -avd <AVD> -no-boot-anim` desacoplado (`--sin-ventana` añade `-no-window -no-audio`).
3. Espera a `sys.boot_completed=1` (límite 240 s, ajustable con `--timeout`).
4. Desbloquea: `input keyevent KEYCODE_WAKEUP` + `wm dismiss-keyguard`.
5. `adb reverse tcp:3443 tcp:3443`: el emulador llega a la API del PC por `https://localhost:3443`.
6. Con `--instalar-apk`: `adb install -r android/app/build/outputs/apk/debug/app-debug.apk`.
7. Imprime el tiempo de arranque. Para apagarlo: `adb emu kill`.

## Escenarios: `npm run emu:escenario -- <escenario>`

Actúan sobre el emulador encendido. Cada uno imprime los comandos que ejecuta y cómo deshacerlo.

```bash
npm run emu:escenario -- gps                         # Santiago por defecto
npm run emu:escenario -- gps -33.4489 -70.6693       # lat lon (se admiten negativos)
npm run emu:escenario -- gps-ruta --pausa=1000
npm run emu:escenario -- bateria-baja 12
npm run emu:escenario -- restaurar
```

| Escenario               | Qué simula                                                        | Comandos `adb`                                                                                                            |
| ----------------------- | ----------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| `gps [lat lon]`         | Posición fija (por defecto Santiago: -33.4378, -70.6505)          | `adb emu geo fix <lon> <lat>` (la consola pide primero la longitud)                                                       |
| `gps-ruta [--pausa=ms]` | Movimiento: 5 puntos por Santiago con pausa (2000 ms por defecto) | `adb emu geo fix <lon> <lat>` repetido                                                                                    |
| `sin-red`               | Sin Wi-Fi ni datos                                                | `adb shell svc wifi disable` + `adb shell svc data disable`                                                               |
| `con-red`               | Vuelve la conectividad                                            | `adb shell svc wifi enable` + `adb shell svc data enable`                                                                 |
| `red-lenta`             | Conexión lenta y con latencia                                     | `adb emu network speed gsm` + `adb emu network delay gprs`                                                                |
| `red-normal`            | Restaura velocidad y latencia                                     | `adb emu network speed full` + `adb emu network delay none`                                                               |
| `rotar`                 | Alterna horizontal y vertical (lee la rotación actual)            | `adb shell settings get system user_rotation`, luego `settings put system accelerometer_rotation 0` y `user_rotation 0/1` |
| `vertical`              | Fija vertical                                                     | `adb shell settings put system accelerometer_rotation 0` + `user_rotation 0`                                              |
| `horizontal`            | Fija horizontal                                                   | `adb shell settings put system accelerometer_rotation 0` + `user_rotation 1`                                              |
| `bateria-baja [nivel]`  | Batería baja (por defecto 5 %), sin cargador                      | `adb emu power ac off` + `adb emu power status discharging` + `adb emu power capacity <n>`                                |
| `bateria-cargando`      | Cargador conectado                                                | `adb emu power ac on` + `adb emu power status charging`                                                                   |
| `bateria-normal`        | 100 % y cargando                                                  | `adb emu power capacity 100` + `ac on` + `status charging`                                                                |
| `restaurar`             | Todo al estado normal: red, velocidad, autorrotación y batería    | Los de `con-red`, `red-normal`, `bateria-normal` y `settings put system accelerometer_rotation 1` / `user_rotation 0`     |

## Seguridad

- Los programas se lanzan **sin shell** (`execFileSync` / `spawn` con la lista de argumentos): nada se concatena en una línea de comandos.
  En Windows, `avdmanager` y `sdkmanager` son `.bat`; entonces se pasan por `cmd.exe` solo después de validar cada argumento contra una lista de caracteres permitidos.
- El nombre del AVD se valida con regex y contra la lista de la matriz. Coordenadas, nivel de batería, pausas y tiempos se validan por formato y rango antes de usarse.
- Las opciones desconocidas se rechazan.

## Pruebas

```bash
npm run test:scripts
```

Cubren las funciones puras: argumentos de cada escenario (incluido el orden lon/lat), validaciones que
rechazan valores raros (`; rm -rf`, niveles fuera de 0-100, coordenadas fuera de rango), aplicación del
`config.ini` sobre un texto de ejemplo y lectura de la salida de `sdkmanager` y `adb devices`.
No arrancan ningún emulador.
