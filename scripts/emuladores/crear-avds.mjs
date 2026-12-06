// Crea (o revisa) los AVD de la matriz y deja su config.ini como manda MATRIZ.
//   node scripts/emuladores/crear-avds.mjs [AVD...] [--comprobar] [--forzar]
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  MATRIZ,
  NOMBRES_AVD,
  aplicarConfig,
  argsCrearAvd,
  carpetaAvd,
  comandoInstalarImagen,
  diferenciasConfig,
  ejecutar,
  exigirHerramienta,
  herramientas,
  lanzar,
  parsearArgs,
  parsearInstalados,
  validarAvd,
} from './lib.mjs';

/** Carpeta .avd real de un AVD: la dice el "path=" de su .ini (p. ej. Medium_Phone.avd). */
function carpetaDe(nombre) {
  const ini = join(carpetaAvd(), `${nombre}.ini`);
  if (!existsSync(ini)) return null;
  const linea = readFileSync(ini, 'utf8')
    .split(/\r?\n/)
    .find((l) => l.startsWith('path='));
  const ruta = linea ? linea.slice(5).trim() : join(carpetaAvd(), `${nombre}.avd`);
  return existsSync(join(ruta, 'config.ini')) ? ruta : null;
}

function mostrarDifs(difs) {
  for (const d of difs) console.log(`    ${d.clave}: ${d.antes ?? '(falta)'} -> ${d.despues}`);
}

async function main() {
  const { posicionales, opciones } = parsearArgs(process.argv.slice(2), ['comprobar', 'forzar']);
  const nombres = posicionales.length ? posicionales.map(validarAvd) : NOMBRES_AVD;
  const comprobar = Boolean(opciones.comprobar);
  const forzar = Boolean(opciones.forzar);
  if (comprobar && forzar) throw new Error('--comprobar no modifica nada: no se combina con --forzar.');

  const h = herramientas();
  const instalados = parsearInstalados(ejecutar(exigirHerramienta(h.sdkmanager), ['--list_installed']));
  let hayProblemas = false;

  for (const nombre of nombres) {
    const m = MATRIZ[nombre];
    console.log(`\n== ${nombre} (${m.device})`);
    if (!instalados.has(m.imagen)) {
      hayProblemas = true;
      console.log(`  Falta la imagen del sistema. Instálala tú con:\n    ${comandoInstalarImagen(m.imagen)}`);
      if (!carpetaDe(nombre)) continue;
    }

    let carpeta = carpetaDe(nombre);
    if (!carpeta && comprobar) {
      hayProblemas = true;
      console.log('  No existe.');
      continue;
    }
    if (!carpeta || forzar) {
      console.log(carpeta ? '  Recreando (--forzar)...' : '  Creando...');
      ejecutar(exigirHerramienta(h.avdmanager), argsCrearAvd(nombre, forzar), { input: 'no\n' });
      carpeta = carpetaDe(nombre);
      if (!carpeta) throw new Error(`avdmanager no dejó el config.ini de ${nombre}`);
    }

    const ruta = join(carpeta, 'config.ini');
    const texto = readFileSync(ruta, 'utf8');
    if (comprobar) {
      const difs = diferenciasConfig(texto, m.config);
      if (difs.length) {
        hayProblemas = true;
        console.log(`  ${difs.length} diferencia(s) con la matriz:`);
        mostrarDifs(difs);
      } else console.log('  OK: el config.ini coincide con la matriz.');
      continue;
    }
    const { texto: nuevo, cambios } = aplicarConfig(texto, m.config);
    if (cambios.length) {
      writeFileSync(ruta, nuevo);
      console.log(`  config.ini corregido (${cambios.length} cambio(s)):`);
      mostrarDifs(cambios);
    } else console.log('  OK: el config.ini ya coincidía con la matriz.');
  }

  if (comprobar && hayProblemas) process.exitCode = 1;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await lanzar(main);
