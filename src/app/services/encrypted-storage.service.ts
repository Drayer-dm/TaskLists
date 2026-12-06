import { inject, Injectable } from '@angular/core';
import { Preferences } from '@capacitor/preferences';

import { base64ToBytes, bytesToBase64, DATA_KEY_STORE } from './data-key-store';

/**
 * Resultado de leer:
 * - empty: nada guardado
 * - ok: valor válido
 * - corrupt: datos dañados (manipulados, sin llave, llave distinta, sin forma de envoltorio)
 * - unavailable: no se pudo usar el almacén de llaves (fallo del Keystore o del plugin). NO significa que
 *   los datos estén dañados: quien llama no debe sobrescribirlos y debe reintentar más tarde.
 */
export type EncryptedRead =
  { state: 'empty' } | { state: 'ok'; value: unknown } | { state: 'corrupt' } | { state: 'unavailable' };

/** Formato guardado (versionado): {"v":1,"iv":"<base64>","ct":"<base64>"} */
interface Envelope {
  v: 1;
  iv: string;
  ct: string;
}

const IV_BYTES = 12;

function isEnvelope(value: unknown): value is Envelope {
  if (typeof value !== 'object' || value === null) {
    return false;
  }
  const candidate = value as Record<string, unknown>;
  return candidate['v'] === 1 && typeof candidate['iv'] === 'string' && typeof candidate['ct'] === 'string';
}

/*
 * Guarda JSON cifrado con AES-GCM en Preferences.
 * - La llave (DEK) es una por usuario y se crea una sola vez; no se borra al cerrar sesión
 *   porque hace falta para abrir los datos sin internet la próxima vez.
 * - Cada guardado usa un IV aleatorio nuevo de 12 bytes.
 * - El AAD es el nombre de la clave de almacenamiento (incluye el uid): un blob copiado
 *   a otra clave u otro usuario no se descifra.
 */
@Injectable({ providedIn: 'root' })
export class EncryptedStorageService {
  private readonly keyStore = inject(DATA_KEY_STORE);
  private readonly keys = new Map<string, Promise<CryptoKey>>();
  // Cola de escritura por clave: cada cadena sobrevive a los errores (siempre se resuelve)
  private readonly writes = new Map<string, Promise<void>>();
  // Usuarios cuyos datos se están eliminando (o ya se eliminaron): ninguna escritura tardía puede recrear su llave
  private readonly closed = new Set<string>();

  async getJson(uid: string, storageKey: string): Promise<EncryptedRead> {
    const { value: stored } = await Preferences.get({ key: storageKey });
    if (stored === null) {
      return { state: 'empty' };
    }
    let parsed: unknown;
    try {
      parsed = JSON.parse(stored);
    } catch {
      return { state: 'corrupt' };
    }
    // Nunca se acepta texto plano: la app siempre guarda cifrado, así que un valor sin forma de
    // envoltorio es manipulación (o un resto de una versión de desarrollo, que ya no se migra).
    if (!isEnvelope(parsed)) {
      return { state: 'corrupt' };
    }

    let key: CryptoKey | null;
    try {
      key = await this.existingKey(uid);
    } catch {
      // El almacén de llaves falló: no se sabe si la llave existe. No es "dañado": se pide reintentar.
      return { state: 'unavailable' };
    }
    if (!key) {
      return { state: 'corrupt' }; // sin llave no hay forma de abrirlo
    }
    try {
      const plain = await crypto.subtle.decrypt(
        { name: 'AES-GCM', iv: base64ToBytes(parsed.iv), additionalData: new TextEncoder().encode(storageKey) },
        key,
        base64ToBytes(parsed.ct),
      );
      return { state: 'ok', value: JSON.parse(new TextDecoder().decode(plain)) as unknown };
    } catch {
      // Blob manipulado, movido de clave o llave distinta. No se escribe nada en la consola.
      return { state: 'corrupt' };
    }
  }

  /**
   * Guarda cifrado. Los guardados de una misma clave se hacen uno tras otro, en el orden de las
   * llamadas: el cifrado es asíncrono y sin cola uno viejo podría terminar de escribirse después de uno nuevo.
   */
  setJson(uid: string, storageKey: string, value: unknown): Promise<void> {
    if (this.closed.has(uid)) {
      return Promise.reject(new Error('Los datos de este usuario se están eliminando'));
    }
    const json = JSON.stringify(value); // se fija ahora: lo que se guarda es el valor de ESTA llamada
    const previous = this.writes.get(storageKey) ?? Promise.resolve();
    const run = previous.then(() => this.write(uid, storageKey, json));
    const tail = run.catch(() => undefined);
    this.writes.set(storageKey, tail);
    void tail.then(() => {
      if (this.writes.get(storageKey) === tail) {
        this.writes.delete(storageKey);
      }
    });
    return run;
  }

  /**
   * Eliminar cuenta: borra las claves de almacenamiento dadas y la llave (DEK) del usuario.
   * Primero espera los guardados pendientes de esas claves (si no, uno tardío las volvería a crear) y
   * borra los datos ANTES que la llave: así nunca quedan datos cifrados sin llave. Lanza si algo falla
   * (p. ej. el Keystore); borrar de nuevo después es seguro.
   */
  async removeUserData(uid: string, storageKeys: readonly string[]): Promise<void> {
    // Desde aquí setJson y keyFor rechazan este uid: una escritura tardía no recrea la llave ni los datos
    this.closed.add(uid);
    await Promise.all(storageKeys.map((key) => this.writes.get(key)));
    this.keys.delete(uid);
    for (const key of storageKeys) {
      await Preferences.remove({ key });
    }
    await this.keyStore.delete(uid);
    this.keys.delete(uid);
  }

  /** Vuelve a permitir guardar datos de este usuario (la cuenta sigue viva porque falló deleteUser) */
  reopenUser(uid: string): void {
    this.closed.delete(uid);
  }

  private async write(uid: string, storageKey: string, json: string): Promise<void> {
    const key = await this.keyFor(uid);
    const iv = crypto.getRandomValues(new Uint8Array(IV_BYTES));
    const cipher = await crypto.subtle.encrypt(
      { name: 'AES-GCM', iv, additionalData: new TextEncoder().encode(storageKey) },
      key,
      new TextEncoder().encode(json),
    );
    const envelope: Envelope = { v: 1, iv: bytesToBase64(iv), ct: bytesToBase64(new Uint8Array(cipher)) };
    await Preferences.set({ key: storageKey, value: JSON.stringify(envelope) });
  }

  /** La llave del usuario si ya existe (null si no); no crea ninguna */
  private async existingKey(uid: string): Promise<CryptoKey | null> {
    const cached = this.keys.get(uid);
    if (cached) {
      return cached;
    }
    const found = await this.keyStore.get(uid);
    if (found) {
      this.keys.set(uid, Promise.resolve(found));
    }
    return found;
  }

  /** La llave del usuario; la crea la primera vez. Las llamadas simultáneas comparten una sola creación. */
  private keyFor(uid: string): Promise<CryptoKey> {
    if (this.closed.has(uid)) {
      return Promise.reject(new Error('Los datos de este usuario se están eliminando'));
    }
    let pending = this.keys.get(uid);
    if (!pending) {
      pending = this.keyStore.get(uid).then((found) => found ?? this.keyStore.create(uid));
      this.keys.set(uid, pending);
      pending.catch(() => this.keys.delete(uid));
    }
    return pending;
  }
}
