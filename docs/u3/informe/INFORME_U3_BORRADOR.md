# Informe de la Evaluación U3: uso de emuladores para probar y depurar

**Asignatura:** Desarrollo de aplicaciones móviles
**Resultado de aprendizaje:** usar emuladores para probar y depurar aplicaciones móviles durante el desarrollo

*(Portada: se genera aparte, en local)*

**Presupuesto total:** 6 páginas como máximo, con portada. El contenido de texto ronda las 4 páginas y media, y el resto queda para tablas y figuras.

---

## 1. Introducción (≈ 0,3 páginas)

Este informe recoge el trabajo realizado para la Evaluación U3. Su objetivo es documentar cómo configuramos emuladores de Android en distintas versiones del sistema, cómo los usamos para depurar problemas de estabilidad y rendimiento y cómo automatizamos las pruebas sobre ellos.

La aplicación evaluada, **TaskList**, es una app de tareas desarrollada con Ionic 9, Angular 22 (standalone, sin zone.js) y Capacitor 8 para Android. Sus funciones principales son:

- tareas con almacenamiento local sin conexión (Capacitor Preferences);
- foto con la cámara y ubicación GPS en cada tarea, con el clima de esa ubicación (API Open-Meteo);
- sincronización con una API propia en Node (`api/server.mjs`), con CORS en lista blanca, límite de peticiones, validación en el servidor y control de concurrencia con `If-Match`;
- importación de tareas desde una API externa (DummyJSON);
- login multiusuario propio con PBKDF2.

El informe se organiza según los tres criterios de la rúbrica: configuración de emuladores (30 puntos, sección 2), depuración con emuladores (40 puntos, sección 3) y pruebas automatizadas (30 puntos, sección 4). Las secciones 5 y 6 recogen la seguridad y las conclusiones.

---

## 2. Configuración de emuladores en distintas plataformas y versiones (≈ 1,2 páginas)

### 2.1 Matriz de emuladores

Configuramos tres emuladores de Android Virtual Device (AVD) que cubren tres versiones del sistema y dos tamaños de pantalla.

| Emulador | Perfil y pantalla | Android | WebView de fábrica |
|---|---|---|---|
| Pixel_4_API_30 | Pixel 4, 1080×2280 | 11 (API 30) | 83 |
| Tablet_API_34 | Medium Tablet, 2560×1600 | 14 (API 34) | 113 |
| Medium_Phone_API_37.0 | Teléfono mediano, 1080×2400 | 17 (API 37) | 145 |

Los tres usan imágenes **Google Play x86_64**, 2 GB de RAM, GPU del PC, Play Store, cámara trasera *virtualscene*, cámara delantera *emulated* y simulación de GPS.

**Motivo de la elección.** Android 11 representa la versión antigua y permite probar el permiso de ubicación «solo esta vez». Android 14 es la versión intermedia y se usa en una tableta para comprobar una pantalla grande. Android 17 es la versión actual. Las imágenes con Google Play permiten actualizar el WebView desde la tienda, lo que es necesario porque la app exige un motor equivalente a Chrome 119 o superior.

### 2.2 Distintas plataformas

El entorno se montó en dos sistemas operativos:

- **Ubuntu**, con aceleración KVM.
- **Windows 11**, con aceleración WHPX, comprobada con `emulator -accel-check`.

No emulamos iOS, porque sin macOS no existe un simulador de iOS disponible. La parte web se prueba con Playwright en un perfil móvil de Chromium (Pixel 7).

### 2.3 Creación reproducible

Los emuladores se crean por línea de comandos con `avdmanager`, de forma que la configuración se pueda repetir. Detectamos que `avdmanager` crea los AVD con Play Store, GPU y teclado desactivados, aunque la imagen sea de Google Play. Lo corregimos en el `config.ini` de cada AVD (`PlayStore.enabled=true`, `hw.gpu.enabled=yes`, `hw.keyboard=yes`).

### 2.4 Incidencias de configuración

| # | Problema | Causa | Solución |
|---|---|---|---|
| 1 | El disco C: se quedó sin espacio (0 GB libres) | La instalación de imágenes de sistema ocupó todo el disco | Se movieron el SDK y los emuladores a otro disco (49 GB) con `robocopy /MOVE`, sin fallos. Se actualizaron `ANDROID_HOME`, `ANDROID_SDK_ROOT`, `ANDROID_AVD_HOME` y la ruta del SDK en Android Studio. Se comprobó que el emulador arranca desde la nueva ruta. |
| 2 | Gradle no compila con la versión de Java de Android Studio | Android Studio trae Java 25 y Gradle 8.14.3 admite como máximo Java 24 | Compilamos con JDK 21 (Temurin) |
| 3 | El script de pruebas de la API no funcionaba en Windows; el formateador rechazaba 81 archivos | `node --test api/` no es portable; git convertía los saltos de línea a CRLF | Se cambió a un patrón que expande Node (`"api/*.test.mjs"`). Se fijó LF con `.gitattributes`. |
| 4 | `sdkmanager` borraba su propia copia temporal al instalar | Estaba dentro de la carpeta temporal del SDK | Se descomprimió fuera de esa carpeta. |

### 2.5 Simulación de dispositivos

Simulamos la ubicación GPS (`adb emu geo fix`), la red sin conexión, la rotación y la batería. Los escenarios se automatizarán con scripts: `[PENDIENTE: scripts de escenarios, fase 3]`.

`[FIGURA 1: Device Manager de Android Studio con los tres emuladores]`

---

## 3. Depuración con emuladores: estabilidad y rendimiento (≈ 1,8 páginas)

### 3.1 Metodología

Cada problema se registra con los mismos campos: **síntoma**, **herramienta**, **causa verificada**, **solución**, **verificación** y **evidencia** (capturas o salidas de consola de antes y después).

### 3.2 Herramientas

- DevTools remoto del WebView: `chrome://inspect` y el protocolo CDP a través de `adb forward tcp:9222 localabstract:webview_devtools_remote_<pid>`.
- Modo Android de Playwright (`_android`), que da acceso al WebView con red, consola y capturas.
- Logcat.
- `adb`: `install`, `reverse`, `forward`, `screencap`, `dumpsys` y `shell cat /proc/loadavg` para medir la carga del Android emulado.
- Administrador de tareas de Windows, para medir la memoria y la CPU del PC.
- Android Profiler.
- Lighthouse.

### 3.3 Casos de depuración

**D1. El emulador no responde por falta de RAM en el PC.**
- *Síntoma:* el arranque de Medium_Phone_API_37.0 tardó 242 s (antes, 96 s), `am start -W` agotó la espera y Logcat registró ANR del launcher y del marcador. La carga subió de 36,9 a 47.
- *Herramienta:* `/proc/loadavg`, `dumpsys`, `logcat` y, en el PC, `Get-Process` y `Win32_OperatingSystem`.
- *Causa verificada:* el PC tenía 1,2 GB libres de 15,6 GB. `qemu-system-x86_64` ocupaba 4,7 GB y los demonios de Gradle y Kotlin, inactivos, 2,3 GB. Sin memoria, el sistema emulado se queda sin CPU y sin E/S.
- *Solución:* `gradlew --stop` y cierre del demonio de Kotlin. Regla: parar los demonios tras compilar, un emulador a la vez.
- *Verificación y evidencia:* la RAM libre pasó de 1,2 a 3,2 GB y la carga bajó a 0,7. Las peticiones a la API responden en 6–36 ms. `[PENDIENTE: captura del Administrador de tareas]`

**D2. Las capturas de pantalla salen en negro.**
- *Síntoma:* `screencap` y `screenrecord` devuelven una imagen de 1080×2400 completamente negra, aunque la app se dibuja.
- *Herramienta:* `dumpsys window`, que muestra la ventana en `HAS_DRAWN`, y `Page.captureScreenshot` por CDP, que sí muestra la pantalla de inicio de sesión.
- *Causa:* `[POR CONFIRMAR]`. Suponemos que el emulador dibuja con la GPU del PC y las capturas no leen esa imagen. Falta repetir la prueba con `-gpu swiftshader_indirect`.
- *Solución provisional:* capturas desde el WebView con `page.screenshot` de Playwright.
- *Verificación y evidencia:* `docs/u3/capturas/fase1-api37-arranque.png` y `docs/u3/capturas/fase1-api37-emu.png` salen negras, frente a `docs/u3/capturas/fase1-api37-webview-login.png`.

**D3. La API del PC no es accesible desde el emulador.**
- *Síntoma:* la pantalla de inicio muestra "Sin conexión con el servidor" y las peticiones a `http://localhost:3000/api/tasks` fallan con `ERR_CONNECTION_REFUSED`.
- *Herramienta:* Playwright en modo Android, con la red y la consola del WebView.
- *Causa verificada:* el APK usa `apiUrl = http://localhost:3000/api`. Dentro del emulador, `localhost` es el propio dispositivo y no el PC.
- *Solución:* `adb reverse tcp:3000 tcp:3000`. Las pruebas Appium lo ejecutan automáticamente en el hook `before` de `e2e-android/wdio.conf.ts`.
- *Verificación y evidencia:* con el túnel, `GET` y `PUT` responden 200 y el estado pasa a "Sincronizado". Capturas: `docs/u3/capturas/fase1-api37-h1-antes.png` y `docs/u3/capturas/fase1-api37-h1-despues.png`.

**D4. Contenido mixto y CORS: comprobados, sin fallo.**
- *Hipótesis descartada:* la app se carga desde `https://localhost` y llama a `http://localhost:3000` sin ningún aviso de contenido mixto, porque Chromium trata `localhost` como origen potencialmente confiable.
- *CORS correcto:* las respuestas llevan `Access-Control-Allow-Origin: https://localhost` y el `OPTIONS` previo responde 204.
- *Herramienta y evidencia:* eventos `Network.*` de CDP. No requiere cambios.

**D5. `UNIMPLEMENTED` en la consola: falso positivo.**
- *Síntoma:* la consola del WebView muestra `not implemented, code: UNIMPLEMENTED` al abrir la app.
- *Causa verificada:* Ionic consulta `Keyboard.getResizeMode()`, que `@capacitor/keyboard` solo implementa en iOS. Ionic captura ese error; el mensaje solo es el registro de depuración del puente de Capacitor (Logcat, etiqueta `Capacitor`).
- *Solución:* ninguna. Queda documentado para no volver a investigarlo.

**D6. `PUT` de sincronización cancelado tras recibir 200 (caso abierto).**
- *Síntoma:* en 2 de 4 `PUT`, CDP registra la respuesta 200 y, 2–3 ms después (a los 18–31 ms de enviarse), `ERR_ABORTED`. Ningún `GET` falla y el servidor guarda los cambios.
- *Causa:* `[SIN DETERMINAR]`. No coincide con el timeout del interceptor (8 s), y la app recibe la respuesta, porque el flujo continúa. Falta comparar con Chrome de escritorio y con el backend XHR (sin `withFetch()`).
- *Impacto:* bajo, sin pérdida de datos comprobada.

**D7. WebView de fábrica desactualizado.**
- *Síntoma:* `[PENDIENTE: síntoma observado en la app]`
- *Herramienta:* `adb shell dumpsys webviewupdate`.
- *Causa verificada:* el WebView de fábrica es 83 en Android 11 y 113 en Android 14, y la app exige 119 o superior.
- *Solución:* `[PENDIENTE: solución aplicada]`
- *Verificación y evidencia:* `[PENDIENTE: verificación en Pixel_4_API_30 y Tablet_API_34, con la versión resultante del WebView]`

### 3.4 Rendimiento

Medimos los siguientes tiempos de arranque en frío:

| Emulador | Arranque en frío |
|---|---|
| Medium_Phone_API_37.0 (Android 17) | 96 s |
| Pixel_4_API_30 (Android 11) | 181 s |
| Tablet_API_34 (Android 14, tableta) | 207 s |

Con la RAM del PC agotada, el arranque del Medium_Phone_API_37.0 subió a 242 s (ver D1).

Medimos también el tiempo de compilación del APK de depuración (338 tareas de Gradle, APK de 8,7 MB):

| Equipo | Tiempo |
|---|---|
| PC anterior (4 núcleos) | 9 min 6 s |
| PC actual (6 núcleos y 12 hilos, 15,6 GB de RAM) | 1 min 42 s |

Con 15,6 GB de RAM usamos un único emulador a la vez.

`[PENDIENTE: resultados de Android Profiler (CPU y memoria), resultados de Lighthouse y optimizaciones aplicadas con su medición antes y después]`

`[FIGURA 2: chrome://inspect con la consola del WebView]`

`[FIGURA 3: Android Profiler durante el arranque o una sesión de uso]`

---

## 4. Pruebas automatizadas en emuladores (≈ 1,2 páginas)

### 4.1 Pirámide de pruebas

| Nivel | Herramienta | Número de pruebas |
|---|---|---|
| Unitarias | Vitest | 163 |
| API (contra el servidor real) | `node:test` | 15 |
| End-to-end web | Playwright (perfil móvil) | 28 |
| En emulador | Appium + WebdriverIO + UiAutomator2 | `[PENDIENTE: número de pruebas]` |

Todas las pruebas de la tabla pasan en Windows 11.

**Por qué Vitest y no Jest.** La pauta pide herramientas «como Jest», así que Jest es un ejemplo y no una exigencia. Vitest tiene la misma API (`describe`, `it`, `expect` y *mocks*), es el corredor de pruebas oficial de Angular 22 y el proyecto ya tenía 163 pruebas escritas.

### 4.2 Pruebas en emulador

Las pruebas en emulador usan Appium con WebdriverIO y el driver UiAutomator2. La app es híbrida: los permisos son diálogos nativos de Android y la interfaz es web. Por eso la prueba cambia de contexto entre `NATIVE_APP` y `WEBVIEW`, algo que Playwright no puede hacer.

Los flujos previstos son:

1. inicio de la app;
2. registro e inicio de sesión;
3. creación de una tarea con GPS simulado;
4. permiso de ubicación denegado;
5. modo sin conexión;
6. foto con la cámara.

Cada flujo se ejecutará en los tres emuladores, uno tras otro, con un solo comando.

`[PENDIENTE: resultados por emulador (aprobado o fallido) y tiempos de ejecución]`

`[FIGURA 4: salida de la ejecución de las pruebas en los tres emuladores]`

---

## 5. Seguridad (≈ 0,4 páginas)

La API y la app ya incluyen estas medidas:

- contraseñas derivadas con PBKDF2;
- CORS con lista blanca (nunca `*`);
- validación de la entrada en el servidor;
- límite de peticiones;
- control de concurrencia con `If-Match`.

Las medidas previstas por la pauta son:

- `[PENDIENTE: Firebase Authentication]`
- `[PENDIENTE: cifrado AES-GCM de los datos locales]`
- `[PENDIENTE: npm audit, con los resultados]`
- `[PENDIENTE: MobSF sobre el APK, con los hallazgos]`
- `[PENDIENTE: OWASP ZAP sobre la API, con los hallazgos]`

---

## 6. Conclusiones (≈ 0,2 páginas)

`[PENDIENTE: conclusiones. Deberían recoger, en 2 o 3 frases, qué se logró en la configuración, cuál fue el problema de depuración más relevante y qué resultado dieron las pruebas automatizadas en los tres emuladores.]`

---

## Notas para la versión final

*(Estas notas no van en el informe entregado.)*

- **Nombre del archivo:** `EVU3_[APELLIDO]_[NOMBRE]`. El nombre real se escribe solo en la versión local, porque el repo es público.
- **Portada:** título del informe, asignatura, logo, nombre de la profesora y nombres de los alumnos. Se genera aparte, en local, y no se sube a git.
- **Extensión:** máximo 6 páginas en total, con portada.
- **Formato:** Arial 12, interlineado 1,15, texto justificado y páginas numeradas.
- **Código:** se entrega todo el código en un archivo `.rar`.
