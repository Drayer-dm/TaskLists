import { type ChildProcess, spawn } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { request } from 'node:https';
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
    const req = request(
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
