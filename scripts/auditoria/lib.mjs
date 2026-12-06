// Utilidades comunes de los scripts de auditoría (sin dependencias).
import { spawn, spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const RAIZ = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
export const SALIDA = join(RAIZ, 'auditoria-salida');
export const DOCS = join(RAIZ, 'docs', 'u3', 'auditoria');
export const APK = join(RAIZ, 'android', 'app', 'build', 'outputs', 'apk', 'debug', 'app-debug.apk');
export const WIN = process.platform === 'win32';

export const pausa = (ms) => new Promise((ok) => setTimeout(ok, ms));
export const aleatorio = (bytes = 24) => randomBytes(bytes).toString('hex');
export const fechaHoy = () => new Date().toISOString().slice(0, 10);

export function crearCarpeta(ruta) {
  mkdirSync(ruta, { recursive: true });
  return ruta;
}

export function escribir(ruta, texto) {
  crearCarpeta(dirname(ruta));
  writeFileSync(ruta, texto.endsWith('\n') ? texto : `${texto}\n`);
}

/** Escapa una celda de tabla Markdown (el contenido puede venir de herramientas externas) */
export const celda = (valor) =>
  String(valor ?? '')
    .replaceAll('|', '\|')
    .replace(/\s+/g, ' ')
    .trim();

/** Ejecuta un programa sin shell. Devuelve { codigo, salida, error } (texto UTF-8). */
export function ejecutar(programa, args = [], opciones = {}) {
  const r = spawnSync(programa, args, {
    encoding: 'utf8',
    maxBuffer: 256 * 1024 * 1024,
    windowsHide: true,
    ...opciones,
  });
  return { codigo: r.status ?? -1, salida: r.stdout ?? '', error: r.stderr ?? '', fallo: r.error };
}

/** Los .bat de Windows exigen shell (Node ≥ 20.12 no los lanza sin ella). Las rutas se entrecomillan. */
export function ejecutarBat(ruta, args = [], opciones = {}) {
  if (!WIN) return ejecutar(ruta, args, opciones);
  const q = (t) => `"${String(t).replaceAll('"', '')}"`;
  return ejecutar([q(ruta), ...args.map(q)].join(' '), [], { ...opciones, shell: true });
}

/** Lanza un proceso en segundo plano (sin shell) y devuelve el ChildProcess */
export function lanzar(programa, args, opciones = {}) {
  return spawn(programa, args, { stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true, ...opciones });
}

export function sdkAndroid() {
  const candidatos = [process.env.ANDROID_HOME, process.env.ANDROID_SDK_ROOT, 'D:\Android\Sdk'].filter(Boolean);
  const sdk = candidatos.find((c) => existsSync(c));
  if (!sdk) throw new Error('No encuentro el SDK de Android: define ANDROID_HOME.');
  return sdk;
}

export function herramientaSdk(nombre) {
  const sdk = sdkAndroid();
  const ext = WIN ? '.bat' : '';
  let ruta;
  if (nombre === 'apkanalyzer') ruta = join(sdk, 'cmdline-tools', 'latest', 'bin', `apkanalyzer${ext}`);
  else if (nombre === 'apksigner') {
    const bt = join(sdk, 'build-tools');
    const versiones = existsSync(bt) ? readdirSync(bt).sort(compararVersiones).reverse() : [];
    const v = versiones.find((x) => existsSync(join(bt, x, `apksigner${ext}`)));
    if (!v) throw new Error('No encuentro apksigner en build-tools.');
    ruta = join(bt, v, `apksigner${ext}`);
  } else if (nombre === 'adb') ruta = join(sdk, 'platform-tools', WIN ? 'adb.exe' : 'adb');
  if (!ruta || !existsSync(ruta)) throw new Error(`No encuentro ${nombre} en el SDK (${ruta}).`);
  return ruta;
}

function compararVersiones(a, b) {
  const pa = a.split('.').map(Number);
  const pb = b.split('.').map(Number);
  for (let i = 0; i < 3; i++) if ((pa[i] ?? 0) !== (pb[i] ?? 0)) return (pa[i] ?? 0) - (pb[i] ?? 0);
  return 0;
}

// --------------------------------------------------------------------------- Docker
export function rutaDocker() {
  const candidatos = WIN
    ? ['C:\Program Files\Docker\Docker\resources\bin\docker.exe', 'docker']
    : ['/usr/bin/docker', 'docker'];
  for (const c of candidatos) {
    const r = ejecutar(c, ['version', '--format', '{{.Server.Version}}']);
    if (r.codigo === 0) return c;
  }
  throw new Error('Docker no está disponible (¿Docker Desktop encendido?).');
}

export function crearDocker() {
  const bin = rutaDocker();
  return {
    bin,
    run: (args, opciones) => ejecutar(bin, args, opciones),
    lanzar: (args, opciones) => lanzar(bin, args, opciones),
  };
}

// --------------------------------------------------------------------------- Red
export function puertoLibre() {
  return new Promise((ok, mal) => {
    const s = createServer();
    s.once('error', mal);
    s.listen(0, '127.0.0.1', () => {
      const { port } = s.address();
      s.close(() => ok(port));
    });
  });
}

export function puertoOcupado(puerto, host = '127.0.0.1') {
  return new Promise((ok) => {
    const s = createServer();
    s.once('error', () => ok(true));
    s.listen(puerto, host, () => s.close(() => ok(false)));
  });
}

export async function esperar(comprobar, { timeoutMs = 60_000, cadaMs = 1000, etiqueta = 'condición' } = {}) {
  const limite = Date.now() + timeoutMs;
  let ultimo;
  while (Date.now() < limite) {
    try {
      const valor = await comprobar();
      if (valor) return valor;
    } catch (error) {
      ultimo = error;
    }
    await pausa(cadaMs);
  }
  throw new Error(`Tiempo agotado esperando ${etiqueta}${ultimo ? ` (${ultimo.message})` : ''}`);
}

export function argumentos(argv = process.argv.slice(2)) {
  const salida = {};
  for (let i = 0; i < argv.length; i++) {
    if (!argv[i].startsWith('--')) continue;
    const [clave, valor] = argv[i].slice(2).split('=');
    salida[clave] = valor ?? (argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[++i] : true);
  }
  return salida;
}
