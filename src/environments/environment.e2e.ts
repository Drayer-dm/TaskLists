// Solo para las pruebas e2e web (ng serve --configuration e2e, ver playwright.config.ts).
// Usa puertos propios para que Playwright nunca hable con la API de desarrollo (3000, proyecto real).
export const environment = {
  production: false,
  apiUrl: 'http://localhost:3100/api',
};
