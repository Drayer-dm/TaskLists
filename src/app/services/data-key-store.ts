import { InjectionToken } from '@angular/core';
import { SecureStorage } from '@aparajita/capacitor-secure-storage';
import { Capacitor } from '@capacitor/core';

/*
 * Almacén de la llave de datos (DEK): una llave AES-GCM de 256 bits por usuario.
 * Hay dos implementaciones (nativa y web) detrás de la misma interfaz; las pruebas
 * inyectan una falsa con el token DATA_KEY_STORE.
 */
export interface DataKeyStore {
  /**
   * La llave del usuario, o null si todavía no existe (o su entrada está dañada de forma permanente).
   * Si el almacén falla de forma que no se sabe si hay llave (fallo pasajero del Keystore), LANZA:
   * quien llama debe tratarlo como "no disponible" y nunca como "sin llave".
   */
  get(uid: string): Promise<CryptoKey | null>;
  /** Crea una llave nueva, la guarda (reemplaza cualquier anterior) y la devuelve */
  create(uid: string): Promise<CryptoKey>;
  /** Borra la llave del usuario (eliminar cuenta). Sin llave guardada no hace nada. Lanza si el almacén falla. */
  delete(uid: string): Promise<void>;
}

const KEY_BYTES = 32; // AES de 256 bits

export function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  // Por trozos: una foto en base64 pesa megas y String.fromCharCode(...bytes) reventaría la pila
  for (let i = 0; i < bytes.length; i += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  return btoa(binary);
}

export function base64ToBytes(text: string): Uint8Array<ArrayBuffer> {
  const binary = atob(text);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

/*
 * Android / iOS: la llave se guarda en base64 en el almacenamiento seguro del plugin.
 * En Android el plugin la cifra con una llave del Android Keystore (hardware si el
 * equipo lo tiene); en iOS va al Keychain. En memoria se usa como CryptoKey NO extraíble.
 */
export class NativeDataKeyStore implements DataKeyStore {
  // El plugin se puede inyectar para probar sus errores; por defecto es el real
  constructor(
    private readonly plugin: Pick<typeof SecureStorage, 'getItem' | 'setItem' | 'removeItem'> = SecureStorage,
  ) {}

  private storageKey(uid: string): string {
    return `dek:v1:${uid}`;
  }

  async get(uid: string): Promise<CryptoKey | null> {
    let stored: unknown;
    try {
      stored = await this.plugin.getItem(this.storageKey(uid));
    } catch (error) {
      // invalidData: el plugin encontró la entrada pero no es legible como texto. Es un daño permanente
      // (reintentar no lo arregla), así que cuenta como "sin llave": create() la reemplaza y la app se desbloquea.
      // Cualquier otro error (osError, unknownError...) puede ser pasajero: se relanza y NO se crea llave.
      if ((error as { code?: unknown } | null)?.code === 'invalidData') {
        return null;
      }
      throw error;
    }
    if (typeof stored !== 'string') {
      return null;
    }
    try {
      const raw = base64ToBytes(stored);
      if (raw.length !== KEY_BYTES) {
        return null; // dañada: el servicio creará una nueva
      }
      const key = await this.importKey(raw);
      raw.fill(0);
      return key;
    } catch {
      return null;
    }
  }

  async create(uid: string): Promise<CryptoKey> {
    const raw = crypto.getRandomValues(new Uint8Array(KEY_BYTES));
    await this.plugin.setItem(this.storageKey(uid), bytesToBase64(raw));
    const key = await this.importKey(raw);
    raw.fill(0); // los bytes en claro no se quedan en memoria
    return key;
  }

  async delete(uid: string): Promise<void> {
    await this.plugin.removeItem(this.storageKey(uid));
  }

  private importKey(raw: Uint8Array<ArrayBuffer>): Promise<CryptoKey> {
    return crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['encrypt', 'decrypt']);
  }
}

/*
 * Web: CryptoKey no extraíble guardada en IndexedDB (el navegador la guarda sin dejar
 * leer sus bytes). Es una protección más débil que la nativa: la llave vive en el mismo
 * navegador que los datos, así que quien controle ese perfil puede usarla. Solo sirve
 * para desarrollo y para la versión web.
 */
export class WebDataKeyStore implements DataKeyStore {
  private static readonly DB = 'tasklist-keys';
  private static readonly STORE = 'keys';

  async get(uid: string): Promise<CryptoKey | null> {
    const db = await this.open();
    try {
      const found = await this.request<unknown>(
        db.transaction(WebDataKeyStore.STORE).objectStore(WebDataKeyStore.STORE).get(uid),
      );
      return found instanceof CryptoKey ? found : null;
    } finally {
      db.close();
    }
  }

  async create(uid: string): Promise<CryptoKey> {
    const key = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
    const db = await this.open();
    try {
      const tx = db.transaction(WebDataKeyStore.STORE, 'readwrite');
      // add (no put): con dos pestañas en el primer uso, la segunda no pisa la llave de la primera
      const adding = tx.objectStore(WebDataKeyStore.STORE).add(key, uid);
      await new Promise<void>((resolve, reject) => {
        adding.onerror = () => reject(adding.error);
        tx.oncomplete = () => resolve();
        tx.onabort = () => reject(tx.error);
      });
    } catch (error) {
      if ((error as { name?: unknown } | null)?.name === 'ConstraintError') {
        const existing = await this.get(uid);
        if (existing) {
          return existing;
        }
        // La entrada existe pero no es una llave (dañada): se reemplaza
        await this.overwrite(db, key, uid);
        return key;
      }
      throw error;
    } finally {
      db.close();
    }
    return key;
  }

  async delete(uid: string): Promise<void> {
    const db = await this.open();
    try {
      const tx = db.transaction(WebDataKeyStore.STORE, 'readwrite');
      tx.objectStore(WebDataKeyStore.STORE).delete(uid);
      await new Promise<void>((resolve, reject) => {
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
        tx.onabort = () => reject(tx.error);
      });
    } finally {
      db.close();
    }
  }

  private overwrite(db: IDBDatabase, key: CryptoKey, uid: string): Promise<void> {
    const tx = db.transaction(WebDataKeyStore.STORE, 'readwrite');
    tx.objectStore(WebDataKeyStore.STORE).put(key, uid);
    return new Promise((resolve, reject) => {
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    });
  }

  private open(): Promise<IDBDatabase> {
    return new Promise((resolve, reject) => {
      const request = indexedDB.open(WebDataKeyStore.DB, 1);
      request.onupgradeneeded = () => request.result.createObjectStore(WebDataKeyStore.STORE);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
  }

  private request<T>(request: IDBRequest<T>): Promise<T> {
    return new Promise((resolve, reject) => {
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
  }
}

export const DATA_KEY_STORE = new InjectionToken<DataKeyStore>('DATA_KEY_STORE', {
  providedIn: 'root',
  factory: () => (Capacitor.isNativePlatform() ? new NativeDataKeyStore() : new WebDataKeyStore()),
});
