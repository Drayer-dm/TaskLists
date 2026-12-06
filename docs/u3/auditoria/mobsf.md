# MobSF (análisis estático del APK)

Generado por `npm run audit:mobsf` (`scripts/auditoria/mobsf.mjs`) el 2026-12-05. Imagen `opensecurity/mobile-security-framework-mobsf:latest`, versión de MobSF v4.6.9. Informe completo (JSON y PDF) en `auditoria-salida/mobsf/` (fuera de git).

> Es un APK de **depuración** (`debuggable=true`, firmado con la clave debug). Cada hallazgo indica si es propio de ese build o real.

## Puntuación

| Dato | Valor |
|---|---|
| Puntuación de seguridad (MobSF, 0-100; más alto es mejor) | **50** |
| Aplicación | `io.ionic.starter`, versión 1.0 (SDK mínimo 24, objetivo 36) |
| SHA-256 | `15cf9549416e9df22758776f7eaaf04ada0846d1032f3da0ae4538723a633a27` |
| Rastreadores | 0 de 432 |

## Hallazgos por severidad

| Severidad | Cantidad |
|---|---|
| Alta | 3 |
| Media (warning) | 10 |
| Informativa | 2 |
| Segura | 3 |
| A revisar (hotspot) | 2 |

## Hallazgos altos y medios

| Severidad | Hallazgo | Sección | Origen | Corrección propuesta |
|---|---|---|---|---|
| Alta | Application signed with debug certificate | certificate | Propio del build de depuración | Firmar el release con una clave propia (keystore fuera del repositorio, contraseñas por variables de entorno o Play App Signing). |
| Alta | App can be installed on a vulnerable unpatched Android version 7.0, [minSdk=24] | manifest | Real (decisión de diseño) | minSdk 24 es el mínimo que exige Capacitor 8 y mantiene compatibilidad con teléfonos antiguos. Subir a 26 o más si el público lo permite; el riesgo se reduce con TLS 1.2, tráfico en claro bloqueado, datos cifrados (AES-GCM) y WebView actualizado (aviso si es anterior a Chrome 119). |
| Alta | Debug Enabled For App [android:debuggable=true] | manifest | Propio del build de depuración | En release `debuggable` es false (`assembleRelease`). No publicar nunca el APK debug. |
| Media | Base config is configured to trust system certificates | network | Real (aceptable) | Es el valor recomendado por Android; MobSF avisa porque no hay fijación de certificado (pinning). Con un dominio de producción propio se puede añadir `<pin-set>` en la configuración de red. |
| Media | Domain config is configured to trust system certificates | network | Propio del build de depuración | Es el `domain-config` de `localhost` de la variante debug (`src/debug/res/xml`); el release solo tiene la configuración base. |
| Media | Broadcast Receiver (androidx.profileinstaller.ProfileInstallReceiver) is Protected by a permission, but the protection level of the permission should be checked. Permission: android.permission.DUMP [android:exported=true] | manifest | Real (librería AndroidX) | Está protegido con `android.permission.DUMP`, que solo tienen el shell y el sistema. Si se quiere quitar: `<receiver android:name="androidx.profileinstaller.ProfileInstallReceiver" tools:node="remove" />` (se pierde el perfil de arranque precompilado). |
| Media | App can read/write to External Storage. Any App can read data written to External Storage. | code | Real (código de plugins de Capacitor) | Lo usan CameraUtils y FileUtils de los plugins. Los datos de la app están cifrados en almacenamiento privado y la app no escribe nada propio en el externo. Sin acción propia. |
| Media | App creates temp file. Sensitive information should never be written into a temp file. | code | Real (plugin de cámara y JUnit) | Los temporales los crea el plugin de cámara (fotos) en la caché privada de la app. Sin acción propia. |
| Media | Files may contain hardcoded sensitive information like usernames, passwords, keys etc. | code | Falso positivo (librerías) | MobSF busca palabras como "key" o "token" en el código de Capacitor y plugins; no hay credenciales. Ver la sección de secretos. |
| Media | The App uses an insecure Random Number Generator. | code | Real (librería de pruebas dentro del APK) | Está en `org/junit`, que no se usa en tiempo de ejecución. Revisar qué dependencia arrastra JUnit al APK y excluirla (`exclude group: "junit"`). La app no genera nada sensible con `Random` (la llave AES usa Web Crypto y el Keystore). |
| Media | Cordova config.xml allows network access to all origins (<access origin="*" />). Restrict allowed domains to trusted backend endpoints. | code | Real (valor por defecto de Capacitor) | `config.xml` lo genera `npx cap sync` por compatibilidad con Cordova; no hay plugins de Cordova y Capacitor no lo usa para decidir la navegación. La navegación del WebView se limita con `server.allowNavigation` en `capacitor.config.ts` (hoy no se declara ningún dominio externo). |
| Media | Raw HTML injection sink detected (dangerouslySetInnerHTML, innerHTML, outerHTML, document.write, or insertAdjacentHTML). In hybrid mobile apps and WebViews, DOM XSS can escalate to native bridge access. | code | Falso positivo (código de Angular, Ionic y Firebase) | Los tres chunks marcados son el framework. El código propio no usa `innerHTML` ni `bypassSecurityTrust*` (comprobado con grep en `src/`) y los textos se muestran con `{{ }}`. |
| Media | This app may contain hardcoded secrets | secrets | Falso positivo (revisado) | De los 119 candidatos, 117 son cadenas hexadecimales largas (hashes); uno es la `apiKey` web de Firebase (pública por diseño) y otro el hash CSP de la página de aviso de WebView. Ningún secreto real. |

## Análisis de red

- Base config is configured to disallow clear text traffic to all domains. (secure)
- Base config is configured to trust system certificates. (warning)
- Domain config is securely configured to disallow clear text traffic to these domains in scope. (secure)
- Domain config is configured to trust system certificates. (warning)
- Domain config is configured to trust bundled certs @raw/api_local_cert. (info)

## Permisos (7)

| Permiso | Estado | Descripción |
|---|---|---|
| `android.permission.INTERNET` | normal | Allows an application to create network sockets. |
| `android.permission.ACCESS_COARSE_LOCATION` | dangerous | Access coarse location sources, such as the mobile network database, to determine an approximate phone location, where available. Malicious applications can use this to determine approximately where you are. |
| `android.permission.ACCESS_FINE_LOCATION` | dangerous | Access fine location sources, such as the Global Positioning System on the phone, where available. Malicious applications can use this to determine where you are and may consume additional battery power. |
| `android.permission.CAMERA` | dangerous | Allows application to take pictures and videos with the camera. This allows the application to collect images that the camera is seeing at any time. |
| `android.permission.ACCESS_NETWORK_STATE` | normal | Allows an application to view the status of all networks. |
| `android.permission.VIBRATE` | normal | Allows the application to control the vibrator. |
| `io.ionic.starter.DYNAMIC_RECEIVER_NOT_EXPORTED_PERMISSION` | unknown | Unknown permission from android reference |

## Componentes exportados

- activities: 0
- services: 0
- receivers: 1
- providers: 0

Receptores de la app: `androidx.profileinstaller.ProfileInstallReceiver`. La actividad principal (`MainActivity`, lanzador) está exportada por necesidad, pero MobSF no la cuenta porque solo responde a MAIN/LAUNCHER (ver `apk.md`). Los proveedores (`FileProvider`) no están exportados.

## Secretos, URLs y dominios (sin copiar valores)

- Posibles secretos detectados por MobSF: **119**. No se copian aquí. La `apiKey` web de Firebase que aparece en el código es **pública por diseño** (identifica el proyecto, no autoriza por sí sola) y está restringida en Google Cloud a las APIs Identity Toolkit y Token Service; la seguridad de los datos la dan las reglas de autenticación y la verificación del token en la API.
- URLs encontradas: 19. Dominios: 16 (`play.google.com`, `angular.dev`, `n.config.authdomain`, `android.googlesource.com`, `issues.chromium.org`, `127.0.0.1`, `www.googletagmanager.com`, `www.google.com`, `stackoverflow.com`, `capacitorjs.com`, `api.open-meteo.com`, `www.w3.org`, `n.authdomain`, `stenciljs.com`, `dummyjson.com`, ...).

## Qué es del build de depuración y qué es real

- **Propios del build de depuración** (desaparecen con `assembleRelease` y una firma propia): firma debug, `debuggable`, la configuración de red de `localhost` y el certificado local `res/raw/api_local_cert.crt` (es un certificado público, no una clave privada).
- **Reales**: minSdk 24 (decisión de compatibilidad), el receptor `ProfileInstallReceiver` exportado pero protegido por `DUMP`, el `<access origin="*">` de Cordova que genera Capacitor y JUnit empaquetado por una dependencia.
- **Falsos positivos**: los "secretos" (hashes y claves públicas), el sumidero `innerHTML` (código de los frameworks) y las palabras clave de "información sensible".
