import { $, browser, driver } from '@wdio/globals';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { switchToNative } from './context';

/*
 * Manejo de la app de CÁMARA DEL SISTEMA (contexto NATIVE_APP).
 *
 * `Camera.takePhoto()` de Capacitor abre la cámara del sistema (intent IMAGE_CAPTURE). Su interfaz cambia entre
 * versiones de Android (API 30, 34 y 37) y la primera vez puede mostrar permisos, bienvenidas o avisos. Por eso
 * no hay una secuencia fija: un bucle mira la pantalla en cada vuelta, reconoce qué hay y actúa.
 *
 * Para añadir un botón nuevo basta con ampliar la tabla PANTALLAS (más abajo): no hay que tocar el bucle.
 * Si una pantalla no se reconoce, se guarda su XML en e2e-android/logs/camara-<api>-<paso>.xml para mapearla.
 */

const PAQUETE_APP = 'io.ionic.starter';

/** Límites del bucle */
const MAX_PASOS = 30;
const TIEMPO_TOTAL_MS = 120_000;
/** Si no se reconoce nada durante este tiempo, se guarda la pantalla y se falla */
const SIN_RECONOCER_MS = 20_000;
/** Si el obturador sigue a la vista este tiempo después de pulsarlo, el disparo no surtió efecto y se repite */
const REINTENTO_DISPARO_MS = 6000;
const MAX_DISPAROS = 3;
const INTERVALO_MS = 1_000;
/** Espera inicial a que la cámara del sistema pase a primer plano */
const ESPERA_APERTURA_MS = 30_000;

/** Una pantalla o botón conocido de la cámara: sus candidatos de selector y qué significa */
interface Pantalla {
  /** Nombre para los mensajes y los logs */
  nombre: string;
  tipo: 'permiso' | 'aviso' | 'confirmacion' | 'obturador';
  /** Selectores WebdriverIO, por orden. Se pulsa el primero que esté visible. */
  selectores: string[];
}

/** Selector UiAutomator por resource-id (el sufijo tras ":id/", sin importar el paquete) */
const porId = (...ids: string[]): string => `android=new UiSelector().resourceIdMatches(".*:id/(${ids.join('|')})")`;
/** Selector UiAutomator por texto (expresión regular de Java, sin distinguir mayúsculas), solo clicables */
const porTexto = (regex: string): string => `android=new UiSelector().textMatches("(?i)${regex}").clickable(true)`;
/** Selector UiAutomator por content-desc (accesibilidad) */
const porDescripcion = (regex: string): string => `android=new UiSelector().descriptionMatches("(?i)${regex}")`;

/**
 * TABLA DE CANDIDATOS. El orden importa: se prueba de arriba abajo y se actúa sobre la primera que coincide.
 * Los permisos y avisos van antes del obturador porque tapan la vista previa.
 */
export const PANTALLAS: Pantalla[] = [
  {
    nombre: 'permiso del sistema para la cámara (cámara, micrófono, ubicación)',
    tipo: 'permiso',
    selectores: [
      porId('permission_allow_foreground_only_button', 'permission_allow_button'),
      porTexto('while using the app|only while using the app|mientras (la app est.* en uso|se usa la app|uses la app)'),
      porTexto('allow|permitir'),
    ],
  },
  {
    nombre: 'aviso o bienvenida de la cámara',
    tipo: 'aviso',
    selectores: [
      // Aviso del sistema "X isn't responding" con el emulador saturado: "Wait" (bitácora P8)
      'android=new UiSelector().resourceId("android:id/aerr_wait")',
      // "¿Recordar ubicaciones de las fotos?": se responde que no
      porTexto('no,? thanks|no, gracias|not now|ahora no|^no$'),
      porId('next_button', 'welcome_button', 'got_it_button', 'dismiss_button'),
      porTexto('next|got it|ok|continue|skip|siguiente|entendido|aceptar|continuar|omitir'),
    ],
  },
  {
    // Va antes del obturador: tras disparar, la cámara muestra la vista previa con el botón de confirmar
    nombre: 'confirmar la foto tras disparar',
    tipo: 'confirmacion',
    selectores: [
      porId('done_button', 'btn_done', 'button_done', 'review_done_button'),
      '~Done',
      '~OK',
      porDescripcion('^(done|ok|accept|save|hecho|aceptar|guardar)$'),
      porTexto('^✓$|^✔$'),
    ],
  },
  {
    nombre: 'obturador',
    tipo: 'obturador',
    selectores: [
      porId(
        'shutter_button',
        'shutter_button_photo',
        'shutter',
        'capture_button',
        'camera_shutter_button',
        'photo_button',
      ),
      '~Shutter',
      '~Take photo',
      '~Capture',
      porDescripcion('shutter|take (a )?(photo|picture)|capture|obturador|tomar (foto|una foto)|disparador'),
    ],
  },
];

/** Primer elemento visible entre los selectores de la pantalla (o undefined) */
async function buscarVisible(pantalla: Pantalla): Promise<WebdriverIO.Element | undefined> {
  for (const selector of pantalla.selectores) {
    const elemento = await $(selector);
    if (await elemento.isDisplayed().catch(() => false)) {
      return elemento;
    }
  }
  return undefined;
}

/** Nivel de API del emulador (para nombrar el log); "desconocida" si la sesión no lo informa */
function nivelApi(): string {
  const caps = browser.capabilities as unknown as Record<string, unknown>;
  const valor =
    caps['appium:deviceApiLevel'] ??
    caps['deviceApiLevel'] ??
    caps['appium:platformVersion'] ??
    caps['platformVersion'];
  return typeof valor === 'string' || typeof valor === 'number' ? String(valor) : 'desconocida';
}

/** Guarda el XML de la pantalla actual y devuelve la ruta (para que se pueda mapear a mano) */
async function guardarPantalla(paso: number): Promise<string> {
  const carpeta = join(process.cwd(), 'e2e-android', 'logs');
  mkdirSync(carpeta, { recursive: true });
  const ruta = join(carpeta, `camara-${nivelApi()}-${paso}.xml`);
  writeFileSync(ruta, await driver.getPageSource(), 'utf8');
  return ruta;
}

/** Paquete en primer plano (cadena vacía si no se puede leer en este instante) */
async function paqueteActual(): Promise<string> {
  try {
    return await driver.getCurrentPackage();
  } catch {
    return '';
  }
}

/**
 * Maneja la cámara del sistema hasta sacar UNA foto y volver a la app.
 * Debe llamarse justo después de responder el permiso de cámara de la app. Deja el contexto en NATIVE_APP:
 * después hay que llamar a `switchToWebview()`.
 *
 * Termina cuando el paquete en primer plano vuelve a ser `io.ionic.starter` tras haber estado la cámara delante.
 * Falla (con el XML de la pantalla guardado) si no reconoce la pantalla durante 20 s, si se pasa de 30 pasos
 * o de 2 minutos.
 */
export async function tomarFotoConCamaraDelSistema(): Promise<void> {
  await switchToNative();

  // 1) La cámara tiene que abrirse: el primer plano deja de ser la app
  await driver
    .waitUntil(async () => (await paqueteActual()) !== PAQUETE_APP, {
      timeout: ESPERA_APERTURA_MS,
      interval: 500,
    })
    .catch(async () => {
      const ruta = await guardarPantalla(0);
      throw new Error(`La cámara del sistema no se abrió en ${ESPERA_APERTURA_MS} ms. Pantalla guardada en ${ruta}`);
    });

  // 2) Bucle: mirar la pantalla y actuar
  const inicio = Date.now();
  let ultimaAccion = Date.now();
  // Disparos del obturador. Tras un arranque en frío el primer toque puede llegar antes de que la vista previa
  // esté lista y no hacer nada (visto en el API 30): si el obturador sigue a la vista 6 s después, se repite.
  let disparos = 0;
  let ultimoDisparo = 0;
  const hechos: string[] = [];

  for (let paso = 1; paso <= MAX_PASOS; paso++) {
    if (Date.now() - inicio > TIEMPO_TOTAL_MS) {
      break;
    }
    if ((await paqueteActual()) === PAQUETE_APP) {
      console.log(`[cámara] de vuelta en la app tras: ${hechos.join(' > ') || '(nada)'}`);
      return;
    }

    let actuo = false;
    for (const pantalla of PANTALLAS) {
      // El obturador se repite solo si sigue a la vista REINTENTO_DISPARO_MS después (el disparo no surtió
      // efecto), y como mucho MAX_DISPAROS veces; mientras, se espera a la confirmación o al cierre de la cámara
      if (
        pantalla.tipo === 'obturador' &&
        disparos > 0 &&
        (disparos >= MAX_DISPAROS || Date.now() - ultimoDisparo < REINTENTO_DISPARO_MS)
      ) {
        continue;
      }
      const elemento = await buscarVisible(pantalla);
      if (!elemento) {
        continue;
      }
      await elemento.click().catch(() => undefined); // si el botón desaparece justo ahora, la vuelta siguiente lo ve
      hechos.push(pantalla.tipo);
      if (pantalla.tipo === 'obturador') {
        disparos++;
        ultimoDisparo = Date.now();
      }
      ultimaAccion = Date.now();
      actuo = true;
      break;
    }

    if (!actuo) {
      // Tras disparar, la cámara puede tardar en cerrarse sola: se espera. Antes de eso, 20 s sin reconocer nada = fallo.
      if (Date.now() - ultimaAccion > SIN_RECONOCER_MS) {
        const ruta = await guardarPantalla(paso);
        throw new Error(
          `Cámara del sistema: pantalla no reconocida en el paso ${paso} (hecho hasta ahora: ${hechos.join(' > ') || 'nada'}). ` +
            `XML guardado en ${ruta}; amplía la tabla PANTALLAS de helpers/camara.ts.`,
        );
      }
    }
    await driver.pause(INTERVALO_MS);
  }

  const ruta = await guardarPantalla(MAX_PASOS);
  throw new Error(
    `Cámara del sistema: no se volvió a la app en ${MAX_PASOS} pasos / ${TIEMPO_TOTAL_MS / 1000} s ` +
      `(hecho: ${hechos.join(' > ') || 'nada'}). XML guardado en ${ruta}`,
  );
}
