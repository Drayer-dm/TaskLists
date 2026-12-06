// Pruebas de la API (node:test, incluido en Node): levantan el servidor real en
// un puerto libre con una base de datos temporal y le hacen peticiones HTTP.
//   npm run test:api
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { createServer as createHttpServer } from 'node:http';
import { request as httpsRequest } from 'node:https';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, describe, it } from 'node:test';

import { crearCertificado } from '../scripts/generar-certificados.mjs';
import {
  clasificarErrorVerificador,
  configurarFirebase,
  entornoDemo,
  createApiHandler,
  createApiHttpsServer,
  createApiServer,
  InvalidTokenError,
  sanitizeTask,
} from './server.mjs';

const APP_ORIGIN = 'http://localhost:4200';

/**
 * Verificador falso (no hay red ni Firebase): "uid:<uid>" es válido; "caducado" e "invalido" no lo son;
 * "caido" simula un fallo del verificador (p. ej. sin red para descargar las claves de Google).
 */
async function verifyToken(token) {
  if (token === 'caducado' || token === 'invalido') throw new InvalidTokenError('Token no válido.');
  if (token === 'caido') throw new Error('getaddrinfo ENOTFOUND www.googleapis.com');
  if (token.startsWith('uid:')) return { uid: token.slice(4) };
  throw new InvalidTokenError('Token no válido.');
}

let dir;
let dbPath;
let server;
let baseUrl;

async function start(options = {}) {
  const instance = createApiServer({ dbPath, log: () => undefined, verifyToken, ...options });
  await new Promise((done) => instance.listen(0, done));
  return { instance, url: `http://localhost:${instance.address().port}/api` };
}

function auth(uid) {
  return { Authorization: `Bearer uid:${uid}` };
}

function task(id, extra = {}) {
  const date = new Date('2026-11-18T12:00:00.000Z').toISOString();
  return { id, title: `Tarea ${id}`, description: 'desc', createdAt: date, updatedAt: date, ...extra };
}

async function put(uid, body, version, url = baseUrl) {
  return fetch(`${url}/tasks`, {
    method: 'PUT',
    headers: { ...auth(uid), 'Content-Type': 'application/json', 'If-Match': `"${version}"` },
    body: JSON.stringify(body),
  });
}

before(async () => {
  dir = await mkdtemp(join(tmpdir(), 'tasklist-api-'));
  dbPath = join(dir, 'db.json');
  ({ instance: server, url: baseUrl } = await start());
});

after(async () => {
  server.close();
  await rm(dir, { recursive: true, force: true });
});

describe('TaskList API', () => {
  it('GET /api/health responde ok', async () => {
    const response = await fetch(`${baseUrl}/health`);
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { ok: true });
  });

  it('rechaza (401) sin token, con token inválido o caducado, y con el mismo mensaje', async () => {
    const sinToken = await fetch(`${baseUrl}/tasks`);
    assert.equal(sinToken.status, 401);
    const esperado = await sinToken.json();
    for (const authorization of ['Bearer invalido', 'Bearer caducado', 'Bearer', 'Basic abc', 'Bearer a b']) {
      const response = await fetch(`${baseUrl}/tasks`, { headers: { Authorization: authorization } });
      assert.equal(response.status, 401, authorization);
      assert.deepEqual(await response.json(), esperado);
    }
    const put401 = await fetch(`${baseUrl}/tasks`, {
      method: 'PUT',
      headers: { Authorization: 'Bearer caducado', 'Content-Type': 'application/json', 'If-Match': '"0"' },
      body: JSON.stringify({ tasks: [] }),
    });
    assert.equal(put401.status, 401);
  });

  it('un fallo del verificador responde 503 genérico (no 401) y no registra el token', async () => {
    const lines = [];
    const { instance, url } = await start({ log: (line) => lines.push(line) });
    try {
      const response = await fetch(`${url}/tasks`, { headers: { Authorization: 'Bearer caido' } });
      assert.equal(response.status, 503);
      const text = await response.text();
      assert.doesNotMatch(text, /googleapis|ENOTFOUND/);
    } finally {
      instance.close();
    }
    assert.ok(lines.some((line) => line.includes('503')));
    assert.ok(lines.every((line) => !line.includes('Bearer')));
  });

  it('un uid verificado sin datos parte con la lista vacía (versión 0), sin registrarlo', async () => {
    const response = await fetch(`${baseUrl}/tasks`, { headers: auth('nuevo') });
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('etag'), '"0"');
    assert.deepEqual(await response.json(), { tasks: [], deleted: [], version: 0 });
  });

  it('guarda las tareas (PUT) y las devuelve (GET) con la versión nueva', async () => {
    const saved = await put('ana', { tasks: [task(1), task(2)], deleted: [] }, 0);
    assert.equal(saved.status, 200);
    assert.deepEqual(await saved.json(), { version: 1 });

    const body = await (await fetch(`${baseUrl}/tasks`, { headers: auth('ana') })).json();
    assert.equal(body.version, 1);
    assert.deepEqual(
      body.tasks.map((t) => t.title),
      ['Tarea 1', 'Tarea 2'],
    );
  });

  it('dos uid distintos no ven los datos del otro', async () => {
    await put('usuario-a', { tasks: [task(10)] }, 0);
    const b = await (await fetch(`${baseUrl}/tasks`, { headers: auth('usuario-b') })).json();
    assert.deepEqual(b.tasks, []);
    const a = await (await fetch(`${baseUrl}/tasks`, { headers: auth('usuario-a') })).json();
    assert.equal(a.tasks[0].id, 10);
  });

  it('ignora X-TaskList-User: manda el uid del token', async () => {
    await put('dueno', { tasks: [task(20)] }, 0);
    const response = await fetch(`${baseUrl}/tasks`, { headers: { ...auth('intruso'), 'X-TaskList-User': 'dueno' } });
    assert.deepEqual((await response.json()).tasks, []);
  });

  it('rechaza (401) un uid con caracteres no válidos o demasiado largo', async () => {
    for (const uid of ['../etc', 'a b', 'a/b', 'ñandú', '<script>', 'x'.repeat(129), '']) {
      const response = await fetch(`${baseUrl}/tasks`, { headers: auth(uid) });
      assert.equal(response.status, 401, JSON.stringify(uid));
    }
  });

  it('un uid como "__proto__" se trata como un uid más, sin tocar el prototipo', async () => {
    assert.equal((await put('__proto__', { tasks: [task(1)] }, 0)).status, 200);
    const body = await (await fetch(`${baseUrl}/tasks`, { headers: auth('__proto__') })).json();
    assert.equal(body.tasks[0].id, 1);
    assert.deepEqual(await (await fetch(`${baseUrl}/tasks`, { headers: auth('otro-uid') })).json(), {
      tasks: [],
      deleted: [],
      version: 0,
    });
  });

  it('control de concurrencia: 428 sin If-Match y 412 si la versión es vieja', async () => {
    const noHeader = await fetch(`${baseUrl}/tasks`, {
      method: 'PUT',
      headers: { ...auth('concurrente'), 'Content-Type': 'application/json' },
      body: JSON.stringify({ tasks: [] }),
    });
    assert.equal(noHeader.status, 428);

    assert.equal((await put('concurrente', { tasks: [task(1)] }, 0)).status, 200);
    const stale = await put('concurrente', { tasks: [task(2)] }, 0);
    assert.equal(stale.status, 412);
    assert.equal((await stale.json()).version, 1);
  });

  it('valida cada tarea: 422 con datos inválidos', async () => {
    const invalid = [
      task(1, { title: '' }),
      task(1, { title: 'x'.repeat(61) }),
      task(1, { createdAt: 'ayer' }),
      task(1, { location: { latitude: 120, longitude: 0, accuracy: 5 } }),
      { ...task(1), id: 'uno' },
    ];
    for (const bad of invalid) {
      assert.equal((await put('validador', { tasks: [bad] }, 0)).status, 422, JSON.stringify(bad));
    }
    assert.equal((await put('validador', { tasks: [task(1), task(1)] }, 0)).status, 422, 'ids repetidos');
    assert.equal((await put('validador', { nada: true }, 0)).status, 422);
  });

  it('descarta campos desconocidos y fotos (no se guardan en el servidor)', () => {
    const clean = sanitizeTask(task(1, { photo: 'data:image/jpeg;base64,AAAA', admin: true }));
    assert.equal(clean.photo, undefined);
    assert.equal(clean.admin, undefined);
    assert.equal(clean.title, 'Tarea 1');
  });

  it('recuerda los ids borrados para informarlos a los otros dispositivos', async () => {
    await put('borrador', { tasks: [task(1), task(2)] }, 0);
    await put('borrador', { tasks: [task(2)], deleted: [1] }, 1);
    const body = await (await fetch(`${baseUrl}/tasks`, { headers: auth('borrador') })).json();
    assert.deepEqual(body.deleted, [1]);
    assert.deepEqual(
      body.tasks.map((t) => t.id),
      [2],
    );
  });

  it('413 si el cuerpo es demasiado grande y 415 si no es JSON', async () => {
    const big = await put('grande', { tasks: [], relleno: 'x'.repeat(300 * 1024) }, 0);
    assert.equal(big.status, 413);
    const text = await fetch(`${baseUrl}/tasks`, {
      method: 'PUT',
      headers: { ...auth('grande'), 'Content-Type': 'text/plain', 'If-Match': '"0"' },
      body: 'hola',
    });
    assert.equal(text.status, 415);
  });

  it('CORS: sólo responde al origen de la app y contesta el preflight', async () => {
    const allowed = await fetch(`${baseUrl}/health`, { headers: { Origin: APP_ORIGIN } });
    assert.equal(allowed.headers.get('access-control-allow-origin'), APP_ORIGIN);
    const other = await fetch(`${baseUrl}/health`, { headers: { Origin: 'https://sitio-malicioso.example' } });
    assert.equal(other.headers.get('access-control-allow-origin'), null);
    const preflight = await fetch(`${baseUrl}/tasks`, { method: 'OPTIONS', headers: { Origin: APP_ORIGIN } });
    assert.equal(preflight.status, 204);
    assert.match(preflight.headers.get('access-control-allow-headers'), /Authorization/);
  });

  it('CORS: el preflight anuncia DELETE entre los métodos permitidos', async () => {
    const preflight = await fetch(`${baseUrl}/tasks`, {
      method: 'OPTIONS',
      headers: { Origin: APP_ORIGIN, 'Access-Control-Request-Method': 'DELETE' },
    });
    assert.equal(preflight.status, 204);
    assert.match(preflight.headers.get('access-control-allow-methods'), /\bDELETE\b/);
    assert.notEqual(preflight.headers.get('access-control-allow-origin'), '*');
  });

  it('DELETE /api/tasks: 204, borra los datos del usuario y la base de datos en disco', async () => {
    await put('borrar-yo', { tasks: [task(1), task(2)], deleted: [5] }, 0);
    const response = await fetch(`${baseUrl}/tasks`, { method: 'DELETE', headers: auth('borrar-yo') });
    assert.equal(response.status, 204);
    assert.equal(await response.text(), '');

    assert.equal((await fetch(`${baseUrl}/tasks`, { headers: auth('borrar-yo') })).status, 410);
    const saved = JSON.parse(await readFile(dbPath, 'utf8'));
    assert.equal(Object.hasOwn(saved.data, 'borrar-yo'), false);
    assert.equal(typeof saved.deletedUids['borrar-yo'], 'string');
  });

  it('DELETE /api/tasks: sin token o con token inválido responde 401 y no borra nada', async () => {
    await put('conserva-sin-token', { tasks: [task(3)] }, 0);
    for (const headers of [{}, { Authorization: 'Bearer invalido' }, { Authorization: 'Bearer caducado' }]) {
      const response = await fetch(`${baseUrl}/tasks`, { method: 'DELETE', headers });
      assert.equal(response.status, 401);
    }
    const body = await (await fetch(`${baseUrl}/tasks`, { headers: auth('conserva-sin-token') })).json();
    assert.equal(body.tasks[0].id, 3);
  });

  it('DELETE /api/tasks: no afecta a otro usuario (ni con X-TaskList-User ni con ?uid=)', async () => {
    await put('victima', { tasks: [task(30)] }, 0);
    await put('atacante', { tasks: [task(31)] }, 0);
    const response = await fetch(`${baseUrl}/tasks?uid=victima`, {
      method: 'DELETE',
      headers: { ...auth('atacante'), 'X-TaskList-User': 'victima' },
    });
    assert.equal(response.status, 204);
    const victima = await (await fetch(`${baseUrl}/tasks`, { headers: auth('victima') })).json();
    assert.equal(victima.tasks[0].id, 30);
    assert.equal((await fetch(`${baseUrl}/tasks`, { headers: auth('atacante') })).status, 410);
  });

  it('DELETE /api/tasks: sin datos previos también responde 204 y cuenta para el límite de peticiones', async () => {
    assert.equal((await fetch(`${baseUrl}/tasks`, { method: 'DELETE', headers: auth('nunca-existio') })).status, 204);
    const { instance, url } = await start({ rateLimit: { windowMs: 60_000, max: 2 } });
    try {
      const statuses = [];
      for (let i = 0; i < 3; i++) {
        statuses.push((await fetch(`${url}/tasks`, { method: 'DELETE', headers: auth(`limite-${i}`) })).status);
      }
      assert.deepEqual(statuses, [204, 204, 429]);
    } finally {
      instance.close();
    }
  });

  it('tras DELETE, un PUT con el mismo token responde 410 y no recrea los datos', async () => {
    await put('lapida', { tasks: [task(1)] }, 0);
    assert.equal((await fetch(`${baseUrl}/tasks`, { method: 'DELETE', headers: auth('lapida') })).status, 204);
    const recreate = await put('lapida', { tasks: [task(2)] }, 0);
    assert.equal(recreate.status, 410);
    assert.deepEqual(await recreate.json(), { error: 'Esta cuenta fue eliminada.' });
    assert.equal((await fetch(`${baseUrl}/tasks`, { headers: auth('lapida') })).status, 410);
    assert.equal((await fetch(`${baseUrl}/tasks`, { method: 'DELETE', headers: auth('lapida') })).status, 410);
    const saved = JSON.parse(await readFile(dbPath, 'utf8'));
    assert.equal(Object.hasOwn(saved.data, 'lapida'), false);
    // otro uid sigue funcionando
    assert.equal((await put('sin-lapida', { tasks: [task(3)] }, 0)).status, 200);
    assert.equal((await fetch(`${baseUrl}/tasks`, { headers: auth('sin-lapida') })).status, 200);
  });

  it('la lápida sobrevive a un reinicio y una caducada se limpia al persistir', async () => {
    const lapidaPath = join(dir, 'lapidas.json');
    let reloj = Date.parse('2026-12-01T10:00:00.000Z');
    const options = { dbPath: lapidaPath, now: () => reloj };
    const first = await start(options);
    try {
      await put('caduca', { tasks: [task(1)] }, 0, first.url);
      await fetch(`${first.url}/tasks`, { method: 'DELETE', headers: auth('caduca') });
    } finally {
      first.instance.close();
    }
    reloj += 60 * 60 * 1000; // 1 h: sigue vigente tras reiniciar
    const second = await start(options);
    try {
      assert.equal((await fetch(`${second.url}/tasks`, { headers: auth('caduca') })).status, 410);
      reloj += 2 * 60 * 60 * 1000; // 3 h en total: caducada
      assert.equal((await put('otro', { tasks: [task(1)] }, 0, second.url)).status, 200); // persiste y limpia
      const saved = JSON.parse(await readFile(lapidaPath, 'utf8'));
      assert.deepEqual(saved.deletedUids, {});
      assert.deepEqual(await (await fetch(`${second.url}/tasks`, { headers: auth('caduca') })).json(), {
        tasks: [],
        deleted: [],
        version: 0,
      });
    } finally {
      second.instance.close();
    }
  });

  it('una base de datos sin deletedUids (esquema v2 anterior) se carga con lápidas vacías', async () => {
    const v2Path = join(dir, 'v2-sin-lapidas.json');
    await writeFile(
      v2Path,
      JSON.stringify({ version: 2, data: { ana: { tasks: [task(5)], deleted: [], version: 1 } } }),
    );
    const { instance, url } = await start({ dbPath: v2Path });
    try {
      const body = await (await fetch(`${url}/tasks`, { headers: auth('ana') })).json();
      assert.equal(body.tasks[0].id, 5);
    } finally {
      instance.close();
    }
  });

  it('dos PUT concurrentes con la misma versión: uno 200 y el otro 412', async () => {
    const results = await Promise.all([
      put('carrera', { tasks: [task(1)] }, 0),
      put('carrera', { tasks: [task(2)] }, 0),
    ]);
    assert.deepEqual(results.map((r) => r.status).sort(), [200, 412]);
    const body = await (await fetch(`${baseUrl}/tasks`, { headers: auth('carrera') })).json();
    assert.equal(body.version, 1);
  });

  it('un DELETE que llega mientras se lee el cuerpo del PUT no deja recrear los datos', async () => {
    await put('carrera-borrado', { tasks: [task(1)] }, 0);
    const { request: httpRequest } = await import('node:http');
    const port = new URL(baseUrl).port;
    const status = await new Promise((resolve, reject) => {
      const req = httpRequest(
        {
          port,
          path: '/api/tasks',
          method: 'PUT',
          headers: { ...auth('carrera-borrado'), 'Content-Type': 'application/json', 'If-Match': '"1"' },
        },
        (res) => {
          res.resume();
          res.on('end', () => resolve(res.statusCode));
        },
      );
      req.on('error', reject);
      req.write('{"tasks":[');
      // el DELETE se resuelve mientras el servidor aún espera el resto del cuerpo
      fetch(`${baseUrl}/tasks`, { method: 'DELETE', headers: auth('carrera-borrado') }).then((r) => {
        assert.equal(r.status, 204);
        req.end(`${JSON.stringify(task(9))}]}`);
      }, reject);
    });
    assert.equal(status, 410);
    const saved = JSON.parse(await readFile(dbPath, 'utf8'));
    assert.equal(Object.hasOwn(saved.data, 'carrera-borrado'), false);
  });

  it('rechaza (422) caracteres de control en title, description y weather.description, pero admite \\n y \\t', () => {
    for (const bad of ['\u0000', '\u0008', '\u000B', '\u000C', '\u001B', '\u007F']) {
      assert.equal(sanitizeTask(task(1, { title: `a${bad}b` })), null, `title ${bad.charCodeAt(0)}`);
      assert.equal(sanitizeTask(task(1, { description: `a${bad}b` })), null, `description ${bad.charCodeAt(0)}`);
      assert.equal(
        sanitizeTask(task(1, { weather: { temperature: 1, code: 0, description: `a${bad}` } })),
        null,
        `weather ${bad.charCodeAt(0)}`,
      );
    }
    assert.ok(sanitizeTask(task(1, { description: 'linea 1\nlinea\t2\r' })));
  });

  it('un PUT con caracteres de control responde 422', async () => {
    assert.equal((await put('control', { tasks: [task(1, { title: 'mal\u0000' })] }, 0)).status, 422);
  });

  it('405 incluye Allow y todas las respuestas llevan Cross-Origin-Resource-Policy', async () => {
    const response = await fetch(`${baseUrl}/tasks`, { method: 'POST', headers: auth('metodo') });
    assert.equal(response.status, 405);
    assert.equal(response.headers.get('allow'), 'GET, PUT, DELETE');
    for (const res of [response, await fetch(`${baseUrl}/health`), await fetch(`${baseUrl}/no-existe`)]) {
      assert.equal(res.headers.get('cross-origin-resource-policy'), 'same-origin');
    }
    assert.equal(response.headers.get('strict-transport-security'), null);
  });

  it('envía encabezados de seguridad y no expone detalles internos', async () => {
    const response = await fetch(`${baseUrl}/no-existe`);
    assert.equal(response.status, 404);
    assert.equal(response.headers.get('x-content-type-options'), 'nosniff');
    assert.equal(response.headers.get('cache-control'), 'no-store');
    assert.deepEqual(await response.json(), { error: 'No encontrado.' });
  });

  it('limita las solicitudes por IP (429 + Retry-After)', async () => {
    const { instance, url } = await start({ rateLimit: { windowMs: 60_000, max: 3 } });
    try {
      const statuses = [];
      for (let i = 0; i < 4; i++) {
        statuses.push((await fetch(`${url}/health`)).status);
      }
      assert.deepEqual(statuses, [200, 200, 200, 429]);
    } finally {
      instance.close();
    }
  });

  it('los datos quedan guardados en disco (sobreviven a un reinicio del servidor)', async () => {
    await put('persistente', { tasks: [task(7)] }, 0);
    const saved = JSON.parse(await readFile(dbPath, 'utf8'));
    assert.equal(saved.version, 2);
    assert.equal(saved.data.persistente.tasks[0].id, 7);
    assert.equal(saved.users, undefined);

    const { instance, url } = await start();
    try {
      const body = await (await fetch(`${url}/tasks`, { headers: auth('persistente') })).json();
      assert.equal(body.tasks[0].id, 7);
    } finally {
      instance.close();
    }
  });

  it('descarta con un aviso la base de datos con el esquema antiguo (usuarios con llave)', async () => {
    const oldPath = join(dir, 'antigua.json');
    await writeFile(
      oldPath,
      JSON.stringify({
        users: { ana: { keyHash: 'abc', createdAt: '2026-01-01T00:00:00.000Z' } },
        data: { ana: { tasks: [task(99)], deleted: [], version: 3, updatedAt: null } },
      }),
    );
    const lines = [];
    const { instance, url } = await start({ dbPath: oldPath, log: (line) => lines.push(line) });
    try {
      const body = await (await fetch(`${url}/tasks`, { headers: auth('ana') })).json();
      assert.deepEqual(body, { tasks: [], deleted: [], version: 0 });
      assert.ok(lines.some((line) => /esquema antiguo/.test(line)));
      assert.equal((await put('ana', { tasks: [task(1)] }, 0, url)).status, 200);
    } finally {
      instance.close();
    }
    const saved = JSON.parse(await readFile(oldPath, 'utf8'));
    assert.equal(saved.version, 2);
    assert.equal(saved.users, undefined);
  });
});

describe('configurarFirebase', () => {
  const real = {
    FIREBASE_API_KEY: 'k',
    FIREBASE_AUTH_DOMAIN: 'p.firebaseapp.com',
    FIREBASE_PROJECT_ID: 'mi-proyecto',
    FIREBASE_APP_ID: '1:1:web:1',
  };

  it('sin configuración usa demo-tasklist con el emulador y avisa', () => {
    const r = configurarFirebase({});
    assert.equal(r.projectId, 'demo-tasklist');
    assert.equal(r.emulatorHost, '127.0.0.1:9099');
    assert.match(r.avisos.join(' '), /SIN comprobar la firma/);
  });

  it('respeta FIREBASE_AUTH_EMULATOR_HOST si ya estaba definida', () => {
    assert.equal(configurarFirebase({ FIREBASE_AUTH_EMULATOR_HOST: '127.0.0.1:9199' }).emulatorHost, '127.0.0.1:9199');
  });

  it('con configuración real verifica contra su proyecto y sin emulador', () => {
    const r = configurarFirebase(real);
    assert.equal(r.projectId, 'mi-proyecto');
    assert.equal(r.emulatorHost, null);
    assert.deepEqual(r.avisos, []);
  });

  it('con proyecto real y FIREBASE_USE_EMULATOR=true se niega a arrancar', () => {
    const r = configurarFirebase({ ...real, FIREBASE_USE_EMULATOR: 'true' });
    // La regla compartida del generador (resolverConfig) lo rechaza primero; la de la API queda como segunda defensa
    assert.match(r.error, /FIREBASE_USE_EMULATOR=true solo vale con un proyecto de demostración/);
    assert.equal(r.projectId, undefined);
  });

  it('con un proyecto demo-* y FIREBASE_USE_EMULATOR=true usa el emulador', () => {
    const r = configurarFirebase({ ...real, FIREBASE_PROJECT_ID: 'demo-otro', FIREBASE_USE_EMULATOR: 'true' });
    assert.equal(r.projectId, 'demo-otro');
    assert.equal(r.emulatorHost, '127.0.0.1:9099');
  });

  it('rechaza un projectId con formato raro (no se usa para armar rutas)', () => {
    assert.match(configurarFirebase({ ...real, FIREBASE_PROJECT_ID: '../x' }).error, /formato/);
  });

  it('la base de datos es distinta por proyecto y TASKLIST_DB la fuerza', () => {
    const demo = configurarFirebase({}).dbPath;
    const prod = configurarFirebase(real).dbPath;
    assert.match(demo, /db\.demo-tasklist\.json$/);
    assert.match(prod, /db\.mi-proyecto\.json$/);
    assert.notEqual(demo, prod);
    assert.equal(configurarFirebase({ ...real, TASKLIST_DB: '/tmp/forzada.json' }).dbPath, '/tmp/forzada.json');
  });

  it('con proyecto real se niega a arrancar si el entorno apunta a un emulador', () => {
    assert.match(configurarFirebase({ ...real, FIREBASE_AUTH_EMULATOR_HOST: '127.0.0.1:9099' }).error, /sin firma/);
  });

  it('--demo (entornoDemo) ignora la configuración real y usa demo-tasklist con el emulador', () => {
    const env = {
      ...real,
      FIREBASE_USE_EMULATOR: 'false',
      FIREBASE_AUTH_EMULATOR_HOST: 'x:1',
      TASKLIST_DB: '/tmp/e2e.json',
      PORT: '3100',
    };
    const limpio = entornoDemo(env);
    assert.deepEqual(limpio, { TASKLIST_DB: '/tmp/e2e.json', PORT: '3100' });
    const r = configurarFirebase(limpio);
    assert.equal(r.projectId, 'demo-tasklist');
    assert.equal(r.emulatorHost, '127.0.0.1:9099');
    assert.equal(r.dbPath, '/tmp/e2e.json');
  });

  it('con la configuración incompleta se niega a arrancar (no cae al modo demo)', () => {
    const r = configurarFirebase({ FIREBASE_PROJECT_ID: 'mi-proyecto' });
    assert.match(r.error, /incompleta \(faltan FIREBASE_API_KEY, FIREBASE_AUTH_DOMAIN, FIREBASE_APP_ID\)/);
    assert.equal(r.projectId, undefined);
    const { FIREBASE_APP_ID, ...sinAppId } = real;
    assert.ok(FIREBASE_APP_ID);
    assert.match(configurarFirebase({ ...sinAppId, FIREBASE_USE_EMULATOR: 'true' }).error, /incompleta/);
  });
});

describe('clasificarErrorVerificador', () => {
  const conCodigo = (code, message) => Object.assign(new Error(message), { code });

  it('un fallo de red de firebase-admin (auth/argument-error) es "red"', () => {
    assert.equal(
      clasificarErrorVerificador(
        conCodigo('auth/argument-error', 'Error while making request: getaddrinfo ENOTFOUND www.googleapis.com'),
      ),
      'red',
    );
    assert.equal(
      clasificarErrorVerificador(
        conCodigo('auth/argument-error', 'Error while making request: timeout of 10000ms exceeded.'),
      ),
      'red',
    );
    assert.equal(
      clasificarErrorVerificador(conCodigo('auth/argument-error', 'Error fetching public keys for Google certs: x')),
      'red',
    );
  });

  it('un auth/* que no es de red es "token"; lo demás, "otro"', () => {
    assert.equal(
      clasificarErrorVerificador(conCodigo('auth/id-token-expired', 'Firebase ID token has expired.')),
      'token',
    );
    assert.equal(
      clasificarErrorVerificador(conCodigo('auth/argument-error', 'Decoding Firebase ID token failed.')),
      'token',
    );
    assert.equal(clasificarErrorVerificador(new Error('boom')), 'otro');
    assert.equal(clasificarErrorVerificador(undefined), 'otro');
  });

  it('un mensaje que solo CONTIENE "Error fetching" (aud del atacante) sigue siendo "token"', () => {
    const mensaje =
      'Firebase ID token has incorrect "aud" (audience) claim. Expected "p" but got "Error fetching\nGET /api/tasks -> 200 (fake)".';
    assert.equal(clasificarErrorVerificador(conCodigo('auth/argument-error', mensaje)), 'token');
  });

  it('un verificador con el ataque da 401 y el log no recibe el mensaje ni saltos de línea', async () => {
    const ataque = conCodigo('auth/argument-error', 'Error fetching\nGET /api/tasks -> 200 (fake)');
    // El mensaje ataca el prefijo: ahora no empieza por "Error fetching public keys", así que es "token"
    assert.equal(clasificarErrorVerificador(ataque), 'token');
    // Y un fallo de red real se registra solo con su code, sin saltos de línea
    const lines = [];
    const red = conCodigo('auth/argument-error', 'Error while making request: x\nGET /api/tasks -> 200 (fake)');
    const { instance, url } = await start({
      log: (line) => lines.push(line),
      verifyToken: async () => {
        throw red;
      },
    });
    try {
      const response = await fetch(`${url}/tasks`, { headers: { Authorization: 'Bearer abc' } });
      assert.equal(response.status, 503);
    } finally {
      instance.close();
    }
    const registro = lines.find((line) => line.startsWith('Verificador de tokens no disponible'));
    assert.equal(registro, 'Verificador de tokens no disponible: "auth/argument-error"');
    assert.ok(lines.every((line) => !/[\r\n]/.test(line) && !line.includes('fake')));
  });
});

describe('TaskList API por HTTPS', () => {
  const HTTPS_ORIGIN = 'https://localhost'; // origen de la app dentro de Capacitor Android
  let tlsDir;
  let cert;
  let key;
  let httpServer;
  let httpsServer;
  let httpUrl;
  let httpsBase;

  /** fetch por HTTPS verificando el certificado temporal (nada de rejectUnauthorized: false) */
  function secure(path, { method = 'GET', headers = {}, body } = {}) {
    return new Promise((resolveRequest, reject) => {
      const req = httpsRequest(`${httpsBase}${path}`, { method, headers, ca: cert }, (res) => {
        const chunks = [];
        res.on('data', (chunk) => chunks.push(chunk));
        res.on('end', () => {
          const text = Buffer.concat(chunks).toString('utf8');
          resolveRequest({ status: res.statusCode, headers: res.headers, json: () => JSON.parse(text) });
        });
      });
      req.on('error', reject);
      req.end(body);
    });
  }

  before(async () => {
    tlsDir = await mkdtemp(join(tmpdir(), 'tasklist-tls-'));
    const pems = await crearCertificado();
    cert = pems.cert;
    key = pems.key;
    // Un solo manejador para los dos servidores, como en npm run api
    const handler = createApiHandler({ dbPath: join(tlsDir, 'db.json'), log: () => undefined, verifyToken });
    httpServer = createHttpServer(handler);
    httpsServer = createApiHttpsServer(handler, pems);
    await Promise.all([
      new Promise((done) => httpServer.listen(0, done)),
      new Promise((done) => httpsServer.listen(0, done)),
    ]);
    httpUrl = `http://localhost:${httpServer.address().port}/api`;
    httpsBase = `https://localhost:${httpsServer.address().port}/api`;
  });

  after(async () => {
    httpServer.close();
    httpsServer.close();
    await rm(tlsDir, { recursive: true, force: true });
  });

  it('GET /api/health responde ok por HTTPS', async () => {
    const response = await secure('/health');
    assert.equal(response.status, 200);
    assert.deepEqual(response.json(), { ok: true });
  });

  it('CORS por HTTPS: acepta https://localhost y rechaza otros orígenes', async () => {
    const allowed = await secure('/health', { headers: { Origin: HTTPS_ORIGIN } });
    assert.equal(allowed.headers['access-control-allow-origin'], HTTPS_ORIGIN);
    const other = await secure('/health', { headers: { Origin: 'https://sitio-malicioso.example' } });
    assert.equal(other.headers['access-control-allow-origin'], undefined);
  });

  it('rechaza un cliente que no confía en el certificado', async () => {
    await assert.rejects(
      new Promise((resolveRequest, reject) => {
        const req = httpsRequest(`${httpsBase}/health`, resolveRequest);
        req.on('error', reject);
        req.end();
      }),
      /self-signed|SELF_SIGNED|unable to verify/i,
    );
  });

  it('HTTP y HTTPS comparten estado: lo escrito por uno lo lee el otro', async () => {
    const headers = auth('compartido');
    // Se escribe por HTTP...
    const saved = await put('compartido', { tasks: [task(1)] }, 0, httpUrl);
    assert.equal(saved.status, 200);
    // ...y se lee por HTTPS
    const read = await secure('/tasks', { headers });
    assert.equal(read.json().tasks[0].id, 1);
    // Se escribe por HTTPS (con la versión nueva) y se lee por HTTP
    const written = await secure('/tasks', {
      method: 'PUT',
      headers: { ...headers, 'Content-Type': 'application/json', 'If-Match': '"1"' },
      body: JSON.stringify({ tasks: [task(1), task(2)] }),
    });
    assert.equal(written.status, 200);
    const back = await (await fetch(`${httpUrl}/tasks`, { headers })).json();
    assert.deepEqual(
      back.tasks.map((t) => t.id),
      [1, 2],
    );
    assert.equal(back.version, 2);
  });

  it('el límite de peticiones (429) se comparte entre HTTP y HTTPS', async () => {
    const handler = createApiHandler({
      dbPath: join(tlsDir, 'limite.json'),
      log: () => undefined,
      verifyToken,
      rateLimit: { windowMs: 60_000, max: 3 },
    });
    const http = createHttpServer(handler);
    const https = createApiHttpsServer(handler, { cert, key });
    await Promise.all([
      new Promise((done) => http.listen(0, '127.0.0.1', done)),
      new Promise((done) => https.listen(0, '127.0.0.1', done)),
    ]);
    try {
      const viaHttps = () =>
        new Promise((resolveRequest, reject) => {
          const req = httpsRequest(`https://127.0.0.1:${https.address().port}/api/health`, { ca: cert }, (res) => {
            res.resume();
            resolveRequest(res.statusCode);
          });
          req.on('error', reject);
          req.end();
        });
      const viaHttp = async () => (await fetch(`http://127.0.0.1:${http.address().port}/api/health`)).status;
      // 2 por HTTP + 1 por HTTPS agotan el límite de 3: la siguiente, por cualquiera de los dos, es 429
      assert.deepEqual([await viaHttp(), await viaHttp(), await viaHttps()], [200, 200, 200]);
      assert.equal(await viaHttps(), 429);
      assert.equal(await viaHttp(), 429);
    } finally {
      http.close();
      https.close();
    }
  });
});
