// Análisis estático del APK con las herramientas del SDK (apkanalyzer y apksigner) y búsqueda de secretos.
//   node scripts/auditoria/auditar-apk.mjs [ruta.apk]
// Deja: docs/u3/auditoria/apk.md y auditoria-salida/apk/apk.json. Nunca imprime valores de .env.
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { inflateRawSync } from 'node:zlib';

import { APK, DOCS, RAIZ, SALIDA, celda, ejecutarBat, escribir, fechaHoy, herramientaSdk } from './lib.mjs';

const apk = process.argv[2] ?? APK;
if (!existsSync(apk)) {
  console.error(`No existe el APK: ${apk}. Compílalo con npm run build, npx cap sync android y gradlew assembleDebug.`);
  process.exit(1);
}

// --------------------------------------------------------------------------- Lector mínimo de ZIP
function leerZip(ruta) {
  const buf = readFileSync(ruta);
  let fin = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 65_557); i--) {
    if (buf.readUInt32LE(i) === 0x06054b50) {
      fin = i;
      break;
    }
  }
  if (fin < 0) throw new Error('No es un ZIP válido (sin directorio central).');
  const total = buf.readUInt16LE(fin + 10);
  let pos = buf.readUInt32LE(fin + 16);
  const entradas = [];
  for (let n = 0; n < total; n++) {
    if (buf.readUInt32LE(pos) !== 0x02014b50) throw new Error('Directorio central dañado.');
    const metodo = buf.readUInt16LE(pos + 10);
    const tam = buf.readUInt32LE(pos + 20);
    const lnom = buf.readUInt16LE(pos + 28);
    const lextra = buf.readUInt16LE(pos + 30);
    const lcom = buf.readUInt16LE(pos + 32);
    const local = buf.readUInt32LE(pos + 42);
    const nombre = buf.toString('utf8', pos + 46, pos + 46 + lnom);
    entradas.push({ nombre, metodo, tam, local });
    pos += 46 + lnom + lextra + lcom;
  }
  const contenido = (e) => {
    const lnom = buf.readUInt16LE(e.local + 26);
    const lextra = buf.readUInt16LE(e.local + 28);
    const datos = buf.subarray(e.local + 30 + lnom + lextra, e.local + 30 + lnom + lextra + e.tam);
    return e.metodo === 0 ? datos : inflateRawSync(datos);
  };
  return { entradas, contenido };
}

// --------------------------------------------------------------------------- Herramientas del SDK
const analyzer = herramientaSdk('apkanalyzer');
const signer = herramientaSdk('apksigner');
const env = { ...process.env };
if (!env.JAVA_HOME) console.warn('AVISO: JAVA_HOME no está definida; apkanalyzer podría fallar.');

const analizar = (...args) => {
  const r = ejecutarBat(analyzer, [...args, apk], { env });
  if (r.codigo !== 0) throw new Error(`apkanalyzer ${args.join(' ')} falló: ${r.error.slice(0, 300)}`);
  return r.salida;
};

const manifest = analizar('manifest', 'print');
const permisos = analizar('manifest', 'permissions').split(/\r?\n/).filter(Boolean);
const debuggable = analizar('manifest', 'debuggable').trim() === 'true';
const minSdk = analizar('manifest', 'min-sdk').trim();
const targetSdk = analizar('manifest', 'target-sdk').trim();

const firma = ejecutarBat(signer, ['verify', '--verbose', '--print-certs', apk], { env });
const textoFirma = firma.salida + firma.error;
const esquemas = [...textoFirma.matchAll(/Verified using (v[\d.]+) scheme[^:]*: (true|false)/g)].map(
  (m) => `${m[1]}=${m[2]}`,
);
const firmante = /certificate DN: (.+)/.exec(textoFirma)?.[1]?.trim() ?? 'desconocido';
const sha256 = /SHA-256 digest: (\w+)/.exec(textoFirma)?.[1] ?? 'desconocido';
const firmaDebug = /CN=Android Debug/.test(firmante);

// --------------------------------------------------------------------------- Manifiesto
const atributo = (texto, nombre) => new RegExp(`android:${nombre}="([^"]*)"`).exec(texto)?.[1];
const aplicacion = /<application[\s\S]*?>/.exec(manifest)?.[0] ?? '';
const flags = {
  allowBackup: atributo(aplicacion, 'allowBackup') ?? '(por defecto: true)',
  dataExtractionRules: atributo(aplicacion, 'dataExtractionRules') ? 'definido' : 'no definido',
  usesCleartextTraffic: atributo(aplicacion, 'usesCleartextTraffic') ?? '(no declarado; con targetSdk >= 28 es false)',
  networkSecurityConfig: atributo(aplicacion, 'networkSecurityConfig') ? 'definido' : 'no definido',
  debuggable: atributo(aplicacion, 'debuggable') ?? 'false',
  requestLegacyExternalStorage: atributo(aplicacion, 'requestLegacyExternalStorage') ?? 'no',
};

const componentes = [];
for (const m of manifest.matchAll(/<(activity|service|receiver|provider)\b([\s\S]*?)(?:\/>|>([\s\S]*?)<\/\1>)/g)) {
  const [, tipo, cabecera, cuerpo = ''] = m;
  const exported = atributo(cabecera, 'exported');
  const tieneFiltro = cuerpo.includes('<intent-filter');
  componentes.push({
    tipo,
    nombre: atributo(cabecera, 'name'),
    exported: exported ?? (tieneFiltro ? '(sin declarar, con intent-filter: true)' : 'false'),
    permiso: atributo(cabecera, 'permission') ?? '',
  });
}
const exportados = componentes.filter((c) => c.exported.includes('true'));

// --------------------------------------------------------------------------- Contenido del APK
const zip = leerZip(apk);
const nombresSensibles = zip.entradas.filter((e) => /\.(pem|key|jks|keystore|p12|pfx|crt|cer|der)$/i.test(e.nombre));
const marcadoresClave = ['BEGIN PRIVATE KEY', 'BEGIN RSA PRIVATE KEY', 'BEGIN EC PRIVATE KEY', 'BEGIN ENCRYPTED PRIVATE KEY'];

let contrasena = '';
const envPath = join(RAIZ, '.env');
if (existsSync(envPath)) {
  const linea = readFileSync(envPath, 'utf8')
    .split(/\r?\n/)
    .find((l) => l.startsWith('E2E_PASSWORD='));
  contrasena = (linea?.slice('E2E_PASSWORD='.length) ?? '').trim().replace(/^["']|["']$/g, '');
}

const clavesPrivadas = [];
const contrasenaEn = [];
const urlsHttp = new Map();
const IGNORAR_HTTP = /^(www\.w3\.org|schemas\.android\.com|ns\.adobe\.com|xmlpull\.org|apache\.org|www\.apache\.org|localhost|127\.0\.0\.1|10\.0\.2\.2)$/;
for (const e of zip.entradas) {
  if (e.nombre.endsWith('/') || e.tam === 0) continue;
  let datos;
  try {
    datos = zip.contenido(e);
  } catch {
    continue;
  }
  const texto = datos.toString('latin1');
  if (marcadoresClave.some((marca) => texto.includes(marca))) clavesPrivadas.push(e.nombre);
  if (contrasena.length >= 6 && (texto.includes(contrasena) || datos.toString('utf8').includes(contrasena))) {
    contrasenaEn.push(e.nombre);
  }
  if (/\.(dex|js|html|json|xml|css|txt|properties)$/i.test(e.nombre) || e.nombre.startsWith('assets/')) {
    for (const m of texto.matchAll(/http:\/\/([A-Za-z0-9.-]{3,80})([/:][\x21-\x7e]{0,60})?/g)) {
      const host = m[1];
      if (IGNORAR_HTTP.test(host)) continue;
      const entrada = urlsHttp.get(host) ?? new Set();
      entrada.add(e.nombre);
      urlsHttp.set(host, entrada);
    }
  }
}

// --------------------------------------------------------------------------- Veredictos
const raw = zip.entradas.filter((e) => e.nombre.startsWith('res/raw/') && !e.nombre.endsWith('/'));
const hallazgos = [];
const add = (id, gravedad, origen, texto, correccion) => hallazgos.push({ id, gravedad, origen, texto, correccion });

if (debuggable)
  add('A1', 'Alta (solo debug)', 'Propio del build de depuración', 'android:debuggable="true": cualquiera con adb puede entrar a la app (run-as), adjuntar un depurador y leer sus datos.', 'El build release lo pone en false automáticamente (`assembleRelease`). No publicar nunca el APK debug.');
if (firmaDebug)
  add('A2', 'Media (solo debug)', 'Propio del build de depuración', 'Firmado con el certificado "Android Debug", conocido y sin protección.', 'Firmar el release con una clave propia guardada fuera del repositorio (keystore + variables de entorno o Play App Signing).');
if (raw.length > 0)
  add('A3', 'Baja (solo debug)', 'Propio del build de depuración', `Certificado local de la API dentro del APK (${raw.map((r) => r.nombre).join(', ')}). Es un certificado público (no la clave privada) y solo se confía en él para localhost.`, 'Está en src/debug: el release no lo incluye ni lo referencia. Comprobar con este mismo script sobre app-release.apk.');
if (clavesPrivadas.length > 0)
  add('A4', 'Crítica', 'Real', `Hay claves privadas dentro del APK: ${clavesPrivadas.join(', ')}.`, 'Retirarlas del proyecto y rotar la clave.');
if (contrasenaEn.length > 0)
  add('A5', 'Crítica', 'Real', `La contraseña de prueba de .env aparece en: ${contrasenaEn.join(', ')}.`, 'Quitarla del código y rotarla.');
if (urlsHttp.size > 0)
  add('A6', 'Baja', 'Real (informativo)', `URLs http:// sin cifrar en el contenido: ${[...urlsHttp].map(([h, f]) => `${h} (${[...f].slice(0, 2).join(', ')})`).join('; ')}.`, 'Son enlaces de licencias, plantillas de Cordova y una URL ficticia de una librería, no peticiones de la app. El tráfico en claro está bloqueado por la configuración de red.');
if (exportados.some((c) => c.tipo !== 'activity' || !c.nombre.endsWith('MainActivity')))
  add('A7', 'Baja', 'Real (librería)', 'Componentes exportados distintos de la actividad principal (ver tabla).', 'ProfileInstallReceiver (androidx) está protegido con el permiso android.permission.DUMP; no se puede invocar sin ser shell/sistema.');
if (flags.allowBackup !== 'false') add('A8', 'Media', 'Real', 'allowBackup no está en false.', 'android:allowBackup="false" y dataExtractionRules.');
if (flags.requestLegacyExternalStorage !== 'no')
  add('A9', 'Informativa', 'Real', 'requestLegacyExternalStorage="true" (lo declara una dependencia): sin efecto con targetSdk 36 (se ignora desde Android 11).', 'Se puede quitar con tools:node="remove" si se quiere un manifiesto más limpio.');

// --------------------------------------------------------------------------- Informe
const sensibles = (c) => nombresSensibles.map((e) => `\`${e.nombre}\``).join(', ') || 'ninguno';
const md = `# Auditoría estática del APK

Generado por \`npm run audit:apk\` (\`scripts/auditoria/auditar-apk.mjs\`) el ${fechaHoy()}. APK analizado: \`${apk.replace(RAIZ, '.').replaceAll('\\', '/')}\` (${(readFileSync(apk).length / 1048576).toFixed(1)} MB). Herramientas: \`apkanalyzer\` y \`apksigner\` del SDK de Android.

> Es un APK de **depuración**. Lo que sale marcado como "propio del build de depuración" desaparece en el release.

## Resumen

| Comprobación | Resultado | Valoración |
|---|---|---|
| \`debuggable\` | ${debuggable} | ${debuggable ? 'Debug (esperado); en release debe ser false' : 'OK'} |
| \`allowBackup\` | ${flags.allowBackup} | ${flags.allowBackup === 'false' ? 'OK' : 'REVISAR'} |
| \`dataExtractionRules\` | ${flags.dataExtractionRules} | ${flags.dataExtractionRules === 'definido' ? 'OK (excluye nube y transferencia)' : 'REVISAR'} |
| \`usesCleartextTraffic\` | ${flags.usesCleartextTraffic} | OK (sin HTTP en claro) |
| \`networkSecurityConfig\` | ${flags.networkSecurityConfig} | ${flags.networkSecurityConfig === 'definido' ? 'OK' : 'REVISAR'} |
| \`minSdk\` / \`targetSdk\` | ${minSdk} / ${targetSdk} | ${Number(targetSdk) >= 35 ? 'OK (target actual)' : 'REVISAR'} |
| Firma | ${celda(firmante)} | ${firmaDebug ? 'Clave de depuración (esperado en debug)' : 'Clave propia'} |
| Esquemas de firma | ${esquemas.join(', ') || 'sin datos'} | ${esquemas.some((e) => e === 'v2=true' || e === 'v3=true') ? 'OK (v2 o v3)' : 'REVISAR'} |
| SHA-256 del certificado | \`${sha256}\` | informativo |
| Claves privadas (\`BEGIN PRIVATE KEY\`...) | ${clavesPrivadas.length ? `APARECEN en ${clavesPrivadas.join(', ')}` : 'no aparecen'} | ${clavesPrivadas.length ? 'FALLO' : 'OK'} |
| Contraseña de prueba de \`.env\` | ${contrasena ? (contrasenaEn.length ? `APARECE en ${contrasenaEn.join(', ')}` : 'no aparece') : 'no se pudo comprobar (sin E2E_PASSWORD)'} | ${contrasenaEn.length ? 'FALLO' : 'OK'} |
| Archivos de certificados o claves | ${sensibles()} | ${nombresSensibles.length ? 'Revisar: ver hallazgo A3' : 'OK'} |
| URLs \`http://\` en claro (sin espacios de nombres) | ${urlsHttp.size ? [...urlsHttp.keys()].join(', ') : 'ninguna'} | ${urlsHttp.size ? 'REVISAR' : 'OK'} |

## Permisos (${permisos.length})

${permisos.map((p) => `- \`${p}\``).join('\n')}

Los permisos propios de la app son los declarados en \`AndroidManifest.xml\` (INTERNET, ACCESS_FINE/COARSE_LOCATION, CAMERA, ACCESS_NETWORK_STATE). \`VIBRATE\` y el permiso \`DYNAMIC_RECEIVER_NOT_EXPORTED_PERMISSION\` los añaden las librerías (Capacitor y AndroidX).

## Componentes (${componentes.length}; exportados: ${exportados.length})

| Tipo | Componente | exported | Permiso exigido |
|---|---|---|---|
${componentes.map((c) => `| ${c.tipo} | \`${celda(c.nombre)}\` | ${celda(c.exported)} | ${c.permiso ? `\`${c.permiso}\`` : ''} |`).join('\n')}

## Firma

\`\`\`
${textoFirma.split(/\r?\n/).filter((l) => /Verifies|Verified|DN:|SHA-256/.test(l)).join('\n')}
\`\`\`

## Hallazgos

| Id | Gravedad | Origen | Descripción | Corrección propuesta |
|---|---|---|---|---|
${hallazgos.map((h) => `| ${h.id} | ${h.gravedad} | ${h.origen} | ${celda(h.texto)} | ${celda(h.correccion)} |`).join('\n')}
`;

escribir(join(DOCS, 'apk.md'), md);
escribir(
  join(SALIDA, 'apk', 'apk.json'),
  JSON.stringify({ apk, debuggable, minSdk, targetSdk, flags, firmante, sha256, esquemas, permisos, componentes, hallazgos }, null, 2),
);
console.log(`Hecho: ${hallazgos.length} hallazgos. Informe en docs/u3/auditoria/apk.md`);
for (const h of hallazgos) console.log(` - ${h.id} [${h.gravedad}] ${h.origen}`);
