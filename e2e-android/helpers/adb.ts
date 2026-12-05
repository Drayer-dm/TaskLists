import { browser } from '@wdio/globals';
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';

/*
 * Llamadas directas a `adb` (no pasan por Appium, así que no necesitan
 * ninguna función "insegura" de Appium como adb_shell).
 */

/** Ruta de adb: la del SDK si ANDROID_HOME está definido; si no, el `adb` del PATH */
function adbPath(): string {
  const sdk = process.env['ANDROID_HOME'] ?? process.env['ANDROID_SDK_ROOT'];
  if (!sdk) {
    return 'adb';
  }
  return join(sdk, 'platform-tools', process.platform === 'win32' ? 'adb.exe' : 'adb');
}

/** Ejecuta `adb -s <udid> ...args` y devuelve la salida */
export function adb(udid: string, ...args: string[]): string {
  return execFileSync(adbPath(), ['-s', udid, ...args], { encoding: 'utf8', timeout: 30_000 }).trim();
}

/** Identificador del dispositivo de la sesión actual (por ejemplo "emulator-5554") */
export function sessionUdid(): string {
  const caps = browser.capabilities as unknown as Record<string, unknown>;
  const udid = caps['appium:deviceUDID'] ?? caps['deviceUDID'] ?? caps['udid'];
  if (typeof udid !== 'string' || !udid) {
    throw new Error('La sesión no informa el UDID del dispositivo (capacidad deviceUDID).');
  }
  return udid;
}
