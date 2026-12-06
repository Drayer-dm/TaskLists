import { $, expect } from '@wdio/globals';

import {
  cuentaExiste,
  deleteAccountFromUi,
  deleteTestAccount,
  randomPassword,
  registerNewAccount,
  uniqueEmail,
} from '../helpers/auth';
import { switchToWebview } from '../helpers/context';

describe('Autenticación (registro y eliminación de la cuenta con Firebase)', () => {
  // Cuenta temporal: correo único y contraseña aleatoria, solo para esta ejecución
  const email = uniqueEmail();
  const password = randomPassword();

  after(async () => {
    // Respaldo: la prueba elimina la cuenta desde la interfaz. Si falló antes de llegar ahí, aquí se borra por REST
    // para que no se quede en el proyecto real (si ya no existe, no hace nada).
    await deleteTestAccount(email, password);
  });

  it('crea una cuenta con un correo único desde la interfaz (aceptando la política) y llega a la lista de tareas', async () => {
    await switchToWebview();
    await registerNewAccount(email, password);
    await expect($('app-home')).toBeExisting();
    await expect($('app-home ion-button.add-button')).toBeDisplayed();
    expect(await cuentaExiste(email, password)).toBe(true);
  });

  it('elimina la cuenta desde "Privacidad, permisos y condiciones" y vuelve al login', async () => {
    await deleteAccountFromUi(password);
    await expect($('ion-segment-button[value="register"]')).toBeDisplayed();
    // La cuenta ya no existe en Firebase
    expect(await cuentaExiste(email, password)).toBe(false);
  });
});
