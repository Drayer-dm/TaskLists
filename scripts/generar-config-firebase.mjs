// Genera src/environments/firebase.generated.ts (ignorado por git) con la configuración de Firebase.
//
//   node scripts/generar-config-firebase.mjs                 → desarrollo y pruebas
//   node scripts/generar-config-firebase.mjs --produccion    → compilación de producción (la del APK)
//   node scripts/generar-config-firebase.mjs --demo          → proyecto de demostración + emulador (ignora .env)
//
// Origen de los datos: variables de entorno y, si existe, el archivo .env (ver .env.example).
//   - Desarrollo: si falta alguna variable, usa el proyecto de demostración "demo-tasklist" con el
//     emulador de Firebase Auth, así el repo compila y pasa las pruebas sin ninguna cuenta real.
//   - Producción: si falta alguna variable, FALLA con un mensaje claro. Nunca usa el emulador.
// La apiKey web de Firebase no es secreta, pero por la regla del proyecto no se sube a git.
import { existsSync } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const RAIZ = fileURLToPath(new URL('..', import.meta.url));
export const SALIDA = resolve(RAIZ, 'src/environments/firebase.generated.ts');
const ENV = resolve(RAIZ, '.env');

const CLAVES = ['FIREBASE_API_KEY', 'FIREBASE_AUTH_DOMAIN', 'FIREBASE_PROJECT_ID', 'FIREBASE_APP_ID'];

/** Configuración de demostración: solo sirve con el emulador (no hay proyecto real detrás) */
export const DEMO = {
  apiKey: 'demo-api-key',
  authDomain: 'demo-tasklist.firebaseapp.com',
  projectId: 'demo-tasklist',
  appId: '1:000000000000:web:demo',
};

/** Texto de un valor como literal de TypeScript (JSON.stringify escapa comillas, barras y saltos de línea) */
const literal = (valor) => JSON.stringify(valor);

/**
 * Calcula la configuración a partir de las variables. Devuelve { config } o { error }.
 * `entorno` es un objeto tipo process.env (así se puede probar sin tocar el entorno real).
 */
export function resolverConfig(entorno, produccion) {
  const valor = (clave) => (entorno[clave] ?? '').trim();
  const faltan = CLAVES.filter((clave) => !valor(clave));
  const emulador = valor('FIREBASE_USE_EMULATOR').toLowerCase() === 'true';

  if (produccion) {
    if (faltan.length > 0) {
      return {
        error:
          `Falta la configuración de Firebase para la compilación de producción: ${faltan.join(', ')}.\n` +
          'Copia .env.example a .env y rellena los valores del proyecto real (consola de Firebase → ' +
          'Configuración del proyecto → Tus apps → Web). La producción nunca usa el proyecto de demostración.',
      };
    }
    if (emulador) {
      return {
        error: 'FIREBASE_USE_EMULATOR=true no es válido en producción. Ponlo en false (o bórralo) para compilar.',
      };
    }
    if (valor('FIREBASE_PROJECT_ID').startsWith('demo-')) {
      return {
        error: 'FIREBASE_PROJECT_ID es un proyecto de demostración (demo-*): en producción hace falta el real.',
      };
    }
  }

  const completo = faltan.length === 0;
  // Mismas reglas que la API (api/server.mjs, configurarFirebase): ante una configuración dudosa, error
  if (!completo && faltan.length < CLAVES.length) {
    return {
      error:
        `Configuración de Firebase incompleta (faltan ${faltan.join(', ')}). ` +
        'Rellena todas las variables o ninguna (sin ninguna se usa el proyecto de demostración con el emulador).',
    };
  }
  if (completo && emulador && !valor('FIREBASE_PROJECT_ID').startsWith('demo-')) {
    return {
      error:
        'FIREBASE_USE_EMULATOR=true solo vale con un proyecto de demostración (demo-*): el emulador acepta tokens ' +
        'sin firma y la API lo rechaza con un proyecto real. Ponlo en false o usa npm run config:firebase -- --demo.',
    };
  }
  const base = completo
    ? {
        apiKey: valor('FIREBASE_API_KEY'),
        authDomain: valor('FIREBASE_AUTH_DOMAIN'),
        projectId: valor('FIREBASE_PROJECT_ID'),
        appId: valor('FIREBASE_APP_ID'),
      }
    : DEMO;
  // Sin configuración real no hay otra opción que el emulador; con ella, solo si se pide
  const useEmulator = !produccion && (emulador || !completo);
  return { config: { ...base, useEmulator, modo: produccion ? 'produccion' : 'desarrollo' } };
}

export function generarTexto(config) {
  return `// ARCHIVO GENERADO por scripts/generar-config-firebase.mjs: no se edita ni se sube a git.
// Se vuelve a crear con npm start, npm run build, npm run test:unit y npm run lint.
export const firebaseConfig: {
  apiKey: string;
  authDomain: string;
  projectId: string;
  appId: string;
  /** Usar el emulador de Firebase Auth (solo desarrollo) */
  useEmulator: boolean;
  /** Para qué compilación se generó: la producción rechaza una configuración de desarrollo */
  modo: 'desarrollo' | 'produccion';
} = {
  apiKey: ${literal(config.apiKey)},
  authDomain: ${literal(config.authDomain)},
  projectId: ${literal(config.projectId)},
  appId: ${literal(config.appId)},
  useEmulator: ${config.useEmulator},
  modo: ${literal(config.modo)},
};
`;
}

async function main() {
  const produccion = process.argv.includes('--produccion');
  // --demo: fuerza el proyecto de demostración con el emulador aunque exista .env (pruebas e2e web)
  const demo = process.argv.includes('--demo');
  if (produccion && demo) {
    console.error('\nERROR: --demo no se puede usar con --produccion.\n');
    process.exit(1);
  }
  if (!demo && existsSync(ENV)) {
    // loadEnvFile no pisa las variables que ya existan en el entorno
    process.loadEnvFile(ENV);
  }
  const { config, error } = resolverConfig(demo ? {} : process.env, produccion);
  if (error) {
    console.error(`\nERROR: ${error}\n`);
    process.exit(1);
  }
  await mkdir(dirname(SALIDA), { recursive: true });
  await writeFile(SALIDA, generarTexto(config), 'utf8');
  const resumen = config.useEmulator ? 'proyecto de demostración + emulador' : `proyecto ${config.projectId}`;
  console.log(`Configuración de Firebase (${config.modo}): ${resumen}`);
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  await main();
}
