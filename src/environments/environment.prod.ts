export const environment = {
  production: true,
  /**
   * HTTPS obligatorio: Android bloquea el HTTP sin cifrar (ERR_CLEARTEXT_NOT_PERMITTED).
   * Es la API del PC (npm run api, puerto 3443 con el certificado de npm run certs); el emulador
   * llega a ella con `adb reverse tcp:3443 tcp:3443`. En un despliegue real: https://api.tudominio.cl/api
   */
  apiUrl: 'https://localhost:3443/api',
};
