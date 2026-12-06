import { $, browser, expect } from '@wdio/globals';
import { randomBytes } from 'node:crypto';

import { vaciarTareasEnServidor } from './api';
import { borrarCuenta, cuentaDePrueba, FirebaseRestError, idTokenDe } from './firebase';

/*
 * ============================================================================
 * AUTENTICACIÓN: ESTE ES EL ÚNICO ARCHIVO QUE TOCA EL LOGIN DE LA INTERFAZ.
 *
 * La app usa Firebase Authentication (correo y contraseña) contra el proyecto REAL.
 *   - Las specs de funciones (gps, permiso-denegado, sin-conexion) entran con la cuenta de prueba fija
 *     de .env (E2E_EMAIL / E2E_PASSWORD): loginWithTestAccount().
 *   - La spec de registro crea una cuenta única desde la interfaz y la borra al terminar (ver auth.e2e.ts).
 *
 * Las contraseñas se escriben con { mask: true }: no quedan en los logs de WebdriverIO.
 * ============================================================================
 */

/** Correo único para la prueba de registro (example.com es un dominio reservado: no llega a nadie) */
export function uniqueEmail(): string {
  return `e2e+${Date.now()}@example.com`;
}

/** Contraseña aleatoria para la cuenta temporal del registro (no se repite ni se guarda) */
export function randomPassword(): string {
  return `E2e-${randomBytes(12).toString('base64url')}`;
}

/** Escribe en un ion-input (el <input> real está dentro del componente). `secret` evita que el valor llegue a los logs. */
async function fill(name: string, value: string, secret = false): Promise<void> {
  const input = $(`ion-input[name="${name}"] input`);
  await input.waitForDisplayed({ timeout: 15_000 });
  await input.setValue(value, secret ? { mask: true } : undefined);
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

/**
 * Deja vacía la lista que el servidor guarda para la cuenta de prueba. Las tareas se acumulan entre ejecuciones
 * y las specs cuentan o buscan filas: cada spec debe empezar sin tareas de la anterior.
 */
export async function resetTestAccountTasks(): Promise<void> {
  const { email, password } = cuentaDePrueba();
  await vaciarTareasEnServidor(await idTokenDe(email, password));
}

/**
 * Inicia sesión con la cuenta de prueba de .env desde la pantalla de login y espera la lista de tareas.
 * Antes vacía su lista en el servidor (resetTestAccountTasks), así la app no descarga tareas de ejecuciones anteriores.
 */
export async function loginWithTestAccount(): Promise<void> {
  const { email, password } = cuentaDePrueba();
  await resetTestAccountTasks();
  await fill('email', email);
  await fill('password', password, true);
  await $('ion-button.submit').click();
  await waitForHome();
}

/** Crea una cuenta nueva desde la pantalla de login (segmento "Crear cuenta") y espera la lista de tareas */
export async function registerNewAccount(email: string, password: string): Promise<void> {
  const segmento = $('ion-segment-button[value="register"]');
  await segmento.waitForDisplayed({ timeout: 30_000 });
  await segmento.click();
  await fill('email', email);
  await fill('password', password, true);
  await fill('confirm', password, true);
  // Casilla obligatoria: "He leído y acepto la política de privacidad y las condiciones de uso"
  const consentimiento = $('ion-checkbox[name="consent"]');
  await consentimiento.waitForDisplayed({ timeout: 15_000 });
  await consentimiento.click();
  await browser.waitUntil(
    async () => ((await consentimiento.getAttribute('class')) ?? '').includes('checkbox-checked'),
    {
      timeout: 10_000,
      timeoutMsg: 'La casilla de consentimiento no quedó marcada',
    },
  );
  await $('ion-button.submit').click();
  await waitForHome();
}

/**
 * Elimina la cuenta DESDE LA INTERFAZ (así se prueba "Eliminar mi cuenta" en Android): abre el menú, entra a
 * "Privacidad, permisos y condiciones", pulsa "Eliminar mi cuenta", escribe la contraseña en el diálogo y confirma.
 * Termina cuando la app vuelve al login mostrando el aviso "Tu cuenta se eliminó". Parte de la lista de tareas.
 */
export async function deleteAccountFromUi(password: string): Promise<void> {
  // En pantallas anchas (tableta 2560×1600) Ionic deja el menú siempre visible (split pane) y oculta el
  // botón de menú: solo se pulsa si se ve (bitácora P7)
  const botonMenu = $('app-home ion-menu-button');
  if (await botonMenu.isDisplayed()) {
    await botonMenu.click();
  }
  const entrada = $('ion-item*=Privacidad, permisos y condiciones');
  await entrada.waitForDisplayed({ timeout: 15_000 });
  await entrada.click();

  const eliminar = $('app-permissions .account ion-button');
  await eliminar.waitForDisplayed({ timeout: 15_000 });
  await eliminar.click();

  const campo = $('ion-alert input[type="password"]');
  await campo.waitForDisplayed({ timeout: 15_000 });
  await campo.setValue(password, { mask: true });
  await $('ion-alert .alert-button-role-destructive').click();

  // El borrado pasa por Firebase y la API: puede tardar unos segundos
  const aviso = $('[role="status"]');
  await aviso.waitForDisplayed({
    timeout: 45_000,
    timeoutMsg: 'La app no volvió al login con el aviso "Tu cuenta se eliminó" tras eliminar la cuenta',
  });
  await expect(aviso).toHaveText(expect.stringContaining('Tu cuenta se eliminó'));
}

/** ¿Sigue existiendo la cuenta? (Firebase REST: con una cuenta borrada, el inicio de sesión falla) */
export async function cuentaExiste(email: string, password: string): Promise<boolean> {
  try {
    await idTokenDe(email, password);
    return true;
  } catch (error) {
    if (
      error instanceof FirebaseRestError &&
      (error.codigo === 'EMAIL_NOT_FOUND' || error.codigo === 'INVALID_LOGIN_CREDENTIALS')
    ) {
      return false;
    }
    throw error;
  }
}

/**
 * Borra una cuenta creada por una prueba (Firebase REST: signInWithPassword + delete) y, antes, su lista en el
 * servidor. Es el RESPALDO del `after` de la spec de registro: la prueba ya la elimina desde la interfaz
 * (deleteAccountFromUi), así que normalmente no hay nada que borrar; solo actúa si la prueba falló antes.
 * Si el borrado falla, lanza un error con el correo para que se pueda borrar a mano desde la consola de Firebase.
 */
export async function deleteTestAccount(email: string, password: string): Promise<void> {
  let idToken: string;
  try {
    idToken = await idTokenDe(email, password);
  } catch (error) {
    // Con la protección contra enumeración, una cuenta que no existe responde igual que una contraseña mala
    if (
      error instanceof FirebaseRestError &&
      (error.codigo === 'EMAIL_NOT_FOUND' || error.codigo === 'INVALID_LOGIN_CREDENTIALS')
    ) {
      return;
    }
    throw new Error(`No se pudo comprobar la cuenta temporal ${email}: bórrala a mano si existe.`, { cause: error });
  }
  try {
    await vaciarTareasEnServidor(idToken);
  } catch (error) {
    // Solo limpieza de datos: no impide borrar la cuenta
    console.warn(`[auth] No se pudo vaciar la lista de ${email} en el servidor:`, (error as Error).message);
  }
  try {
    await borrarCuenta(idToken);
  } catch (error) {
    throw new Error(`No se pudo borrar la cuenta temporal ${email}: bórrala a mano en la consola de Firebase.`, {
      cause: error,
    });
  }
}
