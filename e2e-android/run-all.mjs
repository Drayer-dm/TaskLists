#!/usr/bin/env node
// Ejecuta las pruebas e2e de Android en SERIE, un emulador tras otro (el PC no aguanta dos a la vez).
//   npm run test:android                              -> los 3 emuladores
//   npm run test:android -- Tablet_API_34             -> solo los que se indiquen
//   node e2e-android/run-all.mjs Pixel_4_API_30 Tablet_API_34
import { execFileSync, spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const RAIZ = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const AVDS_POR_DEFECTO = ['Medium_Phone_API_37.0', 'Tablet_API_34', 'Pixel_4_API_30'];
const avds = process.argv.slice(2).length > 0 ? process.argv.slice(2) : AVDS_POR_DEFECTO;

// El nombre del AVD llega a una variable de entorno: solo se aceptan caracteres normales
for (const avd of avds) {
  if (!/^[A-Za-z0-9_.-]+$/.test(avd)) {
    console.error(`Nombre de AVD no válido: "${avd}"`);
    process.exit(2);
  }
}

const sdk = process.env.ANDROID_HOME ?? process.env.ANDROID_SDK_ROOT;
const ADB = sdk ? join(sdk, 'platform-tools', process.platform === 'win32' ? 'adb.exe' : 'adb') : 'adb';
// @wdio/cli solo exporta "." (no './package.json'), así que el ejecutable se busca en node_modules del repo
const WDIO_BIN = join(RAIZ, 'node_modules', '@wdio', 'cli', 'bin', 'wdio.js');
if (!existsSync(WDIO_BIN)) {
  console.error(`No se encontró WebdriverIO en ${WDIO_BIN}. Ejecuta npm install.`);
  process.exit(2);
}

function adb(...args) {
  // stderr se captura: los fallos esperables (emulador cerrándose) se tratan con try/catch sin ensuciar la salida
  return execFileSync(ADB, args, { encoding: 'utf8', timeout: 30_000, stdio: ['ignore', 'pipe', 'pipe'] }).trim();
}

/** Emuladores encendidos ahora: { serial, avd } */
function emuladoresEncendidos() {
  return adb('devices')
    .split(/\r?\n/)
    .map((linea) => linea.split(/\s+/))
    .filter(([serial, estado]) => serial?.startsWith('emulator-') && estado === 'device')
    .map(([serial]) => {
      let avd = '';
      try {
        avd = adb('-s', serial, 'emu', 'avd', 'name').split(/\r?\n/)[0].trim();
      } catch {
        // sin nombre: se tratará como desconocido
      }
      return { serial, avd };
    });
}

const esperar = (ms) => new Promise((resolver) => setTimeout(resolver, ms));

/** Apaga un emulador y espera a que desaparezca de `adb devices` */
async function apagar(serial) {
  try {
    adb('-s', serial, 'emu', 'kill');
  } catch {
    // ya estaba cerrándose
  }
  for (let i = 0; i < 60; i++) {
    if (!emuladoresEncendidos().some((e) => e.serial === serial)) return;
    await esperar(1000);
  }
  console.warn(`  Aviso: ${serial} sigue encendido tras 60 s.`);
}

function ejecutarWdio(avd) {
  return new Promise((resolver) => {
    const hijo = spawn(process.execPath, [WDIO_BIN, 'run', 'e2e-android/wdio.conf.ts'], {
      cwd: RAIZ,
      env: { ...process.env, AVD: avd },
      stdio: 'inherit',
    });
    hijo.once('error', () => resolver(1));
    hijo.once('exit', (codigo) => resolver(codigo ?? 1));
  });
}

const resultados = [];

for (const avd of avds) {
  console.log(`\n===== ${avd} =====`);
  const inicio = Date.now();
  const antes = emuladoresEncendidos();

  // Con otro emulador distinto encendido, Appium abriría un segundo y la RAM no alcanza
  const otros = antes.filter((e) => e.avd !== avd);
  if (otros.length > 0) {
    const nombres = otros.map((e) => `${e.serial} (${e.avd || 'AVD desconocido'})`).join(', ');
    console.error(`  OMITIDO: hay otro emulador encendido: ${nombres}. Ciérralo y vuelve a ejecutar.`);
    resultados.push({ AVD: avd, Resultado: 'OMITIDO', Duración: '-', Nota: `otro emulador encendido: ${nombres}` });
    continue;
  }

  const yaEstabaEncendido = antes.length > 0;
  let codigo = 1;
  try {
    codigo = await ejecutarWdio(avd);
  } finally {
    if (yaEstabaEncendido) {
      console.log('  El emulador ya estaba encendido antes de empezar: se deja encendido.');
    } else {
      for (const emulador of emuladoresEncendidos()) {
        console.log(`  Cerrando ${emulador.serial}...`);
        await apagar(emulador.serial);
      }
    }
  }
  const segundos = Math.round((Date.now() - inicio) / 1000);
  resultados.push({
    AVD: avd,
    Resultado: codigo === 0 ? 'OK' : 'FALLÓ',
    Duración: `${Math.floor(segundos / 60)} min ${segundos % 60} s`,
    Nota: codigo === 0 ? '' : `código de salida ${codigo}`,
  });
}

console.log('\nResultados por emulador:');
console.table(resultados);
process.exit(resultados.every((r) => r.Resultado === 'OK') ? 0 : 1);
