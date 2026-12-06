// TaskList API · servidor mínimo de sincronización (Node.js 20+; la única dependencia es firebase-admin).
//
//   npm run api            → http://localhost:3000/api  (+ https://localhost:3443/api si hay certificado: npm run certs)
//
//   GET  /api/health       → { ok: true }
//   GET  /api/tasks        → { tasks, deleted, version }        (requiere credenciales)
//   PUT  /api/tasks        → { version }  body: { tasks, deleted } + If-Match: "<versión>"
//   DELETE /api/tasks      → 204: borra todos los datos del usuario del token (eliminar cuenta)
//
// Credenciales: Authorization: Bearer <ID token de Firebase Auth>. firebase-admin comprueba la firma,
// el proyecto (aud/iss) y la caducidad. Los datos se guardan por el uid del token: no hay registro de
// usuarios ni "primer contacto", así que nadie puede apropiarse del usuario de otro. Un uid verificado
// sin datos parte con la lista vacía.
// No se comprueba la revocación del token (checkRevoked): exigiría una cuenta de servicio con secretos
// en el servidor. A cambio, un token robado sirve hasta que caduca (1 hora).
// Sin configuración real de Firebase (.env) solo acepta tokens del emulador (sin firma): es solo para desarrollo.
import { createPrivateKey, X509Certificate } from 'node:crypto';
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { existsSync, readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { createServer as createHttpsServer } from 'node:https';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { resolverConfig } from '../scripts/generar-config-firebase.mjs';

const DEFAULT_DB = fileURLToPath(new URL('./data/db.json', import.meta.url));
const DEFAULT_ORIGINS = [
  'http://localhost:4200', // ng serve
  'http://localhost:8100', // ionic serve
  'https://localhost', // Capacitor Android
  'http://localhost',
  'capacitor://localhost', // Capacitor iOS
];

const LIMITS = { title: 60, description: 200, weather: 40, tasks: 500, deleted: 1000, body: 256 * 1024 };
const UID = /^[A-Za-z0-9_-]{1,128}$/; // los uid de Firebase son alfanuméricos; se rechaza todo lo demás
const BEARER = /^Bearer (\S{1,4096})$/;
const DB_VERSION = 2;
const DEMO_PROJECT = 'demo-tasklist';
const EMULATOR_HOST = '127.0.0.1:9099';
const AUTH_ERROR = 'Credenciales faltantes o inválidas.';
const ACCOUNT_DELETED = 'Esta cuenta fue eliminada.';
// Un ID token emitido antes de borrar la cuenta sigue siendo válido hasta 1 h y no se puede renovar tras deleteUser:
// la lápida se conserva 2 h para cubrir ese margen con holgura.
const TOMBSTONE_MS = 2 * 60 * 60 * 1000;
// Caracteres de control salvo \t, \n y \r (no los produce la app, pero no se rechazan por si llegan de otro cliente)
const CONTROL_CHARS = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/;

const SECURITY_HEADERS = {
  'Content-Type': 'application/json; charset=utf-8',
  'Cache-Control': 'no-store',
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'no-referrer',
  'Content-Security-Policy': "default-src 'none'; frame-ancestors 'none'",
  'Cross-Origin-Resource-Policy': 'same-origin',
  // Sin Strict-Transport-Security (HSTS) a propósito: la API no tiene dominio público (solo loopback y un
  // certificado local autofirmado). HSTS sobre localhost o un certificado de desarrollo solo daría problemas
  // al navegador y no protege nada aquí. Si algún día se publica con dominio y certificado real, añadirlo.
};

class HttpError extends Error {
  constructor(status, message, extra = {}) {
    super(message);
    this.status = status;
    this.extra = extra;
  }
}

/** El token no es válido (mal formado, firma incorrecta, de otro proyecto o caducado): se responde 401 */
export class InvalidTokenError extends Error {}

const isNumber = (value) => typeof value === 'number' && Number.isFinite(value);
const isDate = (value) => typeof value === 'string' && value.length <= 40 && !Number.isNaN(Date.parse(value));

/** Valida una tarea y devuelve sólo los campos conocidos (las fotos y campos extra se descartan) */
export function sanitizeTask(task) {
  if (typeof task !== 'object' || task === null || Array.isArray(task)) return null;
  const { id, title, description, createdAt, updatedAt, location, weather, externalId } = task;
  if (!isNumber(id) || typeof title !== 'string' || typeof description !== 'string') return null;
  if (!title.trim() || title.length > LIMITS.title || description.length > LIMITS.description) return null;
  // Se rechaza (no se limpia): la app nunca los genera, y así no se guarda nada distinto de lo enviado
  if (CONTROL_CHARS.test(title) || CONTROL_CHARS.test(description)) return null;
  if (!isDate(createdAt) || (updatedAt !== undefined && !isDate(updatedAt))) return null;

  const clean = { id, title, description, createdAt, updatedAt: updatedAt ?? createdAt };
  if (location !== undefined) {
    const { latitude, longitude, accuracy } = location ?? {};
    const valid =
      isNumber(latitude) &&
      isNumber(longitude) &&
      isNumber(accuracy) &&
      Math.abs(latitude) <= 90 &&
      Math.abs(longitude) <= 180 &&
      accuracy >= 0;
    if (!valid) return null;
    clean.location = { latitude, longitude, accuracy };
  }
  if (weather !== undefined) {
    const { temperature, code, description: text } = weather ?? {};
    if (!isNumber(temperature) || !Number.isInteger(code) || typeof text !== 'string' || text.length > LIMITS.weather)
      return null;
    if (CONTROL_CHARS.test(text)) return null;
    clean.weather = { temperature, code, description: text };
  }
  if (externalId !== undefined) {
    if (!isNumber(externalId)) return null;
    clean.externalId = externalId;
  }
  return clean;
}

/** Comienzos del mensaje con que firebase-admin informa de un fallo de red (claves públicas / petición) */
const PREFIJOS_RED = ['Error fetching public keys', 'Error while making request'];

/**
 * Clasifica un error de verifyIdToken: 'red' (no se pudo contactar con Google: 503), 'token' (el token
 * no vale: 401) u 'otro' (503). firebase-admin mapea los fallos de red también a auth/argument-error, y su
 * mensaje puede incluir datos del token (aud, iss) que controla el atacante: por eso solo se mira cómo
 * EMPIEZA el mensaje, nunca si lo contiene.
 */
export function clasificarErrorVerificador(error) {
  const mensaje = typeof error?.message === 'string' ? error.message : '';
  if (PREFIJOS_RED.some((prefijo) => mensaje.startsWith(prefijo))) return 'red';
  if (typeof error?.code === 'string' && error.code.startsWith('auth/')) return 'token';
  return 'otro';
}

/** Texto seguro para el log: solo el code (JSON.stringify escapa saltos de línea), recortado */
function describirParaLog(error) {
  const code = typeof error?.code === 'string' ? error.code : (error?.name ?? 'Error');
  return JSON.stringify(String(code).slice(0, 120));
}

/**
 * Verificador por defecto: firebase-admin (carga perezosa, solo si llega un token). Devuelve { uid }.
 * Los tokens inválidos o caducados se convierten en InvalidTokenError (401); cualquier otro fallo,
 * como no poder descargar las claves públicas de Google, se propaga tal cual (503).
 */
export function createFirebaseVerifier(projectId) {
  let auth = null;
  async function authFor() {
    if (!projectId) throw new Error('Falta FIREBASE_PROJECT_ID: la API no sabe contra qué proyecto verificar.');
    if (!auth) {
      const { getApps, initializeApp } = await import('firebase-admin/app');
      const { getAuth } = await import('firebase-admin/auth');
      const name = `tasklist-api-${projectId}`;
      const app = getApps().find((candidate) => candidate.name === name) ?? initializeApp({ projectId }, name);
      auth = getAuth(app);
    }
    return auth;
  }
  return async (token) => {
    const service = await authFor();
    try {
      // Sin checkRevoked: comprobarlo exigiría una cuenta de servicio (un secreto) en el servidor
      const { uid } = await service.verifyIdToken(token);
      return { uid };
    } catch (error) {
      if (clasificarErrorVerificador(error) === 'token') throw new InvalidTokenError('Token no válido.');
      throw error;
    }
  };
}

/**
 * Crea el manejador de peticiones (base de datos, limitador, CORS...). Quien lo use en varios
 * servidores (HTTP y HTTPS) comparte exactamente el mismo estado.
 */
export function createApiHandler({
  dbPath = process.env.TASKLIST_DB ?? DEFAULT_DB,
  origins = (process.env.ALLOWED_ORIGINS ?? DEFAULT_ORIGINS.join(',')).split(','),
  rateLimit = { windowMs: 60_000, max: Number(process.env.RATE_LIMIT_MAX ?? 120) },
  log = (line) => console.log(line),
  verifyToken = createFirebaseVerifier(process.env.FIREBASE_PROJECT_ID),
  now = () => Date.now(),
  tombstoneMs = TOMBSTONE_MS,
} = {}) {
  const allowedOrigins = new Set(origins);
  const hits = new Map();
  let db = null;
  let writing = Promise.resolve();

  async function database() {
    if (!db) {
      try {
        const saved = JSON.parse(await readFile(dbPath, 'utf8'));
        if (saved?.version === DB_VERSION && typeof saved.data === 'object' && saved.data !== null) {
          // Map y no un objeto: un uid como "__proto__" cumple la expresión y no debe tocar el prototipo
          // deletedUids puede faltar (archivos anteriores a las lápidas): se toma como vacío
          const tombstones = Object.entries(
            typeof saved.deletedUids === 'object' && saved.deletedUids !== null ? saved.deletedUids : {},
          ).filter(([, date]) => typeof date === 'string');
          db = { data: new Map(Object.entries(saved.data)), deletedUids: new Map(tombstones) };
        } else {
          log('AVISO: la base de datos tiene el esquema antiguo (usuarios con llave); se descarta y se empieza vacía.');
          db = { data: new Map(), deletedUids: new Map() };
        }
      } catch (error) {
        if (error.code !== 'ENOENT') throw error;
        db = { data: new Map(), deletedUids: new Map() };
      }
    }
    return db;
  }

  /** ¿La lápida del uid sigue vigente? Una caducada (o con fecha ilegible) se elimina y el uid vuelve a ser nuevo. */
  function isTombstoned(store, uid) {
    const date = store.deletedUids.get(uid);
    if (date === undefined) return false;
    const age = now() - Date.parse(date);
    if (age < tombstoneMs) return true;
    store.deletedUids.delete(uid);
    return false;
  }

  /** Escritura atómica: archivo temporal + rename (un corte de luz no deja el JSON a medias) */
  function persist() {
    // Limpieza de lápidas caducadas, de forma síncrona antes de encolar la escritura
    for (const [uid, date] of db.deletedUids) {
      if (!(now() - Date.parse(date) < tombstoneMs)) db.deletedUids.delete(uid);
    }
    writing = writing.then(async () => {
      await mkdir(dirname(resolve(dbPath)), { recursive: true });
      const tmp = `${dbPath}.tmp`;
      const snapshot = {
        version: DB_VERSION,
        data: Object.fromEntries(db.data),
        deletedUids: Object.fromEntries(db.deletedUids),
      };
      await writeFile(tmp, JSON.stringify(snapshot, null, 2));
      await rename(tmp, dbPath);
    });
    return writing;
  }

  function checkRateLimit(request) {
    const ip = request.socket.remoteAddress ?? 'desconocida';
    const now = Date.now();
    const entry = hits.get(ip);
    if (!entry || now - entry.start > rateLimit.windowMs) {
      hits.set(ip, { start: now, count: 1 });
      return;
    }
    entry.count++;
    if (entry.count > rateLimit.max) {
      const retryAfter = Math.ceil((entry.start + rateLimit.windowMs - now) / 1000);
      throw new HttpError(429, 'Demasiadas solicitudes. Intenta en un momento.', { retryAfter });
    }
  }

  /** Verifica el ID token de Firebase y devuelve el uid. 401 si no es válido; 503 si no se puede verificar. */
  async function authenticate(request) {
    const match = BEARER.exec(request.headers.authorization ?? '');
    if (!match) throw new HttpError(401, AUTH_ERROR);
    let uid;
    try {
      ({ uid } = await verifyToken(match[1]));
    } catch (error) {
      if (error instanceof InvalidTokenError) throw new HttpError(401, AUTH_ERROR);
      // Nunca se registra el token ni el mensaje en bruto (puede llevar saltos de línea del atacante): solo el code
      log(`Verificador de tokens no disponible: ${describirParaLog(error)}`);
      throw new HttpError(503, 'No se pudo verificar la sesión. Intenta de nuevo en un momento.');
    }
    if (typeof uid !== 'string' || !UID.test(uid)) throw new HttpError(401, AUTH_ERROR);
    return uid;
  }

  const emptyData = () => ({ tasks: [], deleted: [], version: 0, updatedAt: null });

  async function readJson(request) {
    if (!(request.headers['content-type'] ?? '').startsWith('application/json')) {
      throw new HttpError(415, 'El cuerpo debe ser JSON.');
    }
    const chunks = [];
    let size = 0;
    for await (const chunk of request) {
      size += chunk.length;
      if (size > LIMITS.body) throw new HttpError(413, 'El cuerpo es demasiado grande.');
      chunks.push(chunk);
    }
    try {
      return JSON.parse(Buffer.concat(chunks).toString('utf8'));
    } catch {
      throw new HttpError(400, 'JSON inválido.');
    }
  }

  async function putTasks(request, user) {
    const store = await database();
    const ifMatch = request.headers['if-match'];
    if (!ifMatch) {
      throw new HttpError(428, 'Falta el encabezado If-Match con la versión leída.');
    }
    const body = await readJson(request);
    if (typeof body !== 'object' || body === null || !Array.isArray(body.tasks) || body.tasks.length > LIMITS.tasks) {
      throw new HttpError(422, `Se espera { tasks: [...] } con máximo ${LIMITS.tasks} tareas.`);
    }
    const tasks = [];
    const ids = new Set();
    for (const [index, raw] of body.tasks.entries()) {
      const task = sanitizeTask(raw);
      if (!task || ids.has(task.id)) {
        throw new HttpError(422, `La tarea en la posición ${index} no es válida.`);
      }
      ids.add(task.id);
      tasks.push(task);
    }
    const sentDeleted = Array.isArray(body.deleted) ? body.deleted.filter(isNumber) : [];

    // Sección crítica: desde aquí hasta el set NO puede haber ningún await. Lápida, versión y escritura se
    // resuelven de una vez, así que dos PUT con la misma versión o un DELETE intercalado no se pisan.
    if (isTombstoned(store, user)) throw new HttpError(410, ACCOUNT_DELETED);
    const current = store.data.get(user) ?? emptyData();
    // Control de concurrencia optimista: si otro dispositivo escribió antes, 412
    if (ifMatch.replaceAll('"', '') !== String(current.version)) {
      throw new HttpError(412, 'Los datos cambiaron: vuelve a leer antes de escribir.', { version: current.version });
    }
    const deleted = [...new Set([...current.deleted, ...sentDeleted])]
      .filter((id) => !ids.has(id))
      .slice(-LIMITS.deleted);

    const next = { tasks, deleted, version: current.version + 1, updatedAt: new Date().toISOString() };
    store.data.set(user, next);
    await persist(); // fuera de la sección crítica: ya no se lee estado
    return { version: next.version };
  }

  async function route(request, response) {
    const { pathname } = new URL(request.url ?? '/', 'http://localhost');
    if (pathname === '/api/health' && request.method === 'GET') {
      return [200, { ok: true }];
    }
    if (pathname !== '/api/tasks') {
      throw new HttpError(404, 'No encontrado.');
    }
    if (request.method !== 'GET' && request.method !== 'PUT' && request.method !== 'DELETE') {
      throw new HttpError(405, 'Método no permitido.', { allow: 'GET, PUT, DELETE' });
    }
    const user = await authenticate(request);
    if (request.method === 'DELETE') {
      // Elimina SOLO los datos del uid del token (nunca se lee un uid del cuerpo ni de la URL). Es idempotente.
      // Deja una lápida: un token aún válido de otro dispositivo no podrá recrear los datos con un PUT.
      const store = await database();
      if (isTombstoned(store, user)) throw new HttpError(410, ACCOUNT_DELETED);
      store.data.delete(user);
      store.deletedUids.set(user, new Date(now()).toISOString());
      await persist();
      return [204, null];
    }
    if (request.method === 'GET') {
      const store = await database();
      if (isTombstoned(store, user)) throw new HttpError(410, ACCOUNT_DELETED);
      const { tasks, deleted, version } = store.data.get(user) ?? emptyData();
      response.setHeader('ETag', `"${version}"`);
      return [200, { tasks, deleted, version }];
    }
    return [200, await putTasks(request, user)];
  }

  return async (request, response) => {
    const started = Date.now();
    for (const [name, value] of Object.entries(SECURITY_HEADERS)) {
      response.setHeader(name, value);
    }
    // CORS: sólo los orígenes de la app (no "*")
    const origin = request.headers.origin;
    if (origin && allowedOrigins.has(origin)) {
      response.setHeader('Access-Control-Allow-Origin', origin);
      response.setHeader('Vary', 'Origin');
      response.setHeader('Access-Control-Allow-Methods', 'GET, PUT, DELETE, OPTIONS');
      response.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type, If-Match');
      response.setHeader('Access-Control-Expose-Headers', 'ETag');
      response.setHeader('Access-Control-Max-Age', '600');
    }

    let status = 500;
    let payload = { error: 'Error interno del servidor.' };
    try {
      if (request.method === 'OPTIONS') {
        status = 204;
        payload = null;
      } else {
        checkRateLimit(request);
        [status, payload] = await route(request, response);
      }
    } catch (error) {
      if (error instanceof HttpError) {
        status = error.status;
        payload = { error: error.message };
        if (error.extra.version !== undefined) payload.version = error.extra.version;
        if (error.extra.allow !== undefined) response.setHeader('Allow', error.extra.allow);
        if (error.extra.retryAfter !== undefined) response.setHeader('Retry-After', String(error.extra.retryAfter));
      } else {
        // El detalle del error queda en el log del servidor, nunca en la respuesta
        log(`Error inesperado: ${error?.stack ?? error}`);
      }
    }
    response.statusCode = status;
    response.end(payload === null ? undefined : JSON.stringify(payload));
    // Log sin datos sensibles: ni tokens ni contenido de las tareas
    log(`${request.method} ${request.url} → ${status} (${Date.now() - started} ms)`);
  };
}

/** Crea el servidor HTTP (sin escuchar). Las pruebas lo levantan en un puerto libre con su propia base de datos. */
export function createApiServer(options) {
  return createServer(createApiHandler(options));
}

/** Servidor HTTPS (TLS 1.2 como mínimo) con un manejador ya creado, para compartir estado con el HTTP */
export function createApiHttpsServer(handler, { cert, key }) {
  return createHttpsServer({ cert, key, minVersion: 'TLSv1.2' }, handler);
}

/** Certificado y clave: ¿existen, se pueden leer, coinciden entre sí y siguen vigentes? Devuelve { cert, key } o { problema }. */
export function cargarTls(certPath, keyPath) {
  if (!existsSync(certPath) || !existsSync(keyPath)) {
    return { problema: `no hay certificado TLS (${certPath})` };
  }
  try {
    const cert = readFileSync(certPath);
    const key = readFileSync(keyPath);
    const x509 = new X509Certificate(cert);
    if (new Date(x509.validTo) <= new Date()) return { problema: `el certificado caducó el ${x509.validTo}` };
    if (!x509.checkPrivateKey(createPrivateKey(key)))
      return { problema: 'la clave privada no corresponde al certificado' };
    return { cert, key };
  } catch (error) {
    return { problema: `no se pudo leer el certificado o la clave (${error.message})` };
  }
}

/** Mensaje claro para los errores típicos al escuchar en un puerto */
function describirError(nombre, port, host, error) {
  if (error.code === 'EADDRINUSE') return `${nombre}: el puerto ${port} está ocupado (¿ya hay otra API en marcha?).`;
  if (error.code === 'EACCES') return `${nombre}: sin permiso para usar el puerto ${port} en ${host}.`;
  return `${nombre}: ${error.message}`;
}

/**
 * Decide contra qué proyecto de Firebase se verifican los tokens, con la misma regla que la app
 * (resolverConfig). No toca el entorno: devuelve { projectId, emulatorHost, dbPath, avisos } o { error }.
 *   - Configuración real completa (y FIREBASE_USE_EMULATOR distinto de true): proyecto real, con firma.
 *   - Sin NINGUNA variable: proyecto "demo-tasklist" y emulador de Auth (tokens sin firma, solo desarrollo).
 *   - Configuración incompleta (faltan algunas): error. Ante un fallo de configuración la API se cierra, no se abre.
 *   - Emulador solo con un projectId "demo-*": con un proyecto real firebase-admin aceptaría tokens sin firma.
 * Cada proyecto tiene su base de datos (api/data/db.<projectId>.json); TASKLIST_DB fuerza otra ruta.
 */
export function configurarFirebase(env) {
  const { config, error } = resolverConfig(env, false);
  if (error) return { error };
  const avisos = [];
  const claves = ['FIREBASE_API_KEY', 'FIREBASE_AUTH_DOMAIN', 'FIREBASE_PROJECT_ID', 'FIREBASE_APP_ID'];
  const faltan = claves.filter((clave) => !(env[clave] ?? '').trim());
  if (faltan.length > 0 && faltan.length < claves.length) {
    return {
      error:
        `Configuración de Firebase incompleta (faltan ${faltan.join(', ')}). Rellena todas las variables ` +
        '(ver .env.example) o quita todas para usar el modo de demostración.',
    };
  }
  const projectId = config.projectId ?? DEMO_PROJECT;
  if (!/^[a-z0-9][a-z0-9-]{0,62}$/.test(projectId)) {
    return { error: 'FIREBASE_PROJECT_ID no tiene un formato válido (minúsculas, números y guiones).' };
  }
  const dbPath = env.TASKLIST_DB || fileURLToPath(new URL(`./data/db.${projectId}.json`, import.meta.url));
  if (config.useEmulator && !projectId.startsWith('demo-')) {
    return {
      error:
        `FIREBASE_USE_EMULATOR=true no se permite con el proyecto real "${projectId}": firebase-admin aceptaría ` +
        'tokens sin firma de ese proyecto y cualquiera podría suplantar a sus usuarios. Usa un proyecto "demo-*" ' +
        'o pon FIREBASE_USE_EMULATOR=false.',
    };
  }
  if (!config.useEmulator) {
    if (env.FIREBASE_AUTH_EMULATOR_HOST) {
      return {
        error:
          'FIREBASE_AUTH_EMULATOR_HOST está definida pero hay un proyecto real configurado: firebase-admin aceptaría tokens ' +
          'sin firma. Quita esa variable o pon FIREBASE_USE_EMULATOR=true.',
      };
    }
    return { projectId, emulatorHost: null, dbPath, avisos };
  }
  avisos.push(
    'AVISO: MODO DESARROLLO. La API acepta tokens del emulador de Firebase Auth, SIN comprobar la firma: ' +
      'cualquiera podría fabricar uno. No usar fuera de tu equipo.',
  );
  return {
    projectId,
    emulatorHost: env.FIREBASE_AUTH_EMULATOR_HOST || EMULATOR_HOST,
    dbPath,
    avisos,
  };
}

/**
 * Entorno para `--demo`: copia sin ninguna variable FIREBASE_* (así configurarFirebase cae en demo-tasklist con el
 * emulador, igual que `generar-config-firebase.mjs --demo`). Conserva el resto (TASKLIST_DB, PORT...).
 * FIREBASE_AUTH_EMULATOR_HOST se descarta también: en --demo el emulador es siempre el 127.0.0.1:9099 por defecto.
 */
export function entornoDemo(env) {
  return Object.fromEntries(Object.entries(env).filter(([clave]) => !clave.startsWith('FIREBASE_')));
}

// Ejecutado directamente (npm run api): HTTP en PORT (3000) y, si hay certificado, HTTPS en API_HTTPS_PORT (3443).
// Solo escucha en loopback (API_HOST, por defecto 127.0.0.1): el emulador llega con "adb reverse" y
// ningún otro equipo de la red puede conectarse. No usar "localhost": Node escucha solo en la primera
// dirección que resuelve (en Windows suele ser ::1) y adb reverse podría no alcanzarla.
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  // --demo: ignora .env y cualquier FIREBASE_* del entorno y usa demo-tasklist + emulador (pruebas e2e web)
  const demo = process.argv.includes('--demo');
  // .env (fuera de git): no pisa las variables que ya estén en el entorno
  const envPath = fileURLToPath(new URL('../.env', import.meta.url));
  if (!demo && existsSync(envPath)) process.loadEnvFile(envPath);
  if (demo) {
    const limpio = entornoDemo(process.env);
    for (const clave of Object.keys(process.env)) {
      if (!(clave in limpio)) delete process.env[clave];
    }
  }
  const firebase = configurarFirebase(process.env);
  if (firebase.error) {
    console.error(`ERROR: ${firebase.error}`);
    process.exit(1);
  }
  process.env.FIREBASE_PROJECT_ID = firebase.projectId;
  if (firebase.emulatorHost) process.env.FIREBASE_AUTH_EMULATOR_HOST = firebase.emulatorHost;
  for (const aviso of firebase.avisos) console.warn(aviso);
  console.log(
    `Firebase: verificando tokens del proyecto ${firebase.projectId}${firebase.emulatorHost ? ` (emulador en ${firebase.emulatorHost})` : ''}`,
  );

  const port = Number(process.env.PORT ?? 3000);
  const httpsPort = Number(process.env.API_HTTPS_PORT ?? 3443);
  const host = process.env.API_HOST ?? '127.0.0.1';
  const certPath = resolve(
    process.env.API_TLS_CERT ?? fileURLToPath(new URL('../certs/api-local.crt', import.meta.url)),
  );
  const keyPath = resolve(process.env.API_TLS_KEY ?? fileURLToPath(new URL('../certs/api-local.key', import.meta.url)));

  // Una sola instancia del manejador: HTTP y HTTPS comparten base de datos y limitador
  const handler = createApiHandler({ dbPath: firebase.dbPath });
  const http = createServer(handler);
  http.on('error', (error) => {
    console.error(describirError('API HTTP', port, host, error));
    process.exitCode = 1;
  });
  http.listen(port, host, () => {
    console.log(`TaskList API (HTTP)  en http://localhost:${port}/api (escucha solo en ${host})`);
  });

  const tls = cargarTls(certPath, keyPath);
  if (tls.problema) {
    console.warn(
      `AVISO: sin HTTPS: ${tls.problema}. El APK de Android no podrá sincronizar. Ejecuta "npm run certs -- --forzar" si hace falta y reinicia la API.`,
    );
  } else {
    const https = createApiHttpsServer(handler, tls);
    // Un fallo del HTTPS no tumba el HTTP: se avisa y el HTTP sigue
    https.on('error', (error) => {
      console.error(describirError('API HTTPS', httpsPort, host, error));
    });
    https.listen(httpsPort, host, () => {
      console.log(`TaskList API (HTTPS) en https://localhost:${httpsPort}/api (escucha solo en ${host})`);
    });
  }
}
