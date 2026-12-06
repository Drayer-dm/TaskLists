import { Preferences } from '@capacitor/preferences';

import { purgeLegacyData } from './legacy-cleanup';

// Preferences guarda en localStorage en las pruebas
describe('purgeLegacyData', () => {
  async function keys(): Promise<string[]> {
    return (await Preferences.keys()).keys.sort();
  }

  beforeEach(() => {
    localStorage.clear();
  });

  it('borra cuentas, sesión y tareas del esquema anterior y conserva el resto', async () => {
    for (const key of [
      'users',
      'session',
      'tasks:ana',
      'tasks:pedro',
      'tasks-deleted:ana',
      'tareas:v2:uid-1',
      'tareas-borradas:v2:uid-1',
    ]) {
      await Preferences.set({ key, value: 'x' });
    }

    expect(await purgeLegacyData()).toBe(5);

    expect(await keys()).toEqual(['limpieza:v2', 'tareas-borradas:v2:uid-1', 'tareas:v2:uid-1']);
  });

  it('se hace una sola vez: después no toca nada', async () => {
    await purgeLegacyData();
    await Preferences.set({ key: 'tasks:ana', value: 'x' });

    expect(await purgeLegacyData()).toBe(0);
    expect(await keys()).toContain('tasks:ana');
  });

  it('sin datos antiguos no borra nada y deja la marca', async () => {
    expect(await purgeLegacyData()).toBe(0);
    expect(await keys()).toEqual(['limpieza:v2']);
  });
});
