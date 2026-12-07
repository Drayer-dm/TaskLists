import { $, driver } from '@wdio/globals';
import type { ChainablePromiseElement } from 'webdriverio';

import { switchToNative, switchToWebview } from './context';

/*
 * Diálogos de permiso NATIVOS de Android (viven fuera del WebView, por eso hay
 * que estar en el contexto NATIVE_APP para tocarlos).
 *
 * Los resource-id cambian según la versión de Android. Se buscan por id con
 * una expresión regular que acepta cualquier paquete (el diálogo lo dibuja
 * `com.android.permissioncontroller`, y en imágenes con Google Play puede ser
 * `com.google.android.permissioncontroller`), y si el id no existe se usa el
 * texto del botón (en inglés o español) como respaldo.
 *
 * IDs esperados (sufijo tras ":id/") para el permiso de UBICACIÓN:
 *
 * | Android            | "Mientras la app está en uso"       | "Solo esta vez"                | "Denegar"                                              |
 * |--------------------|-------------------------------------|--------------------------------|--------------------------------------------------------|
 * | 11 (API 30)        | permission_allow_foreground_only_button | permission_allow_one_time_button | permission_deny_button (2.ª vez: permission_deny_and_dont_ask_again_button) |
 * | 12 a 14 (API 31-34)| permission_allow_foreground_only_button | permission_allow_one_time_button | permission_deny_button (2.ª vez: permission_deny_and_dont_ask_again_button) |
 * | 17 (API 37)        | los mismos (SUPUESTO, sin verificar)    | los mismos (SUPUESTO)            | el mismo (SUPUESTO)                                    |
 *
 * Desde Android 12 el diálogo de ubicación añade la elección Precisa/Aproximada
 * (permission_location_accuracy_radio_fine / _coarse); "Precisa" viene marcada.
 * Permisos que no son de ubicación (p. ej. cámara) usan permission_allow_button.
 */

export type RespuestaPermiso = 'permitir' | 'una-vez' | 'denegar';

interface BotonPermiso {
  /** Sufijos de resource-id posibles (tras "<paquete>:id/") */
  ids: string[];
  /** Texto de respaldo (expresión regular de Java, sin distinguir mayúsculas) */
  texto: string;
}

const BOTONES: Record<RespuestaPermiso, BotonPermiso> = {
  permitir: {
    ids: ['permission_allow_foreground_only_button', 'permission_allow_button'],
    texto:
      'while using the app|allow only while using the app|mientras la app est.* en uso|mientras uses la app|^allow$|^permitir$',
  },
  'una-vez': {
    ids: ['permission_allow_one_time_button'],
    texto: 'only this time|solo esta vez|s.lo esta vez',
  },
  denegar: {
    ids: ['permission_deny_button', 'permission_deny_and_dont_ask_again_button'],
    texto: 'deny|don.t allow|deny & don.t ask again|denegar|no permitir',
  },
};

/** Selectores UiAutomator del botón: primero por resource-id y, si no, por texto */
function selectores(boton: BotonPermiso): string[] {
  const ids = boton.ids.join('|');
  return [
    `android=new UiSelector().resourceIdMatches(".*:id/(${ids})")`,
    `android=new UiSelector().textMatches("(?i)${boton.texto}").clickable(true)`,
  ];
}

/**
 * Aviso del sistema "X isn't responding" (ANR: Close app / Wait). Con el emulador saturado tras un arranque en
 * frío puede tapar el diálogo de permiso (bitácora P8): se pulsa "Wait" y se sigue esperando.
 */
export const AVISO_NO_RESPONDE = 'android=new UiSelector().resourceId("android:id/aerr_wait")';

/** Pulsa "Wait" si hay un aviso de "no responde" en pantalla. Devuelve si lo había. Requiere contexto nativo. */
export async function esperarSiNoResponde(): Promise<boolean> {
  const esperar = $(AVISO_NO_RESPONDE);
  if (await esperar.isDisplayed().catch(() => false)) {
    await esperar.click().catch(() => undefined);
    console.log('[permisos] aviso de "no responde" del sistema: se pulsa "Wait"');
    return true;
  }
  return false;
}

/**
 * Responde al diálogo de permiso que esté en pantalla y vuelve al WebView.
 * Falla con un mensaje claro si el diálogo no aparece en `timeout` ms.
 */
export async function responderPermiso(respuesta: RespuestaPermiso, timeout = 60_000): Promise<void> {
  await switchToNative();
  try {
    const candidatos = selectores(BOTONES[respuesta]);
    let boton: ChainablePromiseElement | undefined;
    await driver.waitUntil(
      async () => {
        if (await esperarSiNoResponde()) return false;
        for (const selector of candidatos) {
          const elemento = $(selector);
          if (await elemento.isDisplayed().catch(() => false)) {
            boton = elemento;
            return true;
          }
        }
        return false;
      },
      { timeout, interval: 500, timeoutMsg: `No apareció el botón "${respuesta}" del diálogo de permiso` },
    );
    await boton?.click();
  } finally {
    await switchToWebview();
  }
}

export const permitir = (): Promise<void> => responderPermiso('permitir');
export const permitirSoloEstaVez = (): Promise<void> => responderPermiso('una-vez');
export const denegar = (): Promise<void> => responderPermiso('denegar');
