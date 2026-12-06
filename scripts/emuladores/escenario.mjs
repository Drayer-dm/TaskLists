// Aplica un escenario simulado al emulador encendido.
//   node scripts/emuladores/escenario.mjs <escenario> [valores] [--pausa=ms]
import { fileURLToPath } from 'node:url';
import {
  ESCENARIOS,
  dormir,
  ejecutar,
  exigirHerramienta,
  herramientas,
  lanzar,
  parsearArgs,
  parsearEmuladores,
  planEscenario,
} from './lib.mjs';

async function main() {
  const { posicionales, opciones } = parsearArgs(process.argv.slice(2), ['pausa']);
  const [nombre, ...valores] = posicionales;
  if (!nombre) throw new Error(`Uso: escenario.mjs <escenario> [valores]\nEscenarios: ${ESCENARIOS.join(', ')}`);

  const adb = exigirHerramienta(herramientas().adb);
  if (!parsearEmuladores(ejecutar(adb, ['devices'])).some((e) => e.estado === 'device')) {
    throw new Error('No hay ningún emulador listo. Arráncalo con: npm run emu:arrancar -- <AVD>');
  }

  // "rotar" necesita saber la orientación actual para alternar.
  const rotacionActual =
    nombre === 'rotar' ? ejecutar(adb, ['shell', 'settings', 'get', 'system', 'user_rotation']) : undefined;
  const plan = planEscenario(nombre, {
    posicionales: valores,
    pausaMs: opciones.pausa === undefined ? undefined : opciones.pausa,
    rotacionActual,
  });

  console.log(plan.titulo);
  for (const paso of plan.pasos) {
    if (paso.pausaMs) {
      await dormir(paso.pausaMs);
      continue;
    }
    console.log(`  adb ${paso.adb.join(' ')}`);
    const salida = ejecutar(adb, paso.adb).trim();
    if (salida && salida !== 'OK') console.log(`    ${salida.replace(/\r?\n/g, '\n    ')}`);
  }
  console.log(`Para deshacerlo: ${plan.deshacer}`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await lanzar(main);
