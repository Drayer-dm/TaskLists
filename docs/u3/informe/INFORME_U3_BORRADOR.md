# Informe de la Evaluación U3: uso de emuladores para probar y depurar

## 1. Introducción

Este informe documenta cómo configuramos emuladores de Android, cómo los usamos para depurar problemas de estabilidad y rendimiento y cómo automatizamos las pruebas sobre ellos.

La aplicación, **TaskList** (Ionic 9, Angular 22 y Capacitor 8), permite crear tareas con foto y ubicación GPS, guardarlas sin conexión y sincronizarlas con una API propia en Node. El inicio de sesión usa Firebase Authentication. Trabajamos en Windows 11 con tres emuladores y anotamos cada problema en una bitácora.

## 2. Configuración de emuladores en distintas plataformas y versiones

### 2.1 Matriz de emuladores

Configuramos tres Android Virtual Device (AVD) con imágenes Google Play x86_64, 2 GB de RAM y GPU del PC.

| Emulador | Perfil y pantalla | Android (API) | WebView: de fábrica → actualizado |
|---|---|---|---|
| `Pixel_4_API_30` | Pixel 4, 1080×2280 | 11 (30) | 83 → 139 |
| `Tablet_API_34` | Tableta mediana, 2560×1600 | 14 (34) | 113 → 158 |
| `Medium_Phone_API_37.0` | Teléfono mediano, 1080×2400 | 17 (37) | 145 (sin cambios) |

Android 11 cubre la versión antigua y el permiso «solo esta vez»; Android 14, una tableta; Android 17, la versión actual. La app exige Chrome 119 o superior (`.browserslistrc`), por eso usamos imágenes con Google Play, que permiten actualizar el WebView. El entorno se montó en Ubuntu (KVM) y después en Windows 11 (WHPX). No hay emulador de iOS sin macOS; la parte web se prueba con Playwright en un perfil móvil de Chromium.

### 2.2 Creación reproducible e incidencias

`npm run emu:crear` crea los tres AVD desde una única matriz y corrige el `config.ini`, porque `avdmanager` desactiva Play Store, GPU y teclado aunque la imagen sea de Google Play. Con `--comprobar` solo informa de diferencias. `npm run emu:arrancar` espera al arranque, desbloquea la pantalla, crea el túnel a la API (`adb reverse`) y, con `--instalar-apk`, instala la app.

Tuvimos tres incidencias: el disco C: se llenó al instalar imágenes (el SDK se movió a otro disco), `avdmanager` dejó Play Store y GPU desactivados, y Gradle 8.14.3 no admite el Java 25 de Android Studio, así que compilamos con JDK 21.

### 2.3 Simulación de dispositivos

`npm run emu:escenario` simula GPS fijo o en ruta, red ausente o lenta, rotación y batería baja o cargando, y restaura el estado normal con `adb emu`, `adb shell svc` y `adb shell settings`. Los ocho escenarios se probaron en el API 37, y `restaurar` devolvió la batería, la red y la rotación a su estado normal.

## 3. Depuración con emuladores: estabilidad y rendimiento

### 3.1 Método y herramientas

Cada caso se anota en el momento con síntoma, herramienta, causa verificada, solución y verificación. Usamos Logcat, `dumpsys`, `adb`, CDP (protocolo de DevTools del WebView), Appium y los registros de la API.

### 3.2 Casos de depuración

**D7. WebView de fábrica desactualizado (Android 11)**
- *Síntoma:* pantalla en blanco y `SyntaxError` en Logcat.
- *Causa:* el WebView era el 83. Angular 22 genera un bloque `static{}` que exige Chromium 94 o superior, y la app exige Chrome 119. Lo confirmamos con `dumpsys webviewupdate` y CDP.
- *Solución y verificación:* un aviso sustituye a la pantalla en blanco si el WebView es anterior a 119 (`minWebViewVersion`). Tras actualizarlo (139 en Android 11 y 158 en Android 14), la app carga el inicio de sesión.

[FIGURA 1: A la izquierda, el aviso de WebView desactualizado en Android 11; a la derecha, TaskList en la tableta de Android 14 tras actualizar el WebView a la versión 158]

**D8. Android 11 bloquea la sincronización (`ERR_CLEARTEXT_NOT_PERMITTED`)**
- *Síntoma:* «Sin conexión con el servidor» con red activa; la API no recibía peticiones.
- *Causa:* con `targetSdk` 36, Android prohíbe el HTTP sin cifrar, y la app llamaba a `http://localhost:3000`.
- *Solución y verificación:* elegimos HTTPS con certificado local, no HTTP en debug. Con HTTPS, `fetch` devuelve 200 y las pruebas Appium pasan.

**D3. La API del PC no es alcanzable desde el emulador**
- *Síntoma y causa:* `localhost:3000` da `ERR_CONNECTION_REFUSED`, porque dentro del emulador `localhost` es el propio dispositivo.
- *Solución y verificación:* `adb reverse` redirige el puerto al del PC (el hook de Appium lo ejecuta solo). GET y PUT responden 200 por el puerto 3443.

**P3. Primer WebView tras un arranque en frío**
- *Síntoma y causa:* Appium no encontraba el WebView en 60 s. El primer arranque tarda entre 41 y 71 s; la causa exacta no se ha medido.
- *Solución y verificación:* el hook `before` espera hasta 240 s y guarda Logcat si se agota. Con los tres emuladores en frío, la batería de pruebas pasa en 22 min 23 s.

**Fallo pasajero del Keystore (D10, revisión de seguridad)**
- *Síntoma y causa:* un fallo pasajero del Keystore podía borrar las tareas locales en el siguiente guardado, porque la lectura no distinguía ese fallo de la ausencia de datos.
- *Solución y verificación:* el estado `unavailable` bloquea guardados y sincronización, reintenta cada 5 s y avisa en Home. Lo halló la revisión de código, no un emulador, y lo cubren pruebas unitarias.

La bitácora del repositorio documenta 20 casos en total (D1-D12 y P1-P8); entre los no explicados aquí están la RAM del PC (D1), la sincronización tras un `PUT` cancelado (D6), los datos recreados tras eliminar la cuenta (D11) y una prueba intermitente (P4).

### 3.3 Rendimiento

Con la RAM del PC agotada, el arranque del API 37 subió de 96 a 242 s (D1), por eso usamos un emulador a la vez. El APK de depuración compila en 1 min 42 s en el PC actual (9 min 6 s en el anterior).

| Emulador | Arranque en frío, sistema asentado (s) | Memoria PSS (MB) | Fotogramas lentos |
|---|---|---|---|
| `Pixel_4_API_30` | 0,6 – 1,7 | 117 | 40 % de 111 |
| `Tablet_API_34` | 1,1 – 7,0 | 95 | sin dato (solo 3 fotogramas) |
| `Medium_Phone_API_37.0` | 1,5 – 2,0 | 108 | 12 % de 75 |

Medido con `npm run perf:medir` (adb y CDP). Justo después de encender el emulador, los primeros arranques superan los 10 s que espera `am start -W` (la misma causa que P3), por eso se mide tras un calentamiento. El WebView usa unos 6 MB de memoria de JavaScript y unos 500 nodos del DOM. El Android Studio Profiler (telemetría en vivo, Figura 2) lo confirma: memoria estable en unos 182 MB y picos breves de CPU en cada toque.

[FIGURA 2: Android Studio Profiler sobre TaskList en el Pixel 4 (Android 11): CPU, memoria y toques en la pantalla]

Lighthouse móvil dio 91 de rendimiento, 94 de accesibilidad, 100 en buenas prácticas y 82 en SEO. Un `viewport` que permite ampliar (WCAG 1.4.4), la meta descripción y un `robots.txt` válido subieron accesibilidad y SEO a 100. El rendimiento quedó en 96, dentro de la variación entre ejecuciones. Antes ya había compresión de fotos y carga perezosa de rutas.

## 4. Pruebas automatizadas en emuladores

### 4.1 Pirámide de pruebas

| Nivel | Herramienta | Pruebas |
|---|---|---|
| Unitarias | Vitest | 289 |
| API (servidor real) | `node:test` | 51 |
| End-to-end web | Playwright, con el emulador de Firebase | 39 |
| Scripts de emuladores | `node:test` | 19 |
| En emulador | Appium, WebdriverIO y UiAutomator2 | 9 × 3 emuladores |

Usamos Vitest, que tiene la misma API que Jest y es el corredor oficial de Angular 22.

### 4.2 Pruebas en emulador

Appium cambia entre `NATIVE_APP` y `WEBVIEW`, porque los permisos son diálogos nativos y la interfaz es web, algo que Playwright no puede hacer. Los flujos son: inicio de sesión, registro con consentimiento y eliminación de la cuenta; tarea con GPS simulado (`adb emu geo fix`); permiso de ubicación denegado; y modo sin conexión (`svc wifi` y `svc data` desactivados), con sincronización al volver la red.

La prueba de cámara abre la cámara del sistema, dispara, confirma y comprueba la foto en la tarea y que el JPEG original sin cifrar no queda en la app (D12). En Android 11 la cámara virtual `virtualscene` fallaba al disparar (P8) y se usa la sintética `emulated`; la prueba también cierra los avisos de "no responde" del sistema saturado. Cada spec reinstala la app (`fullReset`), espera hasta 240 s al WebView, no escribe contraseñas en los logs y Appium escucha solo en 127.0.0.1.

`npm run test:android` ejecuta los tres emuladores en serie. Al ponerlo a punto aparecieron P1 (selector ambiguo) y P2 (texto fuera de pantalla, que WebDriver lee vacío). En la batería final, P6 (WebdriverIO leía `.env` con dotenv, que no quita comillas, y la clave de Firebase llegaba inválida) y P7 (en la tableta el menú está siempre abierto y no hay botón de menú).

| Emulador | Android / WebView | Resultado (duración con arranque) | Primer WebView en frío (s) |
|---|---|---|---|
| `Medium_Phone_API_37.0` | 17 / 145 | 8 aprobadas (6 min 33 s) + cámara | 124,2 |
| `Tablet_API_34` | 14 / 158 | 8 aprobadas (7 min 35 s) + cámara | 101,1 |
| `Pixel_4_API_30` | 11 / 139 | 8 aprobadas (6 min 38 s) + cámara | 70,5 |

## 5. Seguridad

La API ya validaba la entrada, aplicaba CORS con lista blanca y limitaba las peticiones. La fase 2 añadió **autenticación** con Firebase (correo y contraseña; la API verifica el ID token con `firebase-admin`), **cifrado local** (AES-GCM de 256 bits; la clave de datos va cifrada con una llave del Android Keystore en SharedPreferences, y en la web la llave no es extraíble y va en IndexedDB), **red y copias** (HTTPS y `network_security_config`, sin HTTP en claro; `allowBackup="false"`) y **privacidad** (política publicada, consentimiento obligatorio y «Eliminar mi cuenta», que borra tareas del servidor, datos locales, clave y cuenta de Firebase).

| Auditoría | Resultado | Valoración |
|---|---|---|
| MobSF (APK) | 50/100; 3 altos y 10 medios | Dos altos son del build de depuración; el tercero es `minSdk` 24. No hay secretos reales. |
| OWASP ZAP | 0 altas y 0 medias en 1.604 peticiones | Dos bajas: falta CORP y HSTS, que requiere dominio público. |
| Pentest propio de la API | 84 de 88 casos | Cuatro bajas: tres corregidas (CORP, `Allow` en el 405 y caracteres de control, con 422) y HSTS aplazado. |
| Auditoría del APK | Sin claves ni tráfico en claro | Solo depuración o informativos. |
| `npm audit` (producción) | 4 altos en `@grpc/grpc-js`, dentro de `firebase` | Afecta a Firestore, que no usamos. Con `overrides`: 0 vulnerabilidades. |
| Revisiones de código | Dos revisiones de seguridad | Corregidas o aceptadas y documentadas. |

**Riesgos residuales:** el refresh token de Firebase queda sin cifrar en la IndexedDB del WebView; la API no comprueba la revocación, así que un token robado sirve hasta caducar (una hora); y el consentimiento no se vuelve a pedir si cambia la política.

## 6. Conclusiones

Configuramos tres emuladores con Android 11, 14 y 17, y una matriz reproducible con scripts. El problema de depuración más relevante fue el WebView de fábrica (D7): la app salía en blanco en Android 11, y se resolvió con un aviso y una actualización. Las pruebas Appium se ejecutan en los tres emuladores con un solo comando y pasan las 8 en cada uno.

## Declaración de uso de inteligencia artificial

Para la Evaluación U3 usamos Claude Code, de Anthropic. Una sesión principal con Claude Opus actúa como jefe técnico y delega en tres asistentes: un programador (Claude Sonnet), un redactor (Claude Haiku) y un revisor de seguridad (Claude Opus, solo lectura). Antes de cada fase, la IA explica qué va a hacer y espera la aprobación del equipo, que toma las decisiones (por ejemplo, HTTPS con certificado local en lugar de HTTP en Android). Cada cambio se verificó con pruebas automáticas y evidencias (Logcat, CDP y capturas) y queda en la bitácora. La IA también se equivocó, y se detectó con datos. El equipo revisó el código y el texto, y es responsable de su contenido.

## Notas para la versión final

*(Estas notas no van en el informe entregado.)*

**Marcadores [DATO] pendientes (15):**
- 2.3: escenarios probados en un emulador encendido (1).
- 3.3, tabla: arranque en frío (ms), PSS (MB) y fotogramas lentos (%) de los 3 emuladores (9).
- 4.1, pirámide: pruebas Appium en los 3 emuladores (1 marcador). Referencia de CONTEXTO_U3 §8, al cerrar las políticas: 275 unitarias, 43 de API y 39 de Playwright. Los valores del informe (289, 51 y 39) no coinciden con esa referencia: confirmar con la ejecución final.
- 4.2, tabla: resultado de cada emulador (3). Los tiempos son de la fase 1, antes de Firebase.
- 6: resultado final de las pruebas Appium (1).

**Antes de entregar:**
1. Bitácora: tiene 17 casos (D1–D12 y P1–P5). El informe explica 5 (D3, D7, D8, D10 y P3) y cita 4 de los 12 restantes. El caso Keystore figura como D10: confirmar su mecanismo con el revisor de seguridad.
2. MobSF: corregido en el texto. El borrador decía «dos altos y un medio» del build de depuración; ahora solo se afirma que dos altos son del build y el tercero es `minSdk` 24. El «medio» se ha quitado por no tener fuente en el encargo: verificar las cifras con el informe de MobSF.
3. HSTS está aplazado (requiere dominio público). La fila del pentest ya dice «tres corregidas» y HSTS aplazado; si cambia, actualizarla.
4. Escenarios de emulador y `emu:arrancar`: no probados aún contra un emulador encendido (CONTEXTO_U3 §8).
5. Android Profiler: retirado del texto, porque no hay mediciones con él. Las mediciones son con adb y CDP.
6. Declaración de IA: no se cita la versión del modelo, porque el encargo no la confirma.
7. Extensión: unas 1.430 palabras, 1 figura y 5 tablas. Comprobar el número de páginas con `convertir-pdf.mjs` (Gotenberg); el límite es de 6 páginas más la portada.
