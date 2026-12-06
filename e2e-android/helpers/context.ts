import { driver } from '@wdio/globals';

/** Contexto del WebView de la app (Capacitor lo nombra con el appId) */
export const WEBVIEW_CONTEXT = 'WEBVIEW_io.ionic.starter';
const NATIVE_CONTEXT = 'NATIVE_APP';

/** Intentos de switchContext y espera entre ellos (carrera tras un arranque en frío) */
const SWITCH_CONTEXT_INTENTOS = 3;
const SWITCH_CONTEXT_ESPERA_MS = 1000;

/** ¿Es el error "No such context found" de Appium? (por su nombre o por su mensaje) */
export function esContextoAunNoDisponible(error: unknown): boolean {
  if (typeof error !== 'object' || error === null) return false;
  const { name, message } = error as { name?: unknown; message?: unknown };
  return /no such context/i.test(
    `${typeof name === 'string' ? name : ''} ${typeof message === 'string' ? message : ''}`,
  );
}

/** Lista de nombres de contexto (Appium puede devolver cadenas u objetos con detalles) */
async function contextNames(): Promise<string[]> {
  const contexts = await driver.getContexts();
  return contexts.map((context) => (typeof context === 'string' ? context : context.id));
}

/**
 * Espera (sondeando cada 1 s) a que el contexto del WebView de la app aparezca en la lista.
 * Devuelve los milisegundos que tardó. No cambia de contexto.
 */
export async function waitForAppWebview(timeout: number): Promise<number> {
  const inicio = Date.now();
  await driver.waitUntil(async () => (await contextNames()).includes(WEBVIEW_CONTEXT), {
    timeout,
    interval: 1000,
    timeoutMsg: `No apareció el contexto ${WEBVIEW_CONTEXT} en ${timeout} ms`,
  });
  return Date.now() - inicio;
}

/** Espera a que exista el WebView de la app y cambia a él (para usar selectores CSS de la interfaz web) */
export async function switchToWebview(timeout = 60_000): Promise<void> {
  for (let intento = 1; ; intento++) {
    await waitForAppWebview(timeout);
    try {
      await driver.switchContext(WEBVIEW_CONTEXT);
      return;
    } catch (error) {
      // Tras un arranque en frío, getContexts() puede listar el WebView un instante antes de que Appium
      // pueda cambiar a él ("No such context found"). Es una carrera: se espera un poco y se vuelve a intentar.
      // Cualquier otro error (o el último intento) se propaga tal cual.
      if (!esContextoAunNoDisponible(error) || intento >= SWITCH_CONTEXT_INTENTOS) {
        throw error;
      }
      await driver.pause(SWITCH_CONTEXT_ESPERA_MS);
    }
  }
}

/** Vuelve al contexto nativo (diálogos del sistema, ajustes, etc.) */
export async function switchToNative(): Promise<void> {
  await driver.switchContext(NATIVE_CONTEXT);
}

/** Nombres de los contextos disponibles ahora mismo */
export async function currentContexts(): Promise<string[]> {
  return contextNames();
}
