import { $, expect } from '@wdio/globals';

import { loginWithTestAccount } from '../helpers/auth';
import { switchToWebview } from '../helpers/context';
import { denegar } from '../helpers/permisos';
import { filaTarea, llenarYAgregar, responderExplicacion, ventanaExplicacion } from '../helpers/tareas';

describe('Permiso de ubicación denegado', () => {
  it('la app explica el permiso y, si se deniega, crea la tarea sin ubicación', async () => {
    await switchToWebview();
    await loginWithTestAccount();

    await llenarYAgregar('Tarea sin GPS', 'Permiso denegado');

    // Explicación previa de la app (textos de e2e/peripherals.spec.ts)
    const explicacion = ventanaExplicacion();
    await explicacion.waitForExist({ timeout: 15_000 });
    // ignoreCase: la ventana puede mostrar el encabezado en mayúsculas por CSS
    await expect(explicacion).toHaveText('Permiso de ubicación', { containing: true, ignoreCase: true });
    await expect(explicacion).toHaveText('nunca en segundo plano', { containing: true, ignoreCase: true });
    await responderExplicacion('continuar');

    // Diálogo nativo: "Denegar"
    await denegar();

    const fila = filaTarea('Tarea sin GPS');
    await fila.waitForExist({ timeout: 30_000 });
    await expect(fila.$('app-location')).not.toExist();
    await expect($('app-home')).toBeExisting();
  });
});
