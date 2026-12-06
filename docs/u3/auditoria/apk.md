# Auditoría estática del APK

Generado por `npm run audit:apk` (`scripts/auditoria/auditar-apk.mjs`) el 2026-12-05. APK analizado: `./android/app/build/outputs/apk/debug/app-debug.apk` (12.5 MB). Herramientas: `apkanalyzer` y `apksigner` del SDK de Android.

> Es un APK de **depuración**. Lo que sale marcado como "propio del build de depuración" desaparece en el release.

## Resumen

| Comprobación | Resultado | Valoración |
|---|---|---|
| `debuggable` | true | Debug (esperado); en release debe ser false |
| `allowBackup` | false | OK |
| `dataExtractionRules` | definido | OK (excluye nube y transferencia) |
| `usesCleartextTraffic` | (no declarado; con targetSdk >= 28 es false) | OK (sin HTTP en claro) |
| `networkSecurityConfig` | definido | OK |
| `minSdk` / `targetSdk` | 24 / 36 | OK (target actual) |
| Firma | C=US, O=Android, CN=Android Debug | Clave de depuración (esperado en debug) |
| Esquemas de firma | v1=false, v2=true, v3=false, v3.1=false, v4=false | OK (v2 o v3) |
| SHA-256 del certificado | `b1f023be1dac73d1849e66320ea449b7f9a4b5018a31843ae1eadf762667cd26` | informativo |
| Claves privadas (`BEGIN PRIVATE KEY`...) | no aparecen | OK |
| Contraseña de prueba de `.env` | no aparece | OK |
| Archivos de certificados o claves | `res/raw/api_local_cert.crt` | Revisar: ver hallazgo A3 |
| URLs `http://` en claro (sin espacios de nombres) | cordova.apache.org, www.google.com, drifty.com, ionic.io, scripts.sil.org, fake | REVISAR |

## Permisos (7)

- `android.permission.ACCESS_FINE_LOCATION`
- `android.permission.ACCESS_COARSE_LOCATION`
- `android.permission.INTERNET`
- `android.permission.ACCESS_NETWORK_STATE`
- `android.permission.VIBRATE`
- `android.permission.CAMERA`
- `io.ionic.starter.DYNAMIC_RECEIVER_NOT_EXPORTED_PERMISSION`

Los permisos propios de la app son los declarados en `AndroidManifest.xml` (INTERNET, ACCESS_FINE/COARSE_LOCATION, CAMERA, ACCESS_NETWORK_STATE). `VIBRATE` y el permiso `DYNAMIC_RECEIVER_NOT_EXPORTED_PERMISSION` los añaden las librerías (Capacitor y AndroidX).

## Componentes (11; exportados: 2)

| Tipo | Componente | exported | Permiso exigido |
|---|---|---|---|
| activity | `io.ionic.starter.MainActivity` | true |  |
| provider | `androidx.core.content.FileProvider` | false |  |
| activity | `io.ionic.libs.ioncameralib.view.IONCAMRLoadingActivity` | false |  |
| activity | `io.ionic.libs.ioncameralib.view.IONCAMRImageEditorActivity` | false |  |
| activity | `io.ionic.libs.ioncameralib.view.IONCAMROpenPhotoPickerActivity` | false |  |
| service | `com.google.android.gms.metadata.ModuleDependencies` | false |  |
| provider | `io.ionic.libs.ioncameralib.IONCAMRFileProvider` | false |  |
| activity | `com.google.android.gms.common.api.GoogleApiActivity` | false |  |
| provider | `androidx.startup.InitializationProvider` | false |  |
| service | `androidx.camera.core.impl.MetadataHolderService` | false |  |
| receiver | `androidx.profileinstaller.ProfileInstallReceiver` | true | `android.permission.DUMP` |

## Firma

```
Verifies
Verified using v1 scheme (JAR signing): false
Verified using v2 scheme (APK Signature Scheme v2): true
Verified using v3 scheme (APK Signature Scheme v3): false
Verified using v3.1 scheme (APK Signature Scheme v3.1): false
Verified using v4 scheme (APK Signature Scheme v4): false
Verified for SourceStamp: false
Signer #1 certificate DN: C=US, O=Android, CN=Android Debug
Signer #1 certificate SHA-256 digest: b1f023be1dac73d1849e66320ea449b7f9a4b5018a31843ae1eadf762667cd26
Signer #1 public key SHA-256 digest: 47e42da577d734684e9e9dcf4c051460059db320b2bffb69c76c750c00044adb
```

## Hallazgos

| Id | Gravedad | Origen | Descripción | Corrección propuesta |
|---|---|---|---|---|
| A1 | Alta (solo debug) | Propio del build de depuración | android:debuggable="true": cualquiera con adb puede entrar a la app (run-as), adjuntar un depurador y leer sus datos. | El build release lo pone en false automáticamente (`assembleRelease`). No publicar nunca el APK debug. |
| A2 | Media (solo debug) | Propio del build de depuración | Firmado con el certificado "Android Debug", conocido y sin protección. | Firmar el release con una clave propia guardada fuera del repositorio (keystore + variables de entorno o Play App Signing). |
| A3 | Baja (solo debug) | Propio del build de depuración | Certificado local de la API dentro del APK (res/raw/api_local_cert.crt). Es un certificado público (no la clave privada) y solo se confía en él para localhost. | Está en src/debug: el release no lo incluye ni lo referencia. Comprobar con este mismo script sobre app-release.apk. |
| A6 | Baja | Real (informativo) | URLs http:// sin cifrar en el contenido: cordova.apache.org (res/xml/config.xml); www.google.com (org/apache/cordova/allowlist/index.html); drifty.com (assets/public/3rdpartylicenses.txt); ionic.io (assets/public/3rdpartylicenses.txt); scripts.sil.org (assets/public/3rdpartylicenses.txt); fake (assets/public/chunk-DzATLMFh.js). | Son enlaces de licencias, plantillas de Cordova y una URL ficticia de una librería, no peticiones de la app. El tráfico en claro está bloqueado por la configuración de red. |
| A7 | Baja | Real (librería) | Componentes exportados distintos de la actividad principal (ver tabla). | ProfileInstallReceiver (androidx) está protegido con el permiso android.permission.DUMP; no se puede invocar sin ser shell/sistema. |
| A9 | Informativa | Real | requestLegacyExternalStorage="true" (lo declara una dependencia): sin efecto con targetSdk 36 (se ignora desde Android 11). | Se puede quitar con tools:node="remove" si se quiere un manifiesto más limpio. |
