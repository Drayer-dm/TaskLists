import { SecureStorage } from '@aparajita/capacitor-secure-storage';
import { Preferences } from '@capacitor/preferences';

import { NativeDataKeyStore } from './data-key-store';

// Se usa el plugin real: fuera de Android guarda en localStorage con su propio prefijo
// ("capacitor-storage_"), distinto del de Preferences ("CapacitorStorage."). En Android el
// mismo código termina cifrado por el Android Keystore.
const SECURE_PREFIX = 'capacitor-storage_';
const secure = {
  get: (key: string) => localStorage.getItem(SECURE_PREFIX + key),
  set: (key: string, value: string) => localStorage.setItem(SECURE_PREFIX + key, value),
  keys: () =>
    Object.keys(localStorage)
      .filter((key) => key.startsWith(SECURE_PREFIX))
      .map((key) => key.slice(SECURE_PREFIX.length)),
};

describe('NativeDataKeyStore', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('guarda la llave en el almacenamiento seguro y no en Preferences', async () => {
    const store = new NativeDataKeyStore();
    await store.create('uid-ana');

    expect(secure.keys()).toEqual(['dek:v1:uid-ana']);
    expect(atob(secure.get('dek:v1:uid-ana') as string).length).toBe(32);
    expect((await Preferences.keys()).keys).toEqual([]);
  });

  it('la llave importada es AES-GCM y no extraíble', async () => {
    const key = await new NativeDataKeyStore().create('uid-ana');
    expect(key.extractable).toBe(false);
    expect(key.algorithm.name).toBe('AES-GCM');
    await expect(crypto.subtle.exportKey('raw', key)).rejects.toThrow();
  });

  it('get devuelve la misma llave guardada (descifra lo que cifró create)', async () => {
    const store = new NativeDataKeyStore();
    const created = await store.create('uid-ana');
    const iv = new Uint8Array(12);
    const cipher = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, created, new TextEncoder().encode('hola'));

    const loaded = await new NativeDataKeyStore().get('uid-ana');
    expect(loaded).not.toBeNull();
    const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, loaded as CryptoKey, cipher);
    expect(new TextDecoder().decode(plain)).toBe('hola');
  });

  it('sin llave, o con una dañada, get devuelve null', async () => {
    const store = new NativeDataKeyStore();
    expect(await store.get('uid-ana')).toBeNull();
    secure.set('dek:v1:uid-ana', btoa('corta'));
    expect(await store.get('uid-ana')).toBeNull();
    secure.set('dek:v1:uid-ana', '%%%');
    expect(await store.get('uid-ana')).toBeNull();
  });

  it('delete borra la llave del usuario y no toca la de otro', async () => {
    const store = new NativeDataKeyStore();
    await store.create('uid-ana');
    await store.create('uid-luis');

    await store.delete('uid-ana');

    expect(secure.keys()).toEqual(['dek:v1:uid-luis']);
    expect(await store.get('uid-ana')).toBeNull();
    expect(await store.get('uid-luis')).not.toBeNull();
  });

  it('delete sin llave guardada no falla', async () => {
    await expect(new NativeDataKeyStore().delete('uid-nadie')).resolves.toBeUndefined();
  });

  it('delete relanza el error del plugin (el Keystore falló): quien llama aborta', async () => {
    const plugin = {
      ...SecureStorage,
      removeItem: () => Promise.reject(Object.assign(new Error('x'), { code: 'osError' })),
    };
    await expect(new NativeDataKeyStore(plugin).delete('uid-ana')).rejects.toThrow();
  });

  describe('errores del plugin', () => {
    it('invalidData (entrada dañada de forma permanente) cuenta como "sin llave"', async () => {
      const plugin = {
        ...SecureStorage,
        getItem: () => Promise.reject(Object.assign(new Error('x'), { code: 'invalidData' })),
      };
      expect(await new NativeDataKeyStore(plugin).get('uid-ana')).toBeNull();
    });

    it('osError (puede ser pasajero) se relanza: no se confunde con "sin llave"', async () => {
      const plugin = {
        ...SecureStorage,
        getItem: () => Promise.reject(Object.assign(new Error('x'), { code: 'osError' })),
      };
      await expect(new NativeDataKeyStore(plugin).get('uid-ana')).rejects.toThrow();
    });
  });
});
