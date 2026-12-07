// Arranca un AVD, espera al fin del arranque, lo desbloquea y prepara el túnel a la API.
//   node scripts/emuladores/arrancar.mjs <AVD> [--sin-ventana] [--instalar-apk] [--timeout=segundos]
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  argsEmulador,
  dormir,
  ejecutar,
  exigirHerramienta,
  herramientas,
  lanzar,
  parsearArgs,
  parsearEmuladores,
  validarAvd,
} from './lib.mjs';

const APK = resolve(import.meta.dirname, '../../android/app/build/outputs/apk/debug/app-debug.apk');

async function main() {
  const { posicionales, opciones } = parsearArgs(process.argv.slice(2), ['sin-ventana', 'instalar-apk', 'timeout']);
  if (posicionales.length !== 1)
    throw new Error('Uso: arrancar.mjs <AVD> [--sin-ventana] [--instalar-apk] [--timeout=segundos]');
  const nombre = validarAvd(posicionales[0]);
  const limiteS = opciones.timeout === undefined ? 240 : Number(opciones.timeout);
  if (!Number.isInteger(limiteS) || limiteS < 30 || limiteS > 900)
    throw new Error('--timeout debe ser un entero entre 30 y 900 segundos');

  const h = herramientas();
  const adb = exigirHerramienta(h.adb);
  const emulador = exigirHerramienta(h.emulator);
  if (opciones['instalar-apk'] && !existsSync(APK)) {
    throw new Error(
      `No existe ${APK}. Compila antes: npm run build && npx cap sync android && (cd android && ./gradlew assembleDebug)`,
    );
  }

  ejecutar(adb, ['start-server']);
  const encendidos = parsearEmuladores(ejecutar(adb, ['devices']));
  if (encendidos.length) {
    throw new Error(
      `Ya hay un emulador encendido (${encendidos.map((e) => `${e.serie} ${e.estado}`).join(', ')}). ` +
        'El PC tiene la RAM justa: solo uno a la vez. Ciérralo antes (adb emu kill).',
    );
  }

  const inicio = Date.now();
  console.log(`Arrancando ${nombre}...`);
  spawn(emulador, argsEmulador(nombre, Boolean(opciones['sin-ventana'])), { detached: true, stdio: 'ignore' }).unref();

  let listo = false;
  while (Date.now() - inicio < limiteS * 1000) {
    await dormir(3000);
    try {
      if (ejecutar(adb, ['shell', 'getprop', 'sys.boot_completed'], { timeout: 8000 }).trim() === '1') {
        listo = true;
        break;
      }
    } catch {
      // adb aún no ve el dispositivo o no responde: se reintenta.
    }
  }
  if (!listo)
    throw new Error(
      `El emulador no terminó de arrancar en ${limiteS} s. Mira la ventana o prueba con un tiempo mayor.`,
    );

  // Tras un arranque en frío la pantalla queda bloqueada.
  ejecutar(adb, ['shell', 'input', 'keyevent', 'KEYCODE_WAKEUP']);
  ejecutar(adb, ['shell', 'wm', 'dismiss-keyguard']);
  ejecutar(adb, ['reverse', 'tcp:3443', 'tcp:3443']);
  console.log('Pantalla desbloqueada y túnel listo: tcp:3443 -> API del PC.');

  if (opciones['instalar-apk']) {
    // sys.boot_completed=1 no garantiza que el gestor de paquetes ya responda ("Can't find service:
    // package" e install colgado justo después del arranque): se espera a que conteste.
    const inicioPm = Date.now();
    while (Date.now() - inicioPm < 120_000) {
      try {
        if (ejecutar(adb, ['shell', 'pm', 'path', 'android'], { timeout: 8000 }).includes('package:')) break;
      } catch {
        // aún no responde: se reintenta
      }
      await dormir(3000);
    }
    console.log('Instalando el APK...');
    try {
      console.log(ejecutar(adb, ['install', '-r', APK], { timeout: 240000 }).trim());
    } catch (error) {
      console.log(`La instalación falló (${error.message.split('\n')[0]}); se reintenta una vez...`);
      await dormir(10000);
      console.log(ejecutar(adb, ['install', '-r', APK], { timeout: 240000 }).trim());
    }
  }
  console.log(`Listo en ${((Date.now() - inicio) / 1000).toFixed(1)} s. Para apagarlo: adb emu kill`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await lanzar(main);
