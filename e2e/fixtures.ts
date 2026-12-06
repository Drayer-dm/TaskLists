import type { APIRequestContext, Locator, Page } from '@playwright/test';
import { expect, test as base } from '@playwright/test';

/*
 * Base común de las pruebas e2e.
 * - Las APIs de terceros (DummyJSON y Open-Meteo) se simulan con context.route:
 *   las pruebas no dependen de internet y siempre reciben lo mismo.
 *   (Una prueba puede reemplazarlas con page.route para simular fallas.)
 * - La API propia SÍ es real: playwright.config.ts la levanta con `node api/server.mjs --demo`, junto con el
 *   emulador de Firebase Auth. Nunca se usa el proyecto real.
 */

export const PASSWORD = 'clave-segura-123';

/** API propia de sincronización en modo demo (la misma URL que fija src/environments/environment.e2e.ts) */
export const API_URL = 'http://localhost:3100/api';

/** Origen de la app en las pruebas (ng serve --configuration e2e) */
export const APP_ORIGIN = 'http://localhost:4300';

/** Emulador de Firebase Auth: se crean y borran usuarios por su API REST (la clave demo no es un secreto) */
const EMULATOR = 'http://127.0.0.1:9099';
const EMULATOR_KEY = 'demo-api-key';

/** Respuesta CORS: el navegador exige este encabezado en respuestas de otro dominio */
export const CORS = { 'Access-Control-Allow-Origin': '*' };

const SAMPLE_TODOS = [
  'Do something nice for someone you care about',
  'Memorize a poem',
  'Watch a classic movie',
  'Contribute code to an open source project',
  'Solve a Rubik’s cube',
];

export const test = base.extend<{ externalApis: void }>({
  externalApis: [
    async ({ context }, use) => {
      await context.route('https://api.open-meteo.com/**', (route) =>
        route.fulfill({ headers: CORS, json: { current: { temperature_2m: 18.4, weather_code: 3 } } }),
      );
      await context.route('https://dummyjson.com/todos**', (route) => {
        const skip = Number(new URL(route.request().url()).searchParams.get('skip') ?? 0);
        const todos = SAMPLE_TODOS.map((todo, i) => ({ id: skip + i + 1, todo, completed: i % 2 === 0 }));
        return route.fulfill({ headers: CORS, json: { todos, total: 254, skip, limit: 5 } });
      });
      await use();
    },
    { auto: true },
  ],
});

export { expect };

/**
 * Simula un navegador donde el usuario AÚN NO decide el permiso de ubicación
 * (Chromium en modo de pruebas lo informa como "denied" si no se concedió).
 */
export async function locationPermissionNotDecided(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const original = navigator.permissions.query.bind(navigator.permissions);
    navigator.permissions.query = (descriptor: PermissionDescriptor) =>
      descriptor.name === 'geolocation'
        ? Promise.resolve({ name: 'geolocation', state: 'prompt', onchange: null } as unknown as PermissionStatus)
        : original(descriptor);
  });
}

/** Correo único por prueba (las pruebas corren en paralelo contra el mismo emulador) */
export function uniqueEmail(): string {
  return `u${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}@example.com`;
}

/** Crea una cuenta en el emulador por REST (sin pasar por la app) y devuelve su ID token y su uid */
export async function createEmulatorUser(
  request: APIRequestContext,
  email = uniqueEmail(),
  password = PASSWORD,
): Promise<{ email: string; idToken: string; uid: string }> {
  const response = await request.post(
    `${EMULATOR}/identitytoolkit.googleapis.com/v1/accounts:signUp?key=${EMULATOR_KEY}`,
    {
      data: { email, password, returnSecureToken: true },
    },
  );
  expect(response.status(), 'El emulador de Firebase Auth debe estar en marcha').toBe(200);
  const body = (await response.json()) as { idToken: string; localId: string };
  return { email, idToken: body.idToken, uid: body.localId };
}

/** ID token de un usuario que ya existe en el emulador (inicio de sesión por REST) */
export async function emulatorIdToken(request: APIRequestContext, email: string, password = PASSWORD): Promise<string> {
  const response = await request.post(
    `${EMULATOR}/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=${EMULATOR_KEY}`,
    { data: { email, password, returnSecureToken: true } },
  );
  expect(response.status()).toBe(200);
  return ((await response.json()) as { idToken: string }).idToken;
}

/** Marca la casilla obligatoria "He leído y acepto la política de privacidad y las condiciones de uso" */
export async function acceptPolicy(page: Page): Promise<void> {
  const checkbox = page.locator('ion-checkbox[name="consent"]');
  await checkbox.click();
  await expect(checkbox).toHaveClass(/checkbox-checked/);
}

/** Crea la cuenta desde la pantalla de login y espera la lista de tareas. Devuelve el correo. */
export async function register(page: Page, email = uniqueEmail(), password = PASSWORD): Promise<string> {
  await page.goto('/login');
  await page.locator('ion-segment-button[value="register"]').click();
  await page.locator('ion-input[name="email"] input').fill(email);
  await page.locator('ion-input[name="password"] input').fill(password);
  await page.locator('ion-input[name="confirm"] input').fill(password);
  await acceptPolicy(page);
  await page.locator('ion-button.submit').click();
  await expect(page).toHaveURL(/\/home$/);
  return email;
}

/** Inicia sesión con una cuenta existente */
export async function login(page: Page, email: string, password = PASSWORD): Promise<void> {
  await page.goto('/login');
  await page.locator('ion-input[name="email"] input').fill(email);
  await page.locator('ion-input[name="password"] input').fill(password);
  await page.locator('ion-button.submit').click();
}

/** Escribe y agrega una tarea desde el formulario de Home */
export async function addTask(page: Page, title: string, description: string): Promise<void> {
  const inputs = page.locator('app-home ion-input');
  await inputs.nth(0).locator('input').fill(title);
  await inputs.nth(1).locator('input').fill(description);
  await page.getByRole('button', { name: 'Agregar tarea' }).click();
}

/** Fila de una tarea en la lista */
export function taskRow(page: Page, title: string): Locator {
  return page.locator('app-home ion-item.task', { hasText: title });
}

/** Abre el menú lateral (en celular está escondido) y cierra la sesión */
export async function logout(page: Page): Promise<void> {
  await page.locator('app-home ion-menu-button').click();
  await page.getByRole('button', { name: 'Cerrar sesión' }).click();
  await expect(page).toHaveURL(/\/login$/);
}
