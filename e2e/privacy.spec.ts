import type { Page } from '@playwright/test';

import {
  acceptPolicy,
  addTask,
  API_URL,
  emulatorIdToken,
  expect,
  login,
  PASSWORD,
  register,
  test,
  uniqueEmail,
} from './fixtures';

// Política de privacidad pública, consentimiento al registrarse y "Eliminar mi cuenta" (emulador de Firebase Auth).

/** Abre el menú y entra a "Privacidad, permisos y condiciones" (la ruta /permisos) */
async function openPrivacyPage(page: Page): Promise<void> {
  await page.locator('app-home ion-menu-button').click();
  await page.locator('app-side-menu ion-item', { hasText: 'Privacidad, permisos y condiciones' }).click();
  await expect(page).toHaveURL(/\/permisos$/);
}

test.describe('Página de privacidad', () => {
  test('es pública: se lee sin sesión y muestra todo el texto, con versión y fecha', async ({ page }) => {
    await page.goto('/privacidad');
    await expect(page).toHaveURL(/\/privacidad$/);

    await expect(page.getByRole('heading', { level: 1 })).toContainText('Política de privacidad');
    await expect(page.locator('app-policy-document .meta')).toContainText('Versión 1.1');
    await expect(page.locator('app-policy-document .meta')).toContainText('5 de diciembre de 2026');
    for (const title of [
      'Qué datos usamos y para qué',
      'Permisos del teléfono',
      'Servicios de terceros',
      'Tus derechos y cómo eliminar tu cuenta',
      'Condiciones de uso',
    ]) {
      await expect(page.getByRole('heading', { level: 2, name: title })).toBeVisible();
    }
    await expect(page.locator('app-policy-document')).toContainText('AES-GCM de 256 bits');
  });

  test('desde el registro, la política se abre en una ventana y no se pierde lo escrito', async ({ page }) => {
    const email = uniqueEmail();
    await page.goto('/login');
    await page.locator('ion-segment-button[value="register"]').click();
    await page.locator('ion-input[name="email"] input').fill(email);
    await page.locator('ion-input[name="password"] input').fill(PASSWORD);

    await page.getByRole('button', { name: 'Leer la política de privacidad y las condiciones de uso' }).click();
    const modal = page.locator('ion-modal');
    await expect(modal.locator('app-policy-document')).toContainText('Condiciones de uso');
    await modal.getByRole('button', { name: 'Cerrar la política' }).click();
    await expect(modal).toBeHidden();

    await expect(page).toHaveURL(/\/login$/);
    await expect(page.locator('ion-input[name="email"] input')).toHaveValue(email);
    await expect(page.locator('ion-input[name="password"] input')).toHaveValue(PASSWORD);
  });
});

test.describe('Consentimiento al crear la cuenta', () => {
  test('el registro exige la casilla; al marcarla, la cuenta se crea', async ({ page }) => {
    const email = uniqueEmail();
    await page.goto('/login');
    await page.locator('ion-segment-button[value="register"]').click();
    await page.locator('ion-input[name="email"] input').fill(email);
    await page.locator('ion-input[name="password"] input').fill(PASSWORD);
    await page.locator('ion-input[name="confirm"] input').fill(PASSWORD);
    await expect(page.locator('ion-checkbox[name="consent"]')).toContainText(
      'He leído y acepto la política de privacidad y las condiciones de uso',
    );

    await page.locator('ion-button.submit').click();
    await expect(page.getByRole('alert')).toContainText('debes aceptar la política de privacidad');
    await expect(page).toHaveURL(/\/login$/);

    await acceptPolicy(page);
    await page.locator('ion-button.submit').click();
    await expect(page).toHaveURL(/\/home$/);

    // Queda guardado en el dispositivo qué versión aceptó
    const stored = await page.evaluate(() => {
      const key = Object.keys(localStorage).find((k) => k.includes('politica-aceptada:'));
      return key ? localStorage.getItem(key) : null;
    });
    expect(JSON.parse(stored ?? 'null')).toMatchObject({ version: '1.1' });
  });

  test('iniciar sesión no pide la casilla', async ({ page }) => {
    const email = await register(page);
    await page.locator('app-home ion-menu-button').click();
    await page.getByRole('button', { name: 'Cerrar sesión' }).click();
    await expect(page).toHaveURL(/\/login$/);

    await expect(page.locator('ion-checkbox[name="consent"]')).toHaveCount(0);
    await login(page, email);
    await expect(page).toHaveURL(/\/home$/);
  });
});

test.describe('Eliminar mi cuenta', () => {
  test('flujo completo: borra tareas del servidor, datos locales y la cuenta', async ({ page, request }) => {
    const email = await register(page);
    await addTask(page, 'Se borrará con la cuenta', 'Datos de prueba');
    await expect(page.locator('app-sync-status [role="status"]')).toContainText('Sincronizado');

    // Con un ID token de la cuenta se comprueba que la tarea ya está en el servidor
    const token = await emulatorIdToken(request, email);
    const headers = { Authorization: `Bearer ${token}` };
    await expect(async () => {
      const body = await (await request.get(`${API_URL}/tasks`, { headers })).json();
      expect(body.tasks.map((task: { title: string }) => task.title)).toContain('Se borrará con la cuenta');
    }).toPass();

    await openPrivacyPage(page);
    await expect(page.getByRole('link', { name: 'Leer la política completa' })).toBeVisible();
    await page.getByRole('button', { name: 'Eliminar mi cuenta' }).click();

    // Diálogo: explica que no se puede deshacer y pide la contraseña (campo de contraseña)
    const alert = page.locator('ion-alert');
    await expect(alert).toContainText('no se puede deshacer');
    await alert.locator('input[type="password"]').fill(PASSWORD);
    const serverDelete = page.waitForResponse(
      (response) => response.url() === `${API_URL}/tasks` && response.request().method() === 'DELETE',
    );
    await alert.getByRole('button', { name: 'Eliminar definitivamente' }).click();
    expect((await serverDelete).status()).toBe(204);

    // Vuelve al login con el aviso, sin sesión
    await expect(page).toHaveURL(/\/login/);
    await expect(page.getByRole('status')).toContainText('Tu cuenta se eliminó');
    await page.goto('/home');
    await expect(page).toHaveURL(/\/login$/);

    // La API borró los datos y la cuenta de Firebase ya no existe: el token anterior deja de valer
    const after = await request.get(`${API_URL}/tasks`, { headers });
    expect(after.status()).toBe(401);

    // Los datos locales (tareas cifradas y consentimiento) también
    const leftovers = await page.evaluate(() =>
      Object.keys(localStorage).filter((k) => k.includes('tareas') || k.includes('politica-aceptada')),
    );
    expect(leftovers).toEqual([]);

    // Y ya no se puede iniciar sesión con esa cuenta
    await login(page, email, PASSWORD);
    await expect(page.getByRole('alert')).toHaveText('Correo o contraseña incorrectos.');
    await expect(page).toHaveURL(/\/login$/);
  });

  test('con la contraseña incorrecta no se borra nada y se explica', async ({ page, request }) => {
    const email = await register(page);
    await addTask(page, 'Debe sobrevivir', 'No se borra');
    await expect(page.locator('app-sync-status [role="status"]')).toContainText('Sincronizado');

    await openPrivacyPage(page);
    await page.getByRole('button', { name: 'Eliminar mi cuenta' }).click();
    const alert = page.locator('ion-alert');
    await alert.locator('input[type="password"]').fill('otra-clave-123');
    await alert.getByRole('button', { name: 'Eliminar definitivamente' }).click();

    await expect(page.locator('.account [role="alert"]')).toHaveText('La contraseña no es correcta.');
    await expect(page).toHaveURL(/\/permisos$/);

    // La cuenta y las tareas siguen ahí
    const token = await emulatorIdToken(request, email);
    await expect(async () => {
      const body = await (
        await request.get(`${API_URL}/tasks`, { headers: { Authorization: `Bearer ${token}` } })
      ).json();
      expect(body.tasks.map((task: { title: string }) => task.title)).toContain('Debe sobrevivir');
    }).toPass();
  });

  test('cancelar el diálogo no borra nada', async ({ page }) => {
    await register(page);
    await openPrivacyPage(page);
    await page.getByRole('button', { name: 'Eliminar mi cuenta' }).click();
    await page.locator('ion-alert').getByRole('button', { name: 'Cancelar' }).click();
    await expect(page.locator('ion-alert')).toHaveCount(0);
    await expect(page).toHaveURL(/\/permisos$/);
  });
});
