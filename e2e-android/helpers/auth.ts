import { $, browser } from '@wdio/globals';

/*
 * ============================================================================
 * AUTENTICACIÓN: ESTE ES EL ÚNICO ARCHIVO QUE TOCA EL LOGIN.
 *
 * Hoy se usa el login propio de la app (segmento "Crear cuenta",
 * ion-input[name=username|password|confirm] y ion-button.submit).
 * En la FASE 2 el login pasará a Firebase Authentication: cuando eso ocurra
 * SOLO hay que cambiar `registerAndLogin()` y `login()` de este archivo; las
 * specs no se enteran de cómo se inicia sesión.
 * ============================================================================
 */

/** Misma contraseña de prueba que e2e/fixtures.ts (no es un secreto real) */
export const PASSWORD = 'clave-segura-123';

/** Usuario único por prueba (la API es compartida y la base de datos persiste) */
export function uniqueUser(): string {
  return `u${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;
}

/** Escribe en un ion-input (el <input> real está dentro del componente) */
async function fill(name: string, value: string): Promise<void> {
  const input = $(`ion-input[name="${name}"] input`);
  await input.waitForDisplayed({ timeout: 15_000 });
  await input.setValue(value);
}

/**
 * Espera a que la lista de tareas (Home) esté en pantalla.
 * Se usa el botón "Agregar" porque es único: Home tiene dos ion-input (título y descripción)
 * y WebdriverIO 10 falla en modo estricto si `$()` encuentra más de un elemento.
 */
async function waitForHome(): Promise<void> {
  await browser.waitUntil(
    async () => (await $('app-home').isExisting()) && (await $('app-home ion-button.add-button').isDisplayed()),
    {
      timeout: 30_000,
      interval: 500,
      timeoutMsg: 'No se llegó a la lista de tareas (app-home) después de enviar el formulario',
    },
  );
}

/** Crea una cuenta nueva desde la pantalla de login y espera la lista de tareas. Devuelve el usuario. */
export async function registerAndLogin(username = uniqueUser(), password = PASSWORD): Promise<string> {
  const segmento = $('ion-segment-button[value="register"]');
  await segmento.waitForDisplayed({ timeout: 30_000 });
  await segmento.click();
  await fill('username', username);
  await fill('password', password);
  await fill('confirm', password);
  await $('ion-button.submit').click();
  await waitForHome();
  return username;
}

/** Inicia sesión con una cuenta que ya existe (pantalla de login visible) */
export async function login(username: string, password = PASSWORD): Promise<void> {
  await fill('username', username);
  await fill('password', password);
  await $('ion-button.submit').click();
  await waitForHome();
}
