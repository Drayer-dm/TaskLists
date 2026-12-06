import { Injectable } from '@angular/core';
import { Preferences } from '@capacitor/preferences';

import { PRIVACY_VERSION } from '../privacy/privacy.content';

import { consentKey } from './user-data-keys';

/** Lo que se guarda al aceptar la política: la versión y cuándo */
export interface PolicyConsent {
  version: string;
  /** Fecha y hora en ISO 8601 */
  acceptedAt: string;
}

/*
 * Consentimiento a la política de privacidad y las condiciones de uso, guardado en el dispositivo
 * ("politica-aceptada:<uid>"). Con la versión guardada se podrá volver a pedir si la política cambia.
 * No contiene datos personales: solo una versión y una fecha.
 */
@Injectable({ providedIn: 'root' })
export class PolicyConsentService {
  /** Guarda que el usuario aceptó la versión vigente de la política (ahora mismo) */
  async record(uid: string, now: Date = new Date()): Promise<PolicyConsent> {
    const consent: PolicyConsent = { version: PRIVACY_VERSION, acceptedAt: now.toISOString() };
    await Preferences.set({ key: consentKey(uid), value: JSON.stringify(consent) });
    return consent;
  }

  /** Lo aceptado por este usuario en este dispositivo, o null si no hay nada (o está dañado) */
  async read(uid: string): Promise<PolicyConsent | null> {
    const { value } = await Preferences.get({ key: consentKey(uid) });
    if (value === null) {
      return null;
    }
    try {
      const parsed = JSON.parse(value) as Partial<PolicyConsent> | null;
      if (typeof parsed?.version === 'string' && typeof parsed.acceptedAt === 'string') {
        return { version: parsed.version, acceptedAt: parsed.acceptedAt };
      }
    } catch {
      // dañado: cuenta como "no aceptó"
    }
    return null;
  }

  /** ¿Aceptó la versión vigente? (false = habría que volver a pedirlo) */
  async hasAcceptedCurrent(uid: string): Promise<boolean> {
    return (await this.read(uid))?.version === PRIVACY_VERSION;
  }
}
