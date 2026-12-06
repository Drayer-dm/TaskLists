import { Preferences } from '@capacitor/preferences';

/** Marca de que la limpieza ya se hizo en este dispositivo */
const DONE_KEY = 'limpieza:v2';

/** Claves del esquema anterior: cuentas locales PBKDF2 y tareas sin cifrar ("tasks:ana") */
function isLegacyKey(key: string): boolean {
  return key === 'users' || key === 'session' || key.startsWith('tasks:') || key.startsWith('tasks-deleted:');
}

/**
 * Limpieza única al actualizar: borra las cuentas locales y las tareas guardadas con el esquema
 * anterior (eran datos de prueba, sin cifrar). Las nuevas claves usan el uid de Firebase
 * ("tareas:v2:<uid>"), así que no se confunden con estas. Devuelve cuántas claves borró.
 */
export async function purgeLegacyData(): Promise<number> {
  if ((await Preferences.get({ key: DONE_KEY })).value) {
    return 0;
  }
  const { keys } = await Preferences.keys();
  const legacy = keys.filter(isLegacyKey);
  await Promise.all(legacy.map((key) => Preferences.remove({ key })));
  await Preferences.set({ key: DONE_KEY, value: new Date().toISOString() });
  return legacy.length;
}
