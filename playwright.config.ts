import { defineConfig, devices } from '@playwright/test';

/*
 * Pruebas e2e web: SIEMPRE contra el proyecto de demostración (demo-tasklist) y el emulador de Firebase Auth.
 * Nunca tocan el proyecto real ni la API de desarrollo. Para eso usan puertos propios:
 *   app 4300 (ng serve --configuration e2e → environment.e2e.ts apunta a la API en el 3100)
 *   API 3100 (HTTP) / 3543 (HTTPS, no se usa), emulador de Auth 9099
 * reuseExistingServer es false: si algo ya ocupa uno de esos puertos, Playwright se detiene con un aviso en vez de
 * reutilizar por error un servidor real.
 */
export const baseURL = 'http://localhost:4300';
/** API propia de sincronización en modo --demo (la misma URL que fija src/environments/environment.e2e.ts) */
export const apiURL = 'http://localhost:3100/api';
/** Emulador de Firebase Auth */
export const authEmulator = 'http://127.0.0.1:9099';

export default defineConfig({
  testDir: './e2e',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  reporter: process.env.CI ? [['github'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL,
    trace: 'on-first-retry',
    // GPS simulado: el navegador de prueba "está" en la Plaza de Armas de Santiago
    // y el permiso de ubicación ya viene aceptado
    geolocation: { latitude: -33.4378, longitude: -70.6505, accuracy: 12 },
    permissions: ['geolocation'],
    // Opcional: usar el Chromium del sistema (CHROMIUM_PATH=/usr/bin/chromium npm run test:e2e)
    launchOptions: process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {},
  },
  projects: [
    {
      name: 'Mobile Chrome',
      use: { ...devices['Pixel 7'] },
    },
  ],
  webServer: [
    {
      // Emulador de Firebase Auth (necesita Java). Sin persistencia: cada ejecución empieza sin usuarios
      command: 'npx firebase emulators:start --only auth --project demo-tasklist',
      url: authEmulator,
      reuseExistingServer: false,
      timeout: 120_000,
    },
    {
      // La app con la configuración de demostración. No se usa `npm start` porque su "prestart" regeneraría la
      // configuración real desde .env; aquí se genera la demo y `ng serve` no vuelve a tocarla
      command: 'node scripts/generar-config-firebase.mjs --demo && npx ng serve --configuration e2e --port 4300',
      url: baseURL,
      reuseExistingServer: false,
      timeout: 180_000,
    },
    {
      // La API real en modo --demo (ignora .env), con su propia base de datos de pruebas y puertos propios
      command: 'node api/server.mjs --demo',
      url: `${apiURL}/health`,
      reuseExistingServer: false,
      timeout: 30_000,
      env: {
        PORT: '3100',
        API_HTTPS_PORT: '3543',
        ALLOWED_ORIGINS: baseURL,
        TASKLIST_DB: 'api/data/e2e-db.json',
        RATE_LIMIT_MAX: '10000',
      },
    },
  ],
});
