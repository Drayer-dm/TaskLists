import { driver } from '@wdio/globals';

import { adb, sessionUdid } from './adb';

/** Plaza de Armas de Santiago: la misma ubicación que usan las pruebas Playwright */
export const SANTIAGO = { latitude: -33.4378, longitude: -70.6505, altitude: 520 };

/**
 * Fija la ubicación GPS del emulador.
 * Primero con el comando nativo de Appium (setGeoLocation) y, si falla,
 * con la consola del emulador (`adb emu geo fix <longitud> <latitud> <altitud>`;
 * ojo: la longitud va primero).
 */
export async function setLocation(
  position: { latitude: number; longitude: number; altitude?: number } = SANTIAGO,
): Promise<void> {
  const { latitude, longitude, altitude = 0 } = position;
  try {
    await driver.setGeoLocation({ latitude, longitude, altitude });
  } catch {
    adb(sessionUdid(), 'emu', 'geo', 'fix', String(longitude), String(latitude), String(altitude));
  }
}
