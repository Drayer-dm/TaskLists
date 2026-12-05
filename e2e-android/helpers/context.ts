import { driver } from '@wdio/globals';

/** Contexto del WebView de la app (Capacitor lo nombra con el appId) */
export const WEBVIEW_CONTEXT = 'WEBVIEW_io.ionic.starter';
const NATIVE_CONTEXT = 'NATIVE_APP';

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
  await waitForAppWebview(timeout);
  await driver.switchContext(WEBVIEW_CONTEXT);
}

/** Vuelve al contexto nativo (diálogos del sistema, ajustes, etc.) */
export async function switchToNative(): Promise<void> {
  await driver.switchContext(NATIVE_CONTEXT);
}

/** Nombres de los contextos disponibles ahora mismo */
export async function currentContexts(): Promise<string[]> {
  return contextNames();
}
