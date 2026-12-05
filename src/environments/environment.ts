// This file can be replaced during build by using the `fileReplacements` array.
// `ng build` replaces `environment.ts` with `environment.prod.ts`.
// The list of file replacements can be found in `angular.json`.

export const environment = {
  production: false,
  /**
   * API propia de sincronización (carpeta api/, se levanta con `npm run api`).
   * Solo para el navegador del PC: la API escucha únicamente en loopback. El APK usa environment.prod.ts
   * (HTTPS en el 3443, que el emulador alcanza con `adb reverse`), no una IP de la red.
   */
  apiUrl: 'http://localhost:3000/api',
};

/*
 * For easier debugging in development mode, you can import the following file
 * to ignore zone related error stack frames such as `zone.run`, `zoneDelegate.invokeTask`.
 *
 * This import should be commented out in production mode because it will have a negative impact
 * on performance if an error is thrown.
 */
// import 'zone.js/plugins/zone-error';  // Included with Angular CLI.
