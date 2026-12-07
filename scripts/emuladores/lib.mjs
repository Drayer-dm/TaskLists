// Utilidades comunes de los scripts de emuladores (sin dependencias).
// Las funciones "puras" (sin efectos) se prueban en lib.test.mjs.
import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

const WIN = process.platform === 'win32';

// ---------------------------------------------------------------------------
// Matriz de AVD: única fuente de verdad (imagen, device y config.ini esperado)
// ---------------------------------------------------------------------------
const COMUN = {
  'PlayStore.enabled': 'true',
  'hw.ramSize': '2048',
  'hw.gpu.enabled': 'yes',
  'hw.gpu.mode': 'auto',
  'hw.keyboard': 'yes',
  'hw.camera.back': 'virtualscene',
  'hw.camera.front': 'emulated',
};

export const MATRIZ = Object.freeze({
  'Medium_Phone_API_37.0': {
    device: 'medium_phone',
    imagen: 'system-images;android-37.0;google_apis_playstore;x86_64',
    config: { ...COMUN, 'hw.lcd.width': '1080', 'hw.lcd.height': '2400', 'hw.lcd.density': '420' },
  },
  Tablet_API_34: {
    device: 'medium_tablet',
    imagen: 'system-images;android-34-ext8;google_apis_playstore;x86_64',
    config: { ...COMUN, 'hw.lcd.width': '2560', 'hw.lcd.height': '1600', 'hw.lcd.density': '320' },
  },
  Pixel_4_API_30: {
    device: 'pixel_4',
    imagen: 'system-images;android-30;google_apis_playstore;x86_64',
    config: {
      ...COMUN,
      'hw.lcd.width': '1080',
      'hw.lcd.height': '2280',
      'hw.lcd.density': '440',
      // En Android 11 la cámara "virtualscene" cierra el dispositivo al disparar ("CameraDevice was already
      // closed", bitácora P8): la trasera usa la cámara sintética "emulated", con la que la prueba de cámara pasa.
      'hw.camera.back': 'emulated',
    },
  },
});

export const NOMBRES_AVD = Object.freeze(Object.keys(MATRIZ));

// ---------------------------------------------------------------------------
// Validación de entradas (lista blanca / regex estrictas)
// ---------------------------------------------------------------------------
const RE_NOMBRE_AVD = /^[A-Za-z0-9_.-]{1,64}$/;
const RE_NUMERO = /^-?\d{1,4}(\.\d{1,8})?$/;
const RE_ENTERO = /^\d{1,6}$/;

export function validarAvd(nombre) {
  if (typeof nombre !== 'string' || !RE_NOMBRE_AVD.test(nombre)) {
    throw new Error(`Nombre de AVD no válido: ${JSON.stringify(nombre)}`);
  }
  if (!Object.hasOwn(MATRIZ, nombre)) {
    throw new Error(`AVD desconocido: "${nombre}". Los permitidos son: ${NOMBRES_AVD.join(', ')}`);
  }
  return nombre;
}

export function validarNivelBateria(valor) {
  const texto = String(valor);
  if (!RE_ENTERO.test(texto) || Number(texto) > 100) {
    throw new Error(`Nivel de batería no válido: ${JSON.stringify(valor)} (debe ser un entero entre 0 y 100)`);
  }
  return Number(texto);
}

export function validarCoordenadas(lat, lon) {
  const a = String(lat);
  const o = String(lon);
  if (!RE_NUMERO.test(a) || !RE_NUMERO.test(o)) {
    throw new Error(`Coordenadas no válidas: lat=${JSON.stringify(lat)} lon=${JSON.stringify(lon)}`);
  }
  if (Math.abs(Number(a)) > 90) throw new Error(`Latitud fuera de rango (-90 a 90): ${a}`);
  if (Math.abs(Number(o)) > 180) throw new Error(`Longitud fuera de rango (-180 a 180): ${o}`);
  return { lat: Number(a), lon: Number(o) };
}

export function validarPausaMs(valor) {
  const texto = String(valor);
  if (!RE_ENTERO.test(texto) || Number(texto) < 100 || Number(texto) > 60000) {
    throw new Error(`Pausa no válida: ${JSON.stringify(valor)} (entre 100 y 60000 ms)`);
  }
  return Number(texto);
}

/** Separa posicionales y opciones (--clave, --clave=valor). Admite números negativos como posicionales. */
export function parsearArgs(argv, permitidas = []) {
  const posicionales = [];
  const opciones = {};
  for (const arg of argv) {
    if (arg.startsWith('--')) {
      const [clave, ...resto] = arg.slice(2).split('=');
      if (!permitidas.includes(clave)) {
        throw new Error(
          `Opción desconocida: --${clave}. Permitidas: ${permitidas.map((p) => `--${p}`).join(', ') || '(ninguna)'}`,
        );
      }
      opciones[clave] = resto.length ? resto.join('=') : true;
    } else {
      posicionales.push(arg);
    }
  }
  return { posicionales, opciones };
}

// ---------------------------------------------------------------------------
// config.ini
// ---------------------------------------------------------------------------
/** Convierte un config.ini en un Map clave -> valor (última aparición gana). */
export function parsearConfig(texto) {
  const mapa = new Map();
  for (const linea of texto.split(/\r?\n/)) {
    const i = linea.indexOf('=');
    if (i > 0 && !linea.startsWith('#')) mapa.set(linea.slice(0, i).trim(), linea.slice(i + 1).trim());
  }
  return mapa;
}

/** Diferencias entre el config.ini y lo esperado: [{ clave, antes, despues }] (antes = null si falta). */
export function diferenciasConfig(texto, esperado) {
  const actual = parsearConfig(texto);
  const difs = [];
  for (const [clave, despues] of Object.entries(esperado)) {
    const antes = actual.has(clave) ? actual.get(clave) : null;
    if (antes !== despues) difs.push({ clave, antes, despues });
  }
  return difs;
}

/** Aplica los valores esperados al texto: sustituye las líneas existentes y añade las que faltan. Conserva el fin de línea. */
export function aplicarConfig(texto, esperado) {
  const eol = texto.includes('\r\n') ? '\r\n' : '\n';
  const cambios = diferenciasConfig(texto, esperado);
  if (!cambios.length) return { texto, cambios };
  const pendientes = new Map(cambios.map((c) => [c.clave, c.despues]));
  const lineas = texto.split(/\r?\n/);
  const salida = lineas.map((linea) => {
    const i = linea.indexOf('=');
    const clave = i > 0 ? linea.slice(0, i).trim() : '';
    return pendientes.has(clave) ? `${clave}=${pendientes.get(clave)}` : linea;
  });
  const existentes = parsearConfig(texto);
  const nuevas = cambios.filter((c) => !existentes.has(c.clave)).map((c) => `${c.clave}=${c.despues}`);
  while (salida.length && salida[salida.length - 1] === '') salida.pop();
  return { texto: [...salida, ...nuevas].join(eol) + eol, cambios };
}

// ---------------------------------------------------------------------------
// Constructores de argumentos (puros)
// ---------------------------------------------------------------------------
export function argsCrearAvd(nombre, forzar = false) {
  const m = MATRIZ[validarAvd(nombre)];
  return ['create', 'avd', '-n', nombre, '-k', m.imagen, '-d', m.device, ...(forzar ? ['--force'] : [])];
}

export function argsEmulador(nombre, sinVentana = false) {
  validarAvd(nombre);
  return ['-avd', nombre, '-no-boot-anim', ...(sinVentana ? ['-no-window', '-no-audio'] : [])];
}

export function comandoInstalarImagen(imagen) {
  return `sdkmanager "${imagen}"`;
}

/**
 * Del texto de `sdkmanager --list_installed` devuelve el conjunto de paquetes instalados con la ruta
 * normalizada a "a;b;c" (según la versión, sdkmanager separa con ";" o con "/" y con "|" o con espacios).
 */
export function parsearInstalados(texto) {
  const rutas = new Set();
  for (const linea of texto.split(/\r?\n/)) {
    const col = linea.trim().split(/[\s|]+/)[0] ?? '';
    if (/^[A-Za-z0-9_.;/-]+$/.test(col) && /[;/]/.test(col)) rutas.add(col.replaceAll('/', ';'));
  }
  return rutas;
}

/** Del texto de `adb devices` devuelve los emuladores: [{ serie, estado }]. */
export function parsearEmuladores(texto) {
  return texto
    .split(/\r?\n/)
    .map((l) => l.trim().split(/\s+/))
    .filter(([serie, estado]) => /^emulator-\d+$/.test(serie ?? '') && estado)
    .map(([serie, estado]) => ({ serie, estado }));
}

// ---------------------------------------------------------------------------
// Escenarios simulados (puros): devuelven pasos { adb: [...] } o { pausaMs }
// ---------------------------------------------------------------------------
export const SANTIAGO = Object.freeze({ lat: -33.4378, lon: -70.6505 });

// Recorrido corto por el centro de Santiago (lat, lon).
export const RUTA_SANTIAGO = Object.freeze([
  [-33.4378, -70.6505],
  [-33.4401, -70.6462],
  [-33.4429, -70.6419],
  [-33.4457, -70.6376],
  [-33.4485, -70.6333],
]);

const adb = (...args) => ({ adb: args });
const ajuste = (clave, valor) => adb('shell', 'settings', 'put', 'system', clave, String(valor));

export const argsGps = (lat, lon) => {
  const c = validarCoordenadas(lat, lon);
  // OJO: la consola del emulador pide primero la LONGITUD y después la latitud.
  return ['emu', 'geo', 'fix', String(c.lon), String(c.lat)];
};

const pasosBateriaNormal = () => [
  adb('emu', 'power', 'capacity', '100'),
  adb('emu', 'power', 'ac', 'on'),
  adb('emu', 'power', 'status', 'charging'),
];
const pasosRedNormal = () => [adb('emu', 'network', 'speed', 'full'), adb('emu', 'network', 'delay', 'none')];
const pasosConRed = () => [adb('shell', 'svc', 'wifi', 'enable'), adb('shell', 'svc', 'data', 'enable')];
const pasosRotacionAuto = () => [ajuste('accelerometer_rotation', 1), ajuste('user_rotation', 0)];
const pasosFijarRotacion = (r) => [ajuste('accelerometer_rotation', 0), ajuste('user_rotation', r)];

export const ESCENARIOS = Object.freeze([
  'gps',
  'gps-ruta',
  'sin-red',
  'con-red',
  'red-lenta',
  'red-normal',
  'rotar',
  'vertical',
  'horizontal',
  'bateria-baja',
  'bateria-cargando',
  'bateria-normal',
  'restaurar',
]);

/** Rotación a la que pasar desde la actual (0 = vertical, 1 = horizontal). Cualquier valor raro cuenta como vertical. */
export const rotacionOpuesta = (actual) => (String(actual).trim() === '1' ? 0 : 1);

/**
 * Devuelve { titulo, pasos, deshacer } de un escenario.
 * params: { posicionales: [], pausaMs?, rotacionActual? }
 */
export function planEscenario(nombre, params = {}) {
  const pos = params.posicionales ?? [];
  switch (nombre) {
    case 'gps': {
      if (pos.length !== 0 && pos.length !== 2) throw new Error('Uso: gps [lat lon]');
      const c = pos.length ? validarCoordenadas(pos[0], pos[1]) : SANTIAGO;
      return {
        titulo: `Posición GPS fijada en lat=${c.lat}, lon=${c.lon}`,
        pasos: [adb(...argsGps(c.lat, c.lon))],
        deshacer: 'Ejecuta "gps" con otra posición (el emulador no tiene "sin posición").',
      };
    }
    case 'gps-ruta': {
      const pausaMs = params.pausaMs === undefined ? 2000 : validarPausaMs(params.pausaMs);
      const pasos = [];
      RUTA_SANTIAGO.forEach(([lat, lon], i) => {
        if (i > 0) pasos.push({ pausaMs });
        pasos.push(adb(...argsGps(lat, lon)));
      });
      return {
        titulo: `Ruta GPS de ${RUTA_SANTIAGO.length} puntos por Santiago (pausa ${pausaMs} ms)`,
        pasos,
        deshacer: 'Ejecuta "gps" para fijar una posición concreta.',
      };
    }
    case 'sin-red':
      return {
        titulo: 'Wi-Fi y datos móviles desactivados',
        pasos: [adb('shell', 'svc', 'wifi', 'disable'), adb('shell', 'svc', 'data', 'disable')],
        deshacer: 'Ejecuta "con-red" (o "restaurar").',
      };
    case 'con-red':
      return {
        titulo: 'Wi-Fi y datos móviles activados',
        pasos: pasosConRed(),
        deshacer: 'Ejecuta "sin-red" para cortarlas de nuevo.',
      };
    case 'red-lenta':
      return {
        titulo: 'Red lenta: velocidad GSM y latencia GPRS',
        pasos: [adb('emu', 'network', 'speed', 'gsm'), adb('emu', 'network', 'delay', 'gprs')],
        deshacer: 'Ejecuta "red-normal" (o "restaurar").',
      };
    case 'red-normal':
      return {
        titulo: 'Red a velocidad completa y sin latencia añadida',
        pasos: pasosRedNormal(),
        deshacer: 'Ejecuta "red-lenta" para degradarla.',
      };
    case 'rotar': {
      const destino = rotacionOpuesta(params.rotacionActual);
      return {
        titulo: `Pantalla girada a ${destino === 1 ? 'horizontal' : 'vertical'} (autorrotación desactivada)`,
        pasos: pasosFijarRotacion(destino),
        deshacer: 'Ejecuta "rotar" otra vez para alternar, o "restaurar" para volver a la autorrotación.',
      };
    }
    case 'vertical':
      return {
        titulo: 'Pantalla en vertical (autorrotación desactivada)',
        pasos: pasosFijarRotacion(0),
        deshacer: 'Ejecuta "restaurar".',
      };
    case 'horizontal':
      return {
        titulo: 'Pantalla en horizontal (autorrotación desactivada)',
        pasos: pasosFijarRotacion(1),
        deshacer: 'Ejecuta "restaurar".',
      };
    case 'bateria-baja': {
      if (pos.length > 1) throw new Error('Uso: bateria-baja [nivel]');
      const nivel = pos.length ? validarNivelBateria(pos[0]) : 5;
      return {
        titulo: `Batería al ${nivel} %, sin cargador y descargando`,
        pasos: [
          adb('emu', 'power', 'ac', 'off'),
          adb('emu', 'power', 'status', 'discharging'),
          adb('emu', 'power', 'capacity', String(nivel)),
        ],
        deshacer: 'Ejecuta "bateria-normal" (o "restaurar").',
      };
    }
    case 'bateria-cargando':
      return {
        titulo: 'Cargador conectado y batería cargando',
        pasos: [adb('emu', 'power', 'ac', 'on'), adb('emu', 'power', 'status', 'charging')],
        deshacer: 'Ejecuta "bateria-baja" para desconectarlo.',
      };
    case 'bateria-normal':
      return {
        titulo: 'Batería al 100 % y cargando',
        pasos: pasosBateriaNormal(),
        deshacer: 'Ejecuta "bateria-baja".',
      };
    case 'restaurar':
      return {
        titulo: 'Estado normal: red, velocidad, autorrotación y batería',
        pasos: [...pasosConRed(), ...pasosRedNormal(), ...pasosRotacionAuto(), ...pasosBateriaNormal()],
        deshacer: 'No hace falta: es el estado base.',
      };
    default:
      throw new Error(`Escenario desconocido: ${JSON.stringify(nombre)}. Disponibles: ${ESCENARIOS.join(', ')}`);
  }
}

// ---------------------------------------------------------------------------
// Rutas del SDK y ejecución de procesos (sin shell)
// ---------------------------------------------------------------------------
export function rutaSdk(env = process.env) {
  const sdk = env.ANDROID_HOME || env.ANDROID_SDK_ROOT;
  if (!sdk) {
    throw new Error(
      'No encuentro el SDK de Android: define ANDROID_HOME (o ANDROID_SDK_ROOT).\n' +
        '  Linux:   export ANDROID_HOME=$HOME/Android/Sdk\n' +
        '  Windows: $env:ANDROID_HOME = "D:\\Android\\Sdk"',
    );
  }
  return sdk;
}

export function herramientas(env = process.env, windows = WIN) {
  const sdk = rutaSdk(env);
  return {
    sdk,
    avdmanager: join(sdk, 'cmdline-tools', 'latest', 'bin', windows ? 'avdmanager.bat' : 'avdmanager'),
    sdkmanager: join(sdk, 'cmdline-tools', 'latest', 'bin', windows ? 'sdkmanager.bat' : 'sdkmanager'),
    emulator: join(sdk, 'emulator', windows ? 'emulator.exe' : 'emulator'),
    adb: join(sdk, 'platform-tools', windows ? 'adb.exe' : 'adb'),
  };
}

export function exigirHerramienta(ruta) {
  if (!existsSync(ruta)) throw new Error(`No existe ${ruta}. Revisa la instalación del SDK de Android.`);
  return ruta;
}

// Caracteres permitidos en argumentos de un .bat (cmd.exe): nada de & | < > ^ % " ni saltos de línea.
const RE_ARG_BAT = /^[\w.;:@=,+\\/-]+$/;

/**
 * Ejecuta un binario SIN shell y devuelve su salida. Los .bat de Windows (avdmanager, sdkmanager)
 * no se pueden lanzar directamente desde Node, así que se pasan por cmd.exe con argumentos
 * validados y entrecomillados uno a uno.
 */
export function ejecutar(bin, args, { input, timeout = 120000 } = {}) {
  const opciones = { encoding: 'utf8', input, timeout, stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true };
  if (WIN && /\.(bat|cmd)$/i.test(bin)) {
    for (const a of [bin, ...args]) {
      if (!RE_ARG_BAT.test(a) && !/^[A-Za-z]:[\\/][\w .\\/-]+$/.test(a))
        throw new Error(`Argumento no permitido para cmd.exe: ${JSON.stringify(a)}`);
    }
    const linea = `"${[bin, ...args].map((a) => `"${a}"`).join(' ')}"`;
    return execFileSync(process.env.ComSpec || 'cmd.exe', ['/d', '/s', '/c', linea], {
      ...opciones,
      windowsVerbatimArguments: true,
    });
  }
  return execFileSync(bin, args, opciones);
}

/** Carpeta donde viven los AVD (.ini y .avd). */
export function carpetaAvd(env = process.env) {
  if (env.ANDROID_AVD_HOME) return env.ANDROID_AVD_HOME;
  if (env.ANDROID_USER_HOME) return join(env.ANDROID_USER_HOME, 'avd');
  return join(homedir(), '.android', 'avd');
}

export const dormir = (ms) => new Promise((resolver) => setTimeout(resolver, ms));

/** Ejecuta main() y convierte los errores en un mensaje claro y código de salida 1. */
export async function lanzar(main) {
  try {
    await main();
  } catch (e) {
    console.error(`Error: ${e instanceof Error ? e.message : e}`);
    process.exitCode = 1;
  }
}
