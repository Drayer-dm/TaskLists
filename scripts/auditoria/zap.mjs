// Escaneo de la API con OWASP ZAP (Docker), sin tocar la API del host.
//   node scripts/auditoria/zap.mjs [--solo-informe] [--minutos=3]
// La API escucha solo en 127.0.0.1 del host, así que se levanta OTRA copia dentro de un contenedor node:24-alpine,
// en una red Docker propia, sin publicar ningún puerto al host:
//   · código montado en solo lectura, base de datos en tmpfs, ALLOWED_ORIGINS acotado, modo --demo;
//   · un sustituto mínimo del emulador de Auth (auth-falso.mjs) dentro del mismo contenedor;
//   · RATE_LIMIT_MAX alto: si no, el limitador (429) taparía las respuestas reales de la API. El limitador se prueba aparte (pentest-api.mjs).
// Escaneos: baseline (pasivo) de /api/health y /api/tasks (HTTP) y /api/health (HTTPS); full-scan (activo, con spider
// acotado) sobre /api/; api-scan (activo) con la descripción OpenAPI (scripts/auditoria/openapi.json).
// Los escaneos activos llevan un token de demostración sin firma (solo válido para el sustituto de Auth de ese contenedor).
// Deja: auditoria-salida/zap/*.html|json y docs/u3/auditoria/zap.md. Al terminar borra contenedores y red.
import { copyFileSync, existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { DOCS, RAIZ, SALIDA, argumentos, celda, crearCarpeta, crearDocker, escribir, esperar, fechaHoy } from './lib.mjs';

const RED = 'tasklist-zap-net';
const API = 'tasklist-zap-api';
const IMG_API = 'node:24-alpine';
const IMG_ZAP = 'zaproxy/zap-stable';
const salida = join(SALIDA, 'zap');
const args = argumentos();
const minutos = Number(args.minutos ?? 3);

/** Token de demostración: alg none, proyecto demo-tasklist. Lo acepta el sustituto de Auth del contenedor; en nada más. */
function tokenDemo() {
  const b = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
  const ahora = Math.floor(Date.now() / 1000);
  return `${b({ alg: 'none', typ: 'JWT' })}.${b({
    iss: 'https://securetoken.google.com/demo-tasklist',
    aud: 'demo-tasklist',
    auth_time: ahora,
    user_id: 'usuario-zap',
    sub: 'usuario-zap',
    iat: ahora,
    exp: ahora + 3600,
    firebase: { identities: {}, sign_in_provider: 'password' },
  })}.`;
}

const ESCANEOS = [
  { id: 'baseline-health-http', tipo: 'baseline', url: 'http://api:3000/api/health', titulo: 'Baseline /api/health (HTTP)' },
  { id: 'baseline-tasks-http', tipo: 'baseline', url: 'http://api:3000/api/tasks', titulo: 'Baseline /api/tasks sin token (HTTP)' },
  { id: 'baseline-health-https', tipo: 'baseline', url: 'https://api:3443/api/health', titulo: 'Baseline /api/health (HTTPS)' },
  { id: 'full-http', tipo: 'full', url: 'http://api:3000/api/', titulo: 'Full scan activo de /api/ (HTTP, con token de demostración)', token: true },
  { id: 'full-tasks-http', tipo: 'full', url: 'http://api:3000/api/tasks', titulo: 'Full scan activo de /api/tasks (HTTP, con token de demostración)', token: true },
  { id: 'api-openapi', tipo: 'api', url: 'openapi.json', titulo: 'API scan activo con OpenAPI (HTTP, con token de demostración)', token: true },
];

async function ejecutarEscaneos() {
  const docker = crearDocker();
  const limpiar = () => {
    docker.run(['rm', '-f', API]);
    docker.run(['network', 'rm', RED]);
  };
  limpiar();
  process.once('SIGINT', () => {
    limpiar();
    process.exit(130);
  });
  crearCarpeta(salida);
  copyFileSync(join(RAIZ, 'scripts', 'auditoria', 'openapi.json'), join(salida, 'openapi.json'));
  copyFileSync(join(RAIZ, 'scripts', 'auditoria', 'zap-hook.py'), join(salida, 'zap-hook.py'));
  const previos = existsSync(join(salida, 'escaneos.json')) ? JSON.parse(readFileSync(join(salida, 'escaneos.json'), 'utf8')) : { resultados: [] };
  const solo = typeof args.solo === 'string' ? args.solo.split(',') : null;
  const resultados = solo ? previos.resultados.filter((r) => !solo.includes(r.id)) : [];
  try {
    for (const imagen of [IMG_API, IMG_ZAP]) {
      if (docker.run(['image', 'inspect', imagen]).codigo !== 0) {
        console.log(`Descargando ${imagen}...`);
        if (docker.run(['pull', imagen]).codigo !== 0) throw new Error(`No se pudo descargar ${imagen}`);
      }
    }
    let r = docker.run(['network', 'create', RED]);
    if (r.codigo !== 0) throw new Error(`No se pudo crear la red: ${r.error}`);

    // La API, SIN publicar puertos al host. Se monta el repo en solo lectura (node_modules incluido)
    r = docker.run([
      'run', '-d', '--name', API, '--network', RED, '--network-alias', 'api',
      '--read-only', '--tmpfs', '/tmp', '--memory=512m', '--cap-drop=ALL', '--security-opt=no-new-privileges',
      '-e', 'API_HOST=0.0.0.0', '-e', 'ALLOWED_ORIGINS=http://localhost:4200', '-e', 'TASKLIST_DB=/tmp/db.json',
      '-e', 'RATE_LIMIT_MAX=1000000',
      '-v', `${RAIZ}:/app:ro`, '-w', '/app', IMG_API,
      'sh', '-c', 'node scripts/auditoria/auth-falso.mjs & exec node api/server.mjs --demo',
    ], { env: { ...process.env, MSYS_NO_PATHCONV: '1' } });
    if (r.codigo !== 0) throw new Error(`No arrancó la API: ${r.error}`);
    await esperar(() => docker.run(['exec', API, 'wget', '-qO-', 'http://127.0.0.1:3000/api/health']).salida.includes('"ok":true'), {
      timeoutMs: 60_000,
      etiqueta: 'la API en su contenedor',
    });
    console.log('API en contenedor lista (sin puertos publicados). Comprobando firebase-admin con el token de demostración...');
    const prueba = docker.run(['exec', API, 'wget', '-qO-', '--header', `Authorization: Bearer ${tokenDemo()}`, 'http://127.0.0.1:3000/api/tasks']);
    if (!prueba.salida.includes('"tasks"')) throw new Error(`firebase-admin no verificó el token de demostración: ${prueba.salida || prueba.error}`);
    console.log('firebase-admin carga en Linux y verifica el token de demostración.');

    for (const e of ESCANEOS.filter((x) => !solo || solo.includes(x.id))) {
      const informe = `${e.id}`;
      const entorno = e.token ? ['-e', `ZAP_TOKEN=${tokenDemo()}`, '-e', 'ZAP_MAX_MIN=5'] : [];
      const base = ['run', '--rm', '--name', `tasklist-zap-${e.id}`, '--network', RED, '--memory=2g', ...entorno, '-v', `${salida}:/zap/wrk:rw`, IMG_ZAP];
      const comun = ['-r', `${informe}.html`, '-J', `${informe}.json`, '-I'];
      let cmd;
      if (e.tipo === 'baseline') cmd = ['zap-baseline.py', '-t', e.url, '-m', '1', ...comun];
      else if (e.tipo === 'full') cmd = ['zap-full-scan.py', '-t', e.url, '-m', String(minutos), ...comun];
      else cmd = ['zap-api-scan.py', '-t', e.url, '-f', 'openapi', '-O', 'http://api:3000', ...comun];
      if (e.tipo !== 'baseline') cmd.push('--hook', '/zap/wrk/zap-hook.py');
      console.log(`\n=== ${e.titulo} ===`);
      const t0 = Date.now();
      const res = docker.run([...base, ...cmd], { timeout: 20 * 60_000, env: { ...process.env, MSYS_NO_PATHCONV: '1' } });
      // ZAP devuelve 0 (sin alertas), 1 (fallos) o 2 (avisos): todo ≤ 2 es un escaneo completado
      const ok = res.codigo >= 0 && res.codigo <= 2 && existsSync(join(salida, `${informe}.json`));
      writeFileSync(join(salida, `${informe}.log`), res.salida + res.error);
      resultados.push({ ...e, codigo: res.codigo, ok, segundos: Math.round((Date.now() - t0) / 1000) });
      console.log(`Código de salida ${res.codigo}, ${resultados.at(-1).segundos} s${ok ? '' : ' (FALLO)'}`);
      if (!ok) console.log((res.salida + res.error).slice(-800));
      else console.log(res.salida.split(/\r?\n/).filter((l) => /^(WARN-NEW|FAIL-NEW|PASS|FAIL-INPROG|WARN-INPROG)/.test(l) && !l.startsWith('PASS')).slice(0, 8).join('\n'));
    }
    const logs = docker.run(['logs', API]);
    const lineas = (logs.salida + logs.error).split(/\r?\n/).filter((l) => /→/.test(l));
    const porEstado = {};
    for (const l of lineas) {
      const m = /→ (\d{3})/.exec(l);
      if (m) porEstado[m[1]] = (porEstado[m[1]] ?? 0) + 1;
    }
    writeFileSync(join(salida, 'escaneos.json'), JSON.stringify({ resultados, peticionesPorEstado: solo ? { ...previos.peticionesPorEstado, [`solo ${solo.join('+')}`]: porEstado } : porEstado, totalPeticiones: lineas.length }, null, 2));
  } finally {
    limpiar();
    console.log('Contenedores y red eliminados.');
  }
}

// --------------------------------------------------------------------------- Resumen
const RIESGOS = ['High', 'Medium', 'Low', 'Informational'];
const ES = { High: 'Alto', Medium: 'Medio', Low: 'Bajo', Informational: 'Informativo' };
const limpiarHtml = (t) => String(t ?? '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();

// Valoración de las alertas conocidas (nombre → [origen, corrección]); lo no listado sale como "A REVISAR A MANO"
const VALORACION = [
  [/Cross-Origin-Resource-Policy/i, 'Real (bajo)', 'Añadir `Cross-Origin-Resource-Policy: same-origin` a SECURITY_HEADERS de `api/server.mjs` (no rompe CORS: la app usa fetch con CORS, que no depende de esa cabecera).'],
  [/Strict-Transport-Security/i, 'Real (bajo), solo con dominio público', 'Añadir `Strict-Transport-Security: max-age=31536000; includeSubDomains` únicamente a las respuestas HTTPS cuando la API tenga un dominio con certificado válido. Con `localhost` y certificado propio no aporta.'],
  [/Non-Storable Content/i, 'Esperado (decisión de diseño)', 'La API responde `Cache-Control: no-store` a propósito para que nada con datos de usuario quede en cachés. No requiere acción.'],
  [/Re-examine Cache-control/i, 'Falso positivo', 'Ya envía `no-store`; ZAP pide además `no-cache, must-revalidate`, que no cambia nada con `no-store`. Opcional.'],
  [/Client Error response/i, 'Esperado', 'Son las respuestas 404, 412 y 422 que provoca el escáner con entradas inválidas: es la validación funcionando.'],
];

function leerAlertas(id) {
  const ruta = join(salida, `${id}.json`);
  if (!existsSync(ruta)) return null;
  const j = JSON.parse(readFileSync(ruta, 'utf8'));
  return (j.site ?? []).flatMap((s) => (s.alerts ?? []).map((a) => ({ ...a, sitio: s['@name'] })));
}

function generarResumen() {
  const meta = existsSync(join(salida, 'escaneos.json')) ? JSON.parse(readFileSync(join(salida, 'escaneos.json'), 'utf8')) : { resultados: [] };
  const por = (id) => meta.resultados.find((r) => r.id === id);
  const todas = new Map();
  const filasEscaneo = [];
  for (const e of ESCANEOS) {
    const alertas = leerAlertas(e.id);
    if (!alertas) {
      filasEscaneo.push(`| ${e.titulo} | no ejecutado | | | | |`);
      continue;
    }
    const n = Object.fromEntries(RIESGOS.map((r) => [r, alertas.filter((a) => a.riskdesc.startsWith(r)).length]));
    filasEscaneo.push(`| ${e.titulo} | ${por(e.id)?.segundos ?? '?'} s | ${n.High} | ${n.Medium} | ${n.Low} | ${n.Informational} |`);
    for (const a of alertas) {
      const clave = `${a.name}`;
      const previo = todas.get(clave) ?? { ...a, escaneos: [], instancias: 0 };
      previo.escaneos.push(e.id);
      previo.instancias += Number(a.count ?? a.instances?.length ?? 0);
      todas.set(clave, previo);
    }
  }
  const lista = [...todas.values()].sort((a, b) => Number(b.riskcode) - Number(a.riskcode));
  const val = (nombre) => VALORACION.find(([re]) => re.test(nombre));
  return `# OWASP ZAP (escaneo de la API)

Generado por \`npm run audit:zap\` (\`scripts/auditoria/zap.mjs\`) el ${fechaHoy()}. Imagen \`${IMG_ZAP}\`. La API se levantó en un contenedor \`${IMG_API}\` dentro de una red Docker propia, **sin publicar puertos al host** y con el código montado en solo lectura. Informes completos (HTML y JSON) en \`auditoria-salida/zap/\` (fuera de git). Contenedores y red borrados al terminar.

Notas del montaje:

- \`firebase-admin\` carga sin problemas en Linux (no usa módulos nativos). En modo \`--demo\` consulta al emulador de Auth que el usuario del token existe; dentro del contenedor lo responde un sustituto mínimo (\`auth-falso.mjs\`), solo para ese contenedor aislado.
- Los escaneos activos llevan una cabecera \`Authorization\` con un token de demostración sin firma, para llegar a \`GET/PUT/DELETE /api/tasks\` y no quedarse en el 401.
- \`RATE_LIMIT_MAX\` va muy alto en este contenedor para que el limitador (429) no oculte las respuestas reales; el limitador se prueba en \`pentest-api.md\`.
${meta.totalPeticiones ? `- Peticiones que recibió la API durante los escaneos: **${meta.totalPeticiones}** (por estado: ${Object.entries(meta.peticionesPorEstado).map(([k, v]) => `${k}: ${v}`).join(', ')}).` : ''}

## Escaneos ejecutados

| Escaneo | Duración | Alto | Medio | Bajo | Informativo |
|---|---|---|---|---|---|
${filasEscaneo.join('\n')}

## Alertas distintas (${lista.length})

| Riesgo | Alerta | Escaneos | Instancias | ¿Real? | Corrección propuesta |
|---|---|---|---|---|---|
${lista.map((a) => { const v = val(a.name); return `| ${ES[a.riskdesc.split(' ')[0]] ?? a.riskdesc} | ${celda(a.name)} | ${a.escaneos.length} | ${a.instancias} | ${celda(v?.[1] ?? 'A REVISAR A MANO')} | ${celda(v?.[2] ?? limpiarHtml(a.solution).slice(0, 220))} |`; }).join('\n') || '| - | Sin alertas | | | | |'}
`;
}

if (!args['solo-informe']) await ejecutarEscaneos();
escribir(join(DOCS, 'zap.md'), generarResumen());
console.log('Resumen en docs/u3/auditoria/zap.md');
