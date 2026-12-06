import { expect } from '@wdio/globals';

import { loginWithTestAccount } from '../helpers/auth';
import { switchToWebview } from '../helpers/context';
import { setLocation } from '../helpers/gps';
import { permitir } from '../helpers/permisos';
import { filaTarea, llenarYAgregar, responderExplicacion } from '../helpers/tareas';

describe('GPS', () => {
  it('con una ubicación simulada, la tarea muestra dónde se creó', async () => {
    await setLocation(); // Plaza de Armas de Santiago
    await switchToWebview();
    await loginWithTestAccount();

    await llenarYAgregar('Tarea con GPS', 'Creada en Santiago');
    // 1) explicación de la app; 2) diálogo nativo de Android (vuelve solo al WebView)
    await responderExplicacion('continuar');
    await permitir();

    const fila = filaTarea('Tarea con GPS');
    await fila.waitForExist({ timeout: 30_000 });
    const ubicacion = fila.$('app-location');
    await ubicacion.waitForExist({ timeout: 30_000, timeoutMsg: 'La tarea se creó sin ubicación' });
    // En el teléfono la fila nueva queda bajo el formulario, fuera de la pantalla, y WebDriver
    // solo lee el texto visible (fuera de pantalla devuelve ""): hay que desplazarse hasta ella.
    await ubicacion.scrollIntoView();
    // Se tolera una pequeña variación del GPS del emulador (la prueba web exige -33.43780, -70.65050)
    await expect(ubicacion).toHaveText(expect.stringMatching(/-33\.437\d\d, -70\.650\d\d/));
  });
});
