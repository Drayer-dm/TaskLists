import { type ChildProcess, spawn } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { request as requestHttps } from 'node:https';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

/*
 * Ciclo de vida de la API propia (node api/server.mjs) durante las pruebas.
 * Si ya hay una API respondiendo en el puerto, se reutiliza y NO se apaga al final.
 */

export const API_PORT = 3000;
/** Puerto HTTPS: el que usa la app en el emulador (adb reverse) */
export const API_HTTPS_PORT = 3443;
const HEALTH_URL = `http://localhost:${API_PORT}/api/health`;
const CERT_PATH = join(process.cwd(), 'certs/api-local.crt');
const FALTAN_CERTS = 'Faltan los certificados de la API local: ejecuta npm run certs y reinicia la API.';

let proceso: ChildProcess | undefined;
let carpetaDatos: string | undefined;

async function responde(): Promise<boolean> {
  try {
    const respuesta = await fetch(HEALTH_URL, { signal: AbortSignal.timeout(2000) });
    return respuesta.ok;
  } catch {
    return false;
  }
}

/** Comprueba el HTTPS verificando el certificado local (nunca se desactiva la verificación) */
function respondeHttps(): Promise<boolean> {
  return new Promise((resolve) => {
    const req = requestHttps(
      `https://localhost:${API_HTTPS_PORT}/api/health`,
      { ca: readFileSync(CERT_PATH), timeout: 2000 },
      (res) => {
        res.resume();
        resolve(res.statusCode === 200);
      },
    );
    req.on('timeout', () => req.destroy());
    req.on('error', () => resolve(false));
    req.end();
  });
}

async function comprobarHttps(): Promise<void> {
  if (!existsSync(CERT_PATH)) throw new Error(FALTAN_CERTS);
  if (!(await respondeHttps())) {
    throw new Error(
      `La API no responde por HTTPS en el puerto ${API_HTTPS_PORT}. Si ya había una API en marcha, reiníciala después de npm run certs.`,
    );
  }
}

/** Levanta la API si no está ya levantada. Espera hasta 30 s a que responda. */
export async function startApi(): Promise<void> {
  if (await responde()) {
    await comprobarHttps();
    console.log(`[api] Ya hay una API en el puerto ${API_PORT} (HTTP) y ${API_HTTPS_PORT} (HTTPS): se reutiliza.`);
    return;
  }
  if (!existsSync(CERT_PATH)) throw new Error(FALTAN_CERTS);
  // Base de datos temporal: las pruebas no ensucian api/data
  carpetaDatos = mkdtempSync(join(tmpdir(), 'tasklist-e2e-android-'));
  proceso = spawn(process.execPath, ['api/server.mjs'], {
    cwd: process.cwd(),
    env: {
      ...process.env,
      PORT: String(API_PORT),
      API_HTTPS_PORT: String(API_HTTPS_PORT),
      TASKLIST_DB: join(carpetaDatos, 'db.json'),
    },
    stdio: 'ignore',
  });
  proceso.once('error', (error) => console.error('[api] No se pudo iniciar:', error));

  for (let intento = 0; intento < 60; intento++) {
    if (await responde()) {
      await comprobarHttps().catch((error) => {
        stopApi();
        throw error;
      });
      console.log(`[api] API levantada en los puertos ${API_PORT} (HTTP) y ${API_HTTPS_PORT} (HTTPS).`);
      return;
    }
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  stopApi();
  throw new Error(`La API no respondió en ${HEALTH_URL} tras 30 s`);
}

/** Apaga la API solo si la levantó este proceso */
export function stopApi(): void {
  if (proceso) {
    proceso.kill();
    proceso = undefined;
    console.log('[api] API detenida.');
  }
  if (carpetaDatos) {
    rmSync(carpetaDatos, { recursive: true, force: true });
    carpetaDatos = undefined;
  }
}

/**
 * Llamada JSON a la API propia por HTTPS (la misma ruta que usa la app en el emulador), verificando el certificado
 * local con `ca`: nunca se desactiva la verificación.
 */
function llamarApiHttps(
  metodo: 'GET' | 'PUT',
  idToken: string,
  opciones: { ifMatch?: string; cuerpo?: unknown } = {},
): Promise<{ status: number; etag: string | undefined; cuerpo: unknown }> {
  if (!existsSync(CERT_PATH)) return Promise.reject(new Error(FALTAN_CERTS));
  const texto = opciones.cuerpo === undefined ? undefined : JSON.stringify(opciones.cuerpo);
  return new Promise((resolve, reject) => {
    const req = requestHttps(
      `https://localhost:${API_HTTPS_PORT}/api/tasks`,
      {
        method: metodo,
        ca: readFileSync(CERT_PATH),
        timeout: 10_000,
        headers: {
          Authorization: `Bearer ${idToken}`,
          ...(opciones.ifMatch ? { 'If-Match': opciones.ifMatch } : {}),
          ...(texto ? { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(texto) } : {}),
        },
      },
      (res) => {
        const partes: Buffer[] = [];
        res.on('data', (parte: Buffer) => partes.push(parte));
        res.on('end', () => {
          let cuerpo: unknown;
          try {
            cuerpo = JSON.parse(Buffer.concat(partes).toString('utf8'));
          } catch {
            cuerpo = undefined;
          }
          const etag = res.headers['etag'];
          resolve({ status: res.statusCode ?? 0, etag: Array.isArray(etag) ? etag[0] : etag, cuerpo });
        });
      },
    );
    req.on('timeout', () => req.destroy(new Error('La API no respondió en 10 s')));
    req.on('error', reject);
    req.end(texto);
  });
}

/**
 * Deja vacía la lista de tareas que el servidor guarda para esa cuenta (GET + PUT vacío con If-Match).
 * Las tareas de la cuenta de prueba se acumulan entre ejecuciones; así cada spec empieza limpia.
 */
export async function vaciarTareasEnServidor(idToken: string): Promise<void> {
  const lectura = await llamarApiHttps('GET', idToken);
  if (lectura.status !== 200 || !lectura.etag) {
    throw new Error(
      `No se pudo leer la lista del servidor (HTTP ${lectura.status}). ¿La API está arrancada con el proyecto real ` +
        '(sin --demo) y el mismo .env?',
    );
  }
  const escritura = await llamarApiHttps('PUT', idToken, {
    ifMatch: lectura.etag,
    cuerpo: { tasks: [], deleted: [] },
  });
  if (escritura.status !== 200) {
    throw new Error(`No se pudo vaciar la lista del servidor (HTTP ${escritura.status}).`);
  }
}
