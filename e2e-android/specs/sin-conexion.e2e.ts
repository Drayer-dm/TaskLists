import { $, expect } from '@wdio/globals';

import { adb, sessionUdid } from '../helpers/adb';
import { loginWithTestAccount } from '../helpers/auth';
import { switchToWebview } from '../helpers/context';
import { filaTarea, llenarYAgregar, responderExplicacion } from '../helpers/tareas';

/*
 * Se corta la red con `svc wifi|data disable` (adb directo, sin funciones inseguras
 * de Appium). El túnel `adb reverse` a la API NO depende de la red de Android, pero
 * la app decide por el plugin Network (ConnectivityManager): al informar "sin
 * conexión" no intenta sincronizar, y al volver la red sí.
 * Es la prueba más frágil del conjunto: si en algún emulador el cambio de red no se
 * refleja, cámbiala a describe.skip y anótalo en el README.
 */

function red(activada: boolean): void {
  const estado = activada ? 'enable' : 'disable';
  const udid = sessionUdid();
  adb(udid, 'shell', 'svc', 'wifi', estado);
  adb(udid, 'shell', 'svc', 'data', estado);
}

describe('Sin conexión', () => {
  after(() => {
    // Pase lo que pase, el emulador no debe quedarse sin red
    red(true);
  });

  it('guarda la tarea en local sin red y la sincroniza al volver la conexión', async () => {
    await switchToWebview();
    await loginWithTestAccount();

    // Primera sincronización con red
    const estado = $('app-sync-status');
    await expect(estado).toHaveText(expect.stringContaining('Sincronizado'), { wait: 30_000 });

    red(false);
    await llenarYAgregar('Tarea sin red', 'Se guarda en el dispositivo');
    // Sin ubicación: así no aparece ningún diálogo nativo en esta prueba
    await responderExplicacion('ahora-no');

    await filaTarea('Tarea sin red').waitForExist({ timeout: 15_000 });
    await expect(estado).toHaveText(expect.stringContaining('Sin conexión'), { wait: 30_000 });

    red(true);
    await expect(estado).toHaveText(expect.stringContaining('Sincronizado'), { wait: 90_000 });
    await expect(filaTarea('Tarea sin red')).toBeExisting();
  });
});
