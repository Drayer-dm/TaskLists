// Genera el certificado local de la API para que el APK hable con ella por HTTPS.
//
//   npm run certs              → crea los archivos si faltan (o si caducó, no cuadra con la clave o la copia de Android difiere)
//   npm run certs -- --forzar  → los vuelve a crear siempre
//
// Salida (ninguna va a git; cada PC genera la suya):
//   certs/api-local.key                              clave privada (¡no se comparte!)
//   certs/api-local.crt                              certificado público (lo usa la API)
//   android/app/src/debug/res/raw/api_local_cert.crt copia SOLO pública, que el APK de debug confía
import { execFileSync } from 'node:child_process';
import { createPrivateKey, X509Certificate } from 'node:crypto';
import { chmod, mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

import { generate } from 'selfsigned';

const RAIZ = fileURLToPath(new URL('..', import.meta.url));
export const RUTAS = {
  clave: resolve(RAIZ, 'certs/api-local.key'),
  cert: resolve(RAIZ, 'certs/api-local.crt'),
  certAndroid: resolve(RAIZ, 'android/app/src/debug/res/raw/api_local_cert.crt'),
};

/** Crea un certificado autofirmado (EC P-256, SAN localhost, 127.0.0.1 y ::1). Devuelve { key, cert } en PEM. */
export async function crearCertificado({ dias = 365 } = {}) {
  const DIA = 24 * 60 * 60 * 1000;
  // Empieza un día antes: el reloj de un emulador restaurado desde snapshot puede ir atrasado
  const desde = new Date(Date.now() - DIA);
  const hasta = new Date(Date.now() + dias * DIA);
  const pems = await generate([{ name: 'commonName', value: 'TaskList API local' }], {
    keyType: 'ec',
    curve: 'P-256',
    algorithm: 'sha256',
    notBeforeDate: desde,
    notAfterDate: hasta,
    extensions: [
      { name: 'basicConstraints', cA: false },
      { name: 'keyUsage', digitalSignature: true },
      { name: 'extKeyUsage', serverAuth: true },
      {
        name: 'subjectAltName',
        altNames: [
          { type: 2, value: 'localhost' },
          { type: 7, ip: '127.0.0.1' },
          { type: 7, ip: '::1' },
        ],
      },
    ],
  });
  return { key: pems.private, cert: pems.cert };
}

/** ¿El certificado es válido hoy, la clave le corresponde y la copia de Android es idéntica? */
async function todoCuadra() {
  try {
    const [cert, clave, copia] = await Promise.all(
      [RUTAS.cert, RUTAS.clave, RUTAS.certAndroid].map((r) => readFile(r)),
    );
    const x509 = new X509Certificate(cert);
    const caducidad = new Date(x509.validToDate ?? x509.validTo);
    return caducidad > new Date() && x509.checkPrivateKey(createPrivateKey(clave)) && cert.equals(copia);
  } catch {
    return false;
  }
}

/** En Windows el mode 0o600 no hace nada: se quita la herencia y solo queda el usuario actual */
function protegerClaveWindows(ruta) {
  try {
    execFileSync('icacls', [ruta, '/inheritance:r', '/grant:r', `${process.env.USERNAME}:F`], { stdio: 'ignore' });
  } catch (error) {
    console.warn(`AVISO: no se pudieron restringir los permisos de ${mostrar(ruta)} (${error.message}).`);
    console.warn('  Hazlo a mano: clic derecho > Propiedades > Seguridad, y deja solo tu usuario con acceso.');
  }
}

const mostrar = (ruta) => relative(RAIZ, ruta).split(sep).join('/');

async function main() {
  const forzar = process.argv.includes('--forzar');
  const huella = (pem) => new X509Certificate(pem).fingerprint256;

  if (!forzar && (await todoCuadra())) {
    console.log('Los certificados ya existen y siguen vigentes (usa --forzar para recrearlos).');
    console.log(`  Huella SHA-256: ${huella(await readFile(RUTAS.cert))}`);
    return;
  }

  const { key, cert } = await crearCertificado();
  await mkdir(dirname(RUTAS.clave), { recursive: true });
  await mkdir(dirname(RUTAS.certAndroid), { recursive: true });
  await writeFile(RUTAS.clave, key, { mode: 0o600 });
  if (process.platform === 'win32') protegerClaveWindows(RUTAS.clave);
  else await chmod(RUTAS.clave, 0o600);
  await writeFile(RUTAS.cert, cert);
  await writeFile(RUTAS.certAndroid, cert);

  console.log('Certificado local creado (válido 365 días):');
  console.log(`  Clave privada : ${mostrar(RUTAS.clave)}`);
  console.log(`  Certificado   : ${mostrar(RUTAS.cert)}`);
  console.log(`  Copia Android : ${mostrar(RUTAS.certAndroid)}`);
  console.log(`  Huella SHA-256: ${huella(cert)}`);
  console.log('Ahora: 1) recompila el APK de debug (incluye el certificado nuevo) y 2) reinicia la API (npm run api).');
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((error) => {
    console.error(`No se pudieron crear los certificados: ${error.message}`);
    process.exitCode = 1;
  });
}
