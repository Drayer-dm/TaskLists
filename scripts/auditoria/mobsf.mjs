// Análisis estático del APK con MobSF (en Docker), por su API REST.
//   node scripts/auditoria/mobsf.mjs [ruta.apk]          escanea y genera todo
//   node scripts/auditoria/mobsf.mjs --solo-informe     regenera el resumen desde auditoria-salida/mobsf/mobsf.json
// Deja: auditoria-salida/mobsf/{mobsf.json,mobsf.pdf} y docs/u3/auditoria/mobsf.md.
// La clave de la API se genera en cada ejecución, se pasa al contenedor por entorno y no se escribe en ningún archivo.
// El contenedor solo publica 127.0.0.1:8000 y se borra al terminar (también si falla o se pulsa Ctrl+C).
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, join } from 'node:path';

import { APK, DOCS, RAIZ, SALIDA, aleatorio, argumentos, celda, crearCarpeta, crearDocker, escribir, esperar, fechaHoy, puertoOcupado } from './lib.mjs';

const IMAGEN = 'opensecurity/mobile-security-framework-mobsf:latest';
const NOMBRE = 'tasklist-mobsf';
const PUERTO = 8000;
const salida = join(SALIDA, 'mobsf');
const rutaJson = join(salida, 'mobsf.json');
const args = argumentos();

async function escanear(apk) {
  if (!existsSync(apk)) throw new Error(`No existe el APK: ${apk}`);
  if (await puertoOcupado(PUERTO)) throw new Error(`El puerto ${PUERTO} del host está ocupado.`);
  const docker = crearDocker();
  const clave = aleatorio(32);
  const limpiar = () => docker.run(['rm', '-f', NOMBRE]);
  limpiar();
  process.once('SIGINT', () => {
    limpiar();
    process.exit(130);
  });
  try {
    const r = docker.run(
      ['run', '-d', '--name', NOMBRE, '--memory=3g', '-p', `127.0.0.1:${PUERTO}:8000`, '-e', 'MOBSF_API_KEY', IMAGEN],
      { env: { ...process.env, MOBSF_API_KEY: clave } },
    );
    if (r.codigo !== 0) throw new Error(`docker run falló: ${r.error.slice(0, 400)}`);
    const base = `http://127.0.0.1:${PUERTO}`;
    console.log('Esperando a que MobSF arranque (puede tardar 1-2 minutos)...');
    await esperar(async () => (await fetch(`${base}/`, { signal: AbortSignal.timeout(5000) })).status < 500, {
      timeoutMs: 300_000,
      cadaMs: 3000,
      etiqueta: 'MobSF',
    });
    const cab = { Authorization: clave };

    console.log('Subiendo el APK...');
    const form = new FormData();
    form.append('file', new Blob([readFileSync(apk)], { type: 'application/octet-stream' }), basename(apk));
    const up = await fetch(`${base}/api/v1/upload`, { method: 'POST', headers: cab, body: form });
    if (!up.ok) throw new Error(`upload: HTTP ${up.status} ${(await up.text()).slice(0, 200)}`);
    const { hash } = await up.json();
    if (!/^[a-f0-9]{32,64}$/.test(hash ?? '')) throw new Error('MobSF no devolvió un hash válido.');

    console.log('Escaneando (análisis estático)...');
    const sc = await fetch(`${base}/api/v1/scan`, { method: 'POST', headers: cab, body: new URLSearchParams({ hash }), signal: AbortSignal.timeout(900_000) });
    if (!sc.ok) throw new Error(`scan: HTTP ${sc.status} ${(await sc.text()).slice(0, 200)}`);
    await sc.arrayBuffer();

    const rep = await fetch(`${base}/api/v1/report_json`, { method: 'POST', headers: cab, body: new URLSearchParams({ hash }) });
    if (!rep.ok) throw new Error(`report_json: HTTP ${rep.status}`);
    crearCarpeta(salida);
    writeFileSync(rutaJson, JSON.stringify(await rep.json(), null, 2));
    console.log(`Informe JSON guardado en ${rutaJson}`);

    const pdf = await fetch(`${base}/api/v1/download_pdf`, { method: 'POST', headers: cab, body: new URLSearchParams({ hash }), signal: AbortSignal.timeout(300_000) });
    if (pdf.ok && (pdf.headers.get('content-type') ?? '').includes('pdf')) {
      writeFileSync(join(salida, 'mobsf.pdf'), Buffer.from(await pdf.arrayBuffer()));
      console.log('PDF guardado.');
    } else {
      console.warn(`AVISO: no se pudo generar el PDF (HTTP ${pdf.status}).`);
    }
  } finally {
    limpiar();
    console.log('Contenedor de MobSF eliminado.');
  }
}

// --------------------------------------------------------------------------- Resumen
// Clasificación de los hallazgos conocidos de este APK (lo que no encaje aquí sale como "A REVISAR A MANO")
const CLASIFICACION = [
  [/signed with debug certificate/i, 'Propio del build de depuración', 'Firmar el release con una clave propia (keystore fuera del repositorio, contraseñas por variables de entorno o Play App Signing).'],
  [/Debug Enabled For App/i, 'Propio del build de depuración', 'En release `debuggable` es false (`assembleRelease`). No publicar nunca el APK debug.'],
  [/vulnerable unpatched Android version/i, 'Real (decisión de diseño)', 'minSdk 24 es el mínimo que exige Capacitor 8 y mantiene compatibilidad con teléfonos antiguos. Subir a 26 o más si el público lo permite; el riesgo se reduce con TLS 1.2, tráfico en claro bloqueado, datos cifrados (AES-GCM) y WebView actualizado (aviso si es anterior a Chrome 119).'],
  [/Base config is configured to trust system certificates/i, 'Real (aceptable)', 'Es el valor recomendado por Android; MobSF avisa porque no hay fijación de certificado (pinning). Con un dominio de producción propio se puede añadir `<pin-set>` en la configuración de red.'],
  [/Domain config is configured to trust system certificates/i, 'Propio del build de depuración', 'Es el `domain-config` de `localhost` de la variante debug (`src/debug/res/xml`); el release solo tiene la configuración base.'],
  [/ProfileInstallReceiver/i, 'Real (librería AndroidX)', 'Está protegido con `android.permission.DUMP`, que solo tienen el shell y el sistema. Si se quiere quitar: `<receiver android:name="androidx.profileinstaller.ProfileInstallReceiver" tools:node="remove" />` (se pierde el perfil de arranque precompilado).'],
  [/read\/write to External Storage/i, 'Real (código de plugins de Capacitor)', 'Lo usan CameraUtils y FileUtils de los plugins. Los datos de la app están cifrados en almacenamiento privado y la app no escribe nada propio en el externo. Sin acción propia.'],
  [/creates temp file/i, 'Real (plugin de cámara y JUnit)', 'Los temporales los crea el plugin de cámara (fotos) en la caché privada de la app. Sin acción propia.'],
  [/hardcoded sensitive information/i, 'Falso positivo (librerías)', 'MobSF busca palabras como "key" o "token" en el código de Capacitor y plugins; no hay credenciales. Ver la sección de secretos.'],
  [/insecure Random Number Generator/i, 'Real (librería de pruebas dentro del APK)', 'Está en `org/junit`, que no se usa en tiempo de ejecución. Revisar qué dependencia arrastra JUnit al APK y excluirla (`exclude group: "junit"`). La app no genera nada sensible con `Random` (la llave AES usa Web Crypto y el Keystore).'],
  [/access origin="\*"/i, 'Real (valor por defecto de Capacitor)', '`config.xml` lo genera `npx cap sync` por compatibilidad con Cordova; no hay plugins de Cordova y Capacitor no lo usa para decidir la navegación. La navegación del WebView se limita con `server.allowNavigation` en `capacitor.config.ts` (hoy no se declara ningún dominio externo).'],
  [/Raw HTML injection sink/i, 'Falso positivo (código de Angular, Ionic y Firebase)', 'Los tres chunks marcados son el framework. El código propio no usa `innerHTML` ni `bypassSecurityTrust*` (comprobado con grep en `src/`) y los textos se muestran con `{{ }}`.'],
  [/may contain hardcoded secrets/i, 'Falso positivo (revisado)', 'De los 119 candidatos, 117 son cadenas hexadecimales largas (hashes); uno es la `apiKey` web de Firebase (pública por diseño) y otro el hash CSP de la página de aviso de WebView. Ningún secreto real.'],
];

function clasificar(titulo) {
  for (const [re, origen, correccion] of CLASIFICACION) if (re.test(titulo)) return { origen, correccion };
  return null;
}

function generarResumen(r) {
  const lista = (x) => (Array.isArray(x) ? x : x && typeof x === 'object' ? Object.values(x) : []);
  const appsec = r.appsec ?? {};
  const sev = (k) => lista(appsec[k]);
  const manif = lista(r.manifest_analysis?.manifest_findings);
  const codigo = r.code_analysis?.findings ?? r.code_analysis ?? {};
  const reglasCodigo = Object.entries(codigo).filter(([k, v]) => v && typeof v === 'object' && v.metadata);
  const red = lista(r.network_security?.network_findings);

  const filas = [];
  const nivel = (s) => ({ high: 'Alta', warning: 'Media', info: 'Informativa', secure: 'Segura', good: 'Segura', hotspot: 'Revisar' })[String(s).toLowerCase()] ?? s;
  for (const [clave, etiqueta] of [['high', 'Alta'], ['warning', 'Media']]) {
    for (const h of sev(clave)) filas.push({ etiqueta, titulo: h.title ?? h.name ?? '', descripcion: h.description ?? '', seccion: h.section ?? '' });
  }
  for (const h of manif) {
    if (['high', 'warning'].includes(String(h.severity).toLowerCase()) && !filas.some((f) => f.titulo === h.title)) {
      filas.push({ etiqueta: nivel(h.severity), titulo: h.title ?? h.name ?? '', descripcion: h.description ?? '', seccion: 'manifest' });
    }
  }
  for (const [regla, v] of reglasCodigo) {
    const s = String(v.metadata?.severity ?? '').toLowerCase();
    if (['high', 'warning'].includes(s) && !filas.some((f) => f.titulo === (v.metadata.description ?? regla))) {
      filas.push({ etiqueta: nivel(s), titulo: v.metadata.description ?? regla, descripcion: `Regla ${regla}; ${Object.keys(v.files ?? {}).length} archivo(s).`, seccion: 'código' });
    }
  }

  const permisos = Object.entries(r.permissions ?? {});
  const exportados = ['exported_activities', 'exported_services', 'exported_receivers', 'exported_providers'].map((k) => [k, lista(r[k])]);
  const secretos = lista(r.secrets);
  const urls = lista(r.urls);
  const dominios = r.domains ? Object.keys(r.domains) : [];

  return `# MobSF (análisis estático del APK)

Generado por \`npm run audit:mobsf\` (\`scripts/auditoria/mobsf.mjs\`) el ${fechaHoy()}. Imagen \`${IMAGEN}\`, versión de MobSF ${celda(r.version ?? 'n/d')}. Informe completo (JSON y PDF) en \`auditoria-salida/mobsf/\` (fuera de git).

> Es un APK de **depuración** (\`debuggable=true\`, firmado con la clave debug). Cada hallazgo indica si es propio de ese build o real.

## Puntuación

| Dato | Valor |
|---|---|
| Puntuación de seguridad (MobSF, 0-100; más alto es mejor) | **${r.security_score ?? r.appsec?.security_score ?? 'n/d'}** |
| Aplicación | \`${celda(r.package_name)}\`, versión ${celda(r.version_name)} (SDK mínimo ${celda(r.min_sdk)}, objetivo ${celda(r.target_sdk)}) |
| SHA-256 | \`${celda(r.sha256)}\` |
| Rastreadores | ${celda(r.trackers?.detected_trackers ?? 0)} de ${celda(r.trackers?.total_trackers ?? 0)} |

## Hallazgos por severidad

| Severidad | Cantidad |
|---|---|
| Alta | ${sev('high').length} |
| Media (warning) | ${sev('warning').length} |
| Informativa | ${sev('info').length} |
| Segura | ${sev('secure').length} |
| A revisar (hotspot) | ${sev('hotspot').length} |

## Hallazgos altos y medios

| Severidad | Hallazgo | Sección | Origen | Corrección propuesta |
|---|---|---|---|---|
${filas.map((f) => { const c = clasificar(f.titulo); return `| ${f.etiqueta} | ${celda(f.titulo)} | ${celda(f.seccion)} | ${c?.origen ?? 'A REVISAR A MANO (ver más abajo)'} | ${celda(c?.correccion ?? '')} |`; }).join('\n') || '| - | Ninguno | | | |'}

## Análisis de red

${red.length ? red.map((n) => `- ${celda(n.description ?? n.title ?? JSON.stringify(n).slice(0, 160))} (${celda(n.severity ?? '')})`).join('\n') : 'Sin hallazgos de configuración de red.'}

## Permisos (${permisos.length})

| Permiso | Estado | Descripción |
|---|---|---|
${permisos.map(([p, d]) => `| \`${celda(p)}\` | ${celda(d?.status)} | ${celda(d?.description ?? d?.info)} |`).join('\n')}

## Componentes exportados

${Object.entries(r.exported_count ?? {}).map(([k, n]) => `- ${k.replace("exported_", "")}: ${n}`).join('\n')}

Receptores de la app: ${lista(r.receivers).map((x) => `\`${celda(x)}\``).join(', ') || 'ninguno'}. La actividad principal (\`MainActivity\`, lanzador) está exportada por necesidad, pero MobSF no la cuenta porque solo responde a MAIN/LAUNCHER (ver \`apk.md\`). Los proveedores (\`FileProvider\`) no están exportados.

## Secretos, URLs y dominios (sin copiar valores)

- Posibles secretos detectados por MobSF: **${secretos.length}**. No se copian aquí. La \`apiKey\` web de Firebase que aparece en el código es **pública por diseño** (identifica el proyecto, no autoriza por sí sola) y está restringida en Google Cloud a las APIs Identity Toolkit y Token Service; la seguridad de los datos la dan las reglas de autenticación y la verificación del token en la API.
- URLs encontradas: ${urls.length}. Dominios: ${dominios.length}${dominios.length ? ` (${dominios.slice(0, 15).map((d) => `\`${celda(d)}\``).join(', ')}${dominios.length > 15 ? ', ...' : ''})` : ''}.

## Qué es del build de depuración y qué es real

- **Propios del build de depuración** (desaparecen con \`assembleRelease\` y una firma propia): firma debug, \`debuggable\`, la configuración de red de \`localhost\` y el certificado local \`res/raw/api_local_cert.crt\` (es un certificado público, no una clave privada).
- **Reales**: minSdk 24 (decisión de compatibilidad), el receptor \`ProfileInstallReceiver\` exportado pero protegido por \`DUMP\`, el \`<access origin="*">\` de Cordova que genera Capacitor y JUnit empaquetado por una dependencia.
- **Falsos positivos**: los "secretos" (hashes y claves públicas), el sumidero \`innerHTML\` (código de los frameworks) y las palabras clave de "información sensible".
`;
}

if (args['solo-informe']) {
  if (!existsSync(rutaJson)) throw new Error(`No existe ${rutaJson}`);
} else {
  await escanear(typeof args._ === 'string' ? args._ : (process.argv.find((a, i) => i > 1 && a.endsWith('.apk')) ?? APK));
}
const informe = JSON.parse(readFileSync(rutaJson, 'utf8'));
escribir(join(DOCS, 'mobsf.md'), generarResumen(informe));
console.log(`Resumen en docs/u3/auditoria/mobsf.md (puntuación: ${informe.security_score ?? informe.appsec?.security_score ?? 'n/d'}). Raíz: ${RAIZ}`);
