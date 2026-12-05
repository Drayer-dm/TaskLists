import type { Options } from '@wdio/types';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

import { adb, sessionUdid } from './helpers/adb';
import { API_HTTPS_PORT, startApi, stopApi } from './helpers/api';
import { waitForAppWebview } from './helpers/context';

/*
 * Pruebas e2e de la app en un emulador Android con Appium + WebdriverIO.
 * Se ejecuta SIEMPRE desde la raíz del repositorio (los scripts de package.json lo hacen):
 *   $env:AVD='Tablet_API_34'; npm run test:android:one      (PowerShell)
 *   AVD=Tablet_API_34 npm run test:android:one              (Linux)
 *   npm run test:android                                     (los 3 emuladores, en serie)
 */

const RAIZ = process.cwd();

/** Emulador a usar (nombre del AVD). Por defecto el de Android 17, el único con un WebView actual. */
const AVD = process.env['AVD'] ?? 'Medium_Phone_API_37.0';

/** APK de depuración ya compilado (npm run build && npx cap sync android && gradlew assembleDebug) */
const APK = resolve(RAIZ, 'android/app/build/outputs/apk/debug/app-debug.apk');

/** Carpeta de logs (ignorada por git) */
const DIR_LOGS = resolve(RAIZ, 'e2e-android/logs');

/**
 * Margen para que el WebView de la app tenga página al empezar cada sesión (incidencia P3):
 * tras un arranque en frío del emulador el sistema está ocupado y el primer WebView puede
 * tardar más de los 60 s que usa switchToWebview(). Así las specs ya lo encuentran listo.
 */
const ESPERA_WEBVIEW_MS = 240_000;

export const config: Options.Testrunner & { capabilities: WebdriverIO.Capabilities[] } = {
  runner: 'local',
  specs: [resolve(RAIZ, 'e2e-android/specs/**/*.e2e.ts')],
  // Un solo emulador a la vez: una sesión, un spec tras otro
  maxInstances: 1,

  capabilities: [
    {
      platformName: 'Android',
      'appium:automationName': 'UiAutomator2',
      // Appium arranca este AVD si aún no está encendido
      'appium:avd': AVD,
      'appium:app': APK,
      // Se prueban los diálogos de permiso: nada se concede de antemano
      'appium:autoGrantPermissions': false,
      // Cada spec empieza con la app recién instalada y sin permisos recordados
      'appium:fullReset': true,
      // Arranque en frío del emulador: puede tardar varios minutos
      'appium:avdLaunchTimeout': 300_000,
      'appium:avdReadyTimeout': 300_000,
      'appium:adbExecTimeout': 60_000,
      'appium:androidInstallTimeout': 180_000,
      'appium:uiautomator2ServerInstallTimeout': 120_000,
      'appium:uiautomator2ServerLaunchTimeout': 120_000,
      'appium:newCommandTimeout': 300,
      // Que getContexts() solo liste WebViews que ya tienen una página cargada
      'appium:ensureWebviewsHavePages': true,
      'appium:nativeWebScreenshot': true,
    },
  ],

  logLevel: 'info',
  outputDir: resolve(RAIZ, 'e2e-android/logs'),
  waitforTimeout: 15_000,
  // La sesión espera al arranque del emulador: el valor por defecto (120 s) se queda corto
  connectionRetryTimeout: 600_000,
  connectionRetryCount: 1,

  services: [
    [
      'appium',
      {
        // Usa el Appium instalado globalmente (`appium` en el PATH)
        command: 'appium',
        logPath: resolve(RAIZ, 'e2e-android/logs'),
        args: {
          // Appium solo en loopback: sin esto escucha en todas las interfaces de la red
          address: '127.0.0.1',
          // ÚNICA función insegura permitida: que Appium descargue el chromedriver que
          // corresponde a la versión de WebView de cada emulador (113, 83, 145...). Sin
          // ella no se puede entrar al contexto WEBVIEW de los emuladores antiguos.
          // Solo afecta a ese driver y no abre ninguna otra puerta (adb_shell, etc.).
          allowInsecure: 'uiautomator2:chromedriver_autodownload',
        },
        appiumStartTimeout: 60_000,
      },
    ],
  ],

  framework: 'mocha',
  reporters: ['spec'],
  mochaOpts: {
    ui: 'bdd',
    timeout: 240_000,
  },

  /** Levanta la API propia (si no está ya) antes de empezar */
  async onPrepare() {
    await startApi();
  },

  /** Apaga la API solo si la levantó este mismo proceso */
  onComplete() {
    stopApi();
  },

  /**
   * Antes de cada spec: que el emulador llegue a la API del PC por https://localhost:3443.
   * El 3000 (HTTP) ya no se redirige: la app ya no usa HTTP y Android lo bloquearía igualmente.
   */
  async before() {
    const udid = sessionUdid();
    adb(udid, 'reverse', `tcp:${API_HTTPS_PORT}`, `tcp:${API_HTTPS_PORT}`);

    // Espera de preparación (P3): ver ESPERA_WEBVIEW_MS
    try {
      const ms = await waitForAppWebview(ESPERA_WEBVIEW_MS);
      console.log(`[preparación] WebView de la app listo en ${(ms / 1000).toFixed(1).replace('.', ',')} s`);
    } catch (error) {
      const original = error instanceof Error ? error.message : String(error);
      let archivo = 'no se pudo guardar Logcat';
      try {
        mkdirSync(DIR_LOGS, { recursive: true });
        const fecha = new Date().toISOString().replace(/:/g, '-');
        const ruta = join(DIR_LOGS, `webview-timeout-${fecha}.txt`);
        writeFileSync(ruta, adb(udid, 'logcat', '-d', '-t', '500'), 'utf8');
        archivo = `Logcat guardado en ${ruta}`;
      } catch {
        // Si Logcat falla, no se tapa el error original
      }
      throw new Error(
        `El WebView de la app no estuvo listo tras ${ESPERA_WEBVIEW_MS / 1000} s (${archivo}). Error original: ${original}`,
        { cause: error },
      );
    }
  },
};
