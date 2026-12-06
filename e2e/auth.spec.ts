import {
  acceptPolicy,
  addTask,
  expect,
  login,
  logout,
  PASSWORD,
  register,
  taskRow,
  test,
  uniqueEmail,
} from './fixtures';

// Autenticación con Firebase Auth (emulador): correo y contraseña. Cada cuenta protege y separa sus tareas.

test('sin sesión, la app manda al login', async ({ page }) => {
  await page.goto('/');
  await expect(page).toHaveURL(/\/login$/);
  await page.goto('/home');
  await expect(page).toHaveURL(/\/login$/);
});

test('crea una cuenta y entra a su lista (con las tareas de ejemplo)', async ({ page }) => {
  const email = await register(page);
  await expect(page.locator('ion-title').first()).toContainText('TaskList');
  await expect(page.locator('app-home ion-item.task')).toHaveCount(2);
  // El menú muestra quién tiene la sesión
  await expect(page.locator('.account')).toContainText(email);
});

test('cerrar sesión vuelve al login y protege las tareas', async ({ page }) => {
  await register(page);
  await logout(page);
  await page.goto('/home');
  await expect(page).toHaveURL(/\/login$/);
});

test('con contraseña incorrecta muestra un mensaje genérico', async ({ page }) => {
  const email = await register(page);
  await logout(page);
  await login(page, email, 'otra-clave-123');
  await expect(page.getByRole('alert')).toHaveText('Correo o contraseña incorrectos.');
  await expect(page).toHaveURL(/\/login$/);
});

test('con un correo que no existe da el mismo mensaje genérico', async ({ page }) => {
  await login(page, uniqueEmail(), PASSWORD);
  await expect(page.getByRole('alert')).toHaveText('Correo o contraseña incorrectos.');
});

test('rechaza un correo con formato inválido', async ({ page }) => {
  await page.goto('/login');
  await page.locator('ion-input[name="email"] input').fill('no-es-un-correo');
  await page.locator('ion-input[name="password"] input').fill(PASSWORD);
  await page.locator('ion-button.submit').click();
  await expect(page.getByRole('alert')).toContainText('Escribe un correo válido');
});

test('no deja crear dos cuentas con el mismo correo', async ({ page }) => {
  const email = await register(page);
  await logout(page);
  await page.locator('ion-segment-button[value="register"]').click();
  await page.locator('ion-input[name="email"] input').fill(email);
  await page.locator('ion-input[name="password"] input').fill(PASSWORD);
  await page.locator('ion-input[name="confirm"] input').fill(PASSWORD);
  await acceptPolicy(page);
  await page.locator('ion-button.submit').click();
  await expect(page.getByRole('alert')).toContainText('No se pudo crear la cuenta con esos datos');
  await expect(page).toHaveURL(/\/login$/);
});

test('valida la contraseña al crear la cuenta', async ({ page }) => {
  await page.goto('/login');
  await page.locator('ion-segment-button[value="register"]').click();
  await page.locator('ion-input[name="email"] input').fill(uniqueEmail());
  await page.locator('ion-input[name="password"] input').fill('corta');
  await page.locator('ion-input[name="confirm"] input').fill('corta');
  await acceptPolicy(page);
  await page.locator('ion-button.submit').click();
  await expect(page.getByRole('alert')).toContainText('al menos 8 caracteres');
});

test('cada usuario ve sólo sus propias tareas', async ({ page }) => {
  const ana = await register(page);
  await addTask(page, 'Tarea privada de Ana', 'Nadie más la ve');
  await expect(taskRow(page, 'Tarea privada de Ana')).toBeVisible();
  await logout(page);

  await register(page);
  await expect(page.locator('app-home ion-item.task')).toHaveCount(2);
  await expect(taskRow(page, 'Tarea privada de Ana')).toHaveCount(0);
  await logout(page);

  await login(page, ana, PASSWORD);
  await expect(taskRow(page, 'Tarea privada de Ana')).toBeVisible();
});
