import { $, driver, expect } from '@wdio/globals';
import { writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { adb, sessionUdid } from '../helpers/adb';
import { loginWithTestAccount } from '../helpers/auth';
import { tomarFotoConCamaraDelSistema } from '../helpers/camara';
import { switchToWebview } from '../helpers/context';
import { permitir } from '../helpers/permisos';
import {
  agregarTarea,
  botonTomarFoto,
  filaTarea,
  llenarTarea,
  responderExplicacion,
  ventanaExplicacion,
} from '../helpers/tareas';

describe('Cámara', () => {
  // Si la prueba falla, se guarda la pantalla nativa (permisos y cámara cambian según la versión de Android)
  afterEach(async function () {
    if (this.currentTest?.state !== 'failed') return;
    try {
      await driver.switchContext('NATIVE_APP');
      const api = String((driver.capabilities as Record<string, unknown>)['deviceApiLevel'] ?? 'x');
      const ruta = resolve(process.cwd(), 'e2e-android', 'logs', `camara-fallo-api${api}.xml`);
      writeFileSync(ruta, await driver.getPageSource(), 'utf8');
      console.log(`[cámara] pantalla al fallar guardada en ${ruta}`);
    } catch {
      // diagnóstico opcional: no tapa el error de la prueba
    }
  });

  it('toma una foto con la cámara del sistema y la adjunta a la tarea', async () => {
    await switchToWebview();
    await loginWithTestAccount();

    await llenarTarea('Tarea con foto', 'Foto de la cámara del emulador');

    // "Tomar foto": 1) explicación de la app; 2) permiso nativo de cámara ("mientras se usa")
    const tomarFoto = botonTomarFoto();
    await tomarFoto.waitForClickable({ timeout: 10_000 });
    await tomarFoto.click();
    const explicacion = ventanaExplicacion();
    await explicacion.waitForExist({ timeout: 15_000 });
    await expect(explicacion).toHaveText('Cámara', { containing: true, ignoreCase: true });
    await responderExplicacion('continuar');
    await permitir();

    // 3) La app de cámara del sistema (contexto nativo) y vuelta a la app
    await tomarFotoConCamaraDelSistema();
    await switchToWebview();

    // 4) La miniatura del formulario tiene la foto (JPEG ya reducido por la app)
    const miniatura = $('app-home app-photo-thumb img');
    await miniatura.waitForExist({ timeout: 30_000, timeoutMsg: 'La foto no quedó adjunta en el formulario' });
    await esperarJpeg(miniatura);

    // 5) Al agregar, la app pregunta por la ubicación (otro permiso): se omite con "Ahora no"
    await agregarTarea();
    await responderExplicacion('ahora-no');

    const fila = filaTarea('Tarea con foto');
    await fila.waitForExist({ timeout: 30_000 });
    const fotoFila = fila.$('app-photo-thumb img');
    await fotoFila.waitForExist({ timeout: 15_000, timeoutMsg: 'La fila de la tarea no muestra la foto' });
    await fotoFila.scrollIntoView();
    await esperarJpeg(fotoFila);

    // 6) Seguridad (bitácora D12): la foto original de la cámara (sin cifrar) no queda en la app.
    //    `run-as` funciona porque el APK de pruebas es de depuración.
    const restos = adb(
      sessionUdid(),
      'shell',
      'run-as',
      'io.ionic.starter',
      'find',
      'cache',
      'files',
      '-iname',
      '*.jp*g',
    ).trim();
    expect(restos).toBe('');
  });
});

/** Espera a que el `src` de la imagen sea un data URL JPEG */
async function esperarJpeg(imagen: ReturnType<typeof $>): Promise<void> {
  await imagen.waitUntil(async () => ((await imagen.getAttribute('src')) ?? '').startsWith('data:image/jpeg'), {
    timeout: 15_000,
    timeoutMsg: 'El src de la foto no es un data:image/jpeg',
  });
}
