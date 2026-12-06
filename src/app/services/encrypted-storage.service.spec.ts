import { TestBed } from '@angular/core/testing';
import { Preferences } from '@capacitor/preferences';

import { fakeKeyStore } from '../../testing/test-helpers';

import { DATA_KEY_STORE } from './data-key-store';
import { EncryptedStorageService } from './encrypted-storage.service';

describe('EncryptedStorageService', () => {
  let keyStore: ReturnType<typeof fakeKeyStore>;

  function freshStorage(): EncryptedStorageService {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({ providers: [keyStore.provider] });
    return TestBed.inject(EncryptedStorageService);
  }

  async function raw(key: string): Promise<{ v: number; iv: string; ct: string }> {
    const { value } = await Preferences.get({ key });
    return JSON.parse(value as string) as { v: number; iv: string; ct: string };
  }

  beforeEach(() => {
    localStorage.clear();
    keyStore = fakeKeyStore();
  });

  it('ida y vuelta: lo que se guarda es lo que se lee', async () => {
    const storage = freshStorage();
    const data = { titulo: 'Ñandú ✓', lista: [1, 2, 3] };
    await storage.setJson('ana', 'k:ana', data);
    expect(await storage.getJson('ana', 'k:ana')).toEqual({ state: 'ok', value: data });
  });

  it('removeUserData borra las claves dadas y la llave del usuario, y no toca las de otro', async () => {
    const storage = freshStorage();
    await storage.setJson('ana', 'k:ana', { a: 1 });
    await storage.setJson('ana', 'k2:ana', { b: 2 });
    await storage.setJson('luis', 'k:luis', { c: 3 });
    await Preferences.set({ key: 'politica-aceptada:ana', value: '{}' });

    await storage.removeUserData('ana', ['k:ana', 'k2:ana', 'politica-aceptada:ana']);

    expect((await Preferences.keys()).keys).toEqual(['k:luis']);
    expect(keyStore.keys.has('ana')).toBe(false);
    expect(keyStore.keys.has('luis')).toBe(true);
    expect(await storage.getJson('luis', 'k:luis')).toEqual({ state: 'ok', value: { c: 3 } });
    expect(await storage.getJson('ana', 'k:ana')).toEqual({ state: 'empty' });
  });

  it('removeUserData espera los guardados pendientes: no queda nada recreado después', async () => {
    const storage = freshStorage();
    const pending = storage.setJson('ana', 'k:ana', { a: 1 }).catch(() => undefined);
    await storage.removeUserData('ana', ['k:ana']);
    await pending;
    expect((await Preferences.keys()).keys).toEqual([]);
    expect(keyStore.keys.has('ana')).toBe(false);
  });

  it('tras removeUserData, un guardado tardío se rechaza y no recrea la llave ni los datos', async () => {
    const storage = freshStorage();
    await storage.setJson('ana', 'k:ana', { a: 1 });
    await storage.removeUserData('ana', ['k:ana']);

    await expect(storage.setJson('ana', 'k:ana', { a: 2 })).rejects.toThrow();

    expect((await Preferences.keys()).keys).toEqual([]);
    expect(keyStore.keys.has('ana')).toBe(false);
  });

  it('reopenUser vuelve a permitir guardar (la cuenta sigue viva si falló deleteUser)', async () => {
    const storage = freshStorage();
    await storage.removeUserData('ana', ['k:ana']);
    storage.reopenUser('ana');

    await storage.setJson('ana', 'k:ana', { a: 1 });

    expect(await storage.getJson('ana', 'k:ana')).toEqual({ state: 'ok', value: { a: 1 } });
  });

  it('removeUserData relanza el error de la llave (Keystore) y se puede reintentar', async () => {
    const storage = freshStorage();
    await storage.setJson('ana', 'k:ana', { a: 1 });
    vi.spyOn(keyStore.store, 'delete').mockRejectedValueOnce(new Error('Keystore'));

    await expect(storage.removeUserData('ana', ['k:ana'])).rejects.toThrow('Keystore');
    // reintentar es seguro
    await storage.removeUserData('ana', ['k:ana']);
    expect(keyStore.keys.has('ana')).toBe(false);
  });

  it('sin nada guardado devuelve "empty"', async () => {
    expect(await freshStorage().getJson('ana', 'k:ana')).toEqual({ state: 'empty' });
  });

  it('el IV cambia en cada guardado, aunque el contenido sea el mismo', async () => {
    const storage = freshStorage();
    await storage.setJson('ana', 'k:ana', { a: 1 });
    const first = await raw('k:ana');
    await storage.setJson('ana', 'k:ana', { a: 1 });
    const second = await raw('k:ana');
    expect(first.iv).not.toBe(second.iv);
    expect(first.ct).not.toBe(second.ct);
    expect(atob(first.iv).length).toBe(12);
  });

  it('un blob manipulado (ct, iv o versión) da datos dañados', async () => {
    const storage = freshStorage();
    await storage.setJson('ana', 'k:ana', { a: 1 });
    const good = await raw('k:ana');

    for (const bad of [
      { ...good, ct: (good.ct[0] === 'A' ? 'B' : 'A') + good.ct.slice(1) },
      { ...good, iv: (good.iv[0] === 'A' ? 'B' : 'A') + good.iv.slice(1) },
      { ...good, ct: '%%%no-es-base64' },
    ]) {
      await Preferences.set({ key: 'k:ana', value: JSON.stringify(bad) });
      expect(await storage.getJson('ana', 'k:ana')).toEqual({ state: 'corrupt' });
    }
    await Preferences.set({ key: 'k:ana', value: '{esto no es JSON' });
    expect(await storage.getJson('ana', 'k:ana')).toEqual({ state: 'corrupt' });
  });

  it('un blob movido a otra clave o a otro usuario no se descifra (AAD)', async () => {
    const storage = freshStorage();
    await storage.setJson('ana', 'k:ana', { a: 1 });
    const { value } = await Preferences.get({ key: 'k:ana' });

    await Preferences.set({ key: 'otra:ana', value: value as string });
    expect(await storage.getJson('ana', 'otra:ana')).toEqual({ state: 'corrupt' });

    // Aunque el otro usuario tuviera la misma llave, la clave (con su uid) es distinta
    keyStore.keys.set('pedro', keyStore.keys.get('ana') as CryptoKey);
    await Preferences.set({ key: 'k:pedro', value: value as string });
    expect(await storage.getJson('pedro', 'k:pedro')).toEqual({ state: 'corrupt' });
  });

  it('la llave se crea una sola vez por usuario y se reutiliza, incluso al reabrir', async () => {
    const storage = freshStorage();
    await Promise.all([storage.setJson('ana', 'a', 1), storage.setJson('ana', 'b', 2)]);
    await storage.setJson('ana', 'a', 3);
    expect(keyStore.created).toEqual(['ana']);

    const reopened = freshStorage();
    await reopened.setJson('ana', 'a', 4);
    expect(await reopened.getJson('ana', 'a')).toEqual({ state: 'ok', value: 4 });
    expect(keyStore.created).toEqual(['ana']);

    await reopened.setJson('pedro', 'a', 5);
    expect(keyStore.created).toEqual(['ana', 'pedro']);
  });

  it('leer no crea ninguna llave', async () => {
    const storage = freshStorage();
    await storage.getJson('ana', 'k:ana');
    expect(keyStore.created).toEqual([]);
  });

  it('un valor sin forma de envoltorio (texto plano) siempre es "corrupt" y no se recifra', async () => {
    const plain = JSON.stringify([1, 2]);
    await Preferences.set({ key: 'k:ana', value: plain });

    // sin llave (primer uso): antes se migraba, ahora no
    expect(await freshStorage().getJson('ana', 'k:ana')).toEqual({ state: 'corrupt' });
    expect((await Preferences.get({ key: 'k:ana' })).value).toBe(plain);
    expect(keyStore.created).toEqual([]);

    // con llave existente: igual
    await freshStorage().setJson('ana', 'otra', 1);
    expect(await freshStorage().getJson('ana', 'k:ana')).toEqual({ state: 'corrupt' });
    expect((await Preferences.get({ key: 'k:ana' })).value).toBe(plain);
  });

  it('varias claves en texto plano leídas en paralelo son "corrupt" y no crean ninguna llave', async () => {
    await Preferences.set({ key: 'a:ana', value: JSON.stringify([1]) });
    await Preferences.set({ key: 'b:ana', value: JSON.stringify([2]) });
    const storage = freshStorage();
    const [a, b] = await Promise.all([storage.getJson('ana', 'a:ana'), storage.getJson('ana', 'b:ana')]);
    expect(a).toEqual({ state: 'corrupt' });
    expect(b).toEqual({ state: 'corrupt' });
    expect(keyStore.created).toEqual([]);
  });

  describe('si el almacén de llaves falla', () => {
    function storageWithBrokenKeyStore(): EncryptedStorageService {
      TestBed.resetTestingModule();
      TestBed.configureTestingModule({
        providers: [
          {
            provide: DATA_KEY_STORE,
            useValue: {
              get: () => Promise.reject(new Error('Keystore no disponible')),
              create: () => Promise.reject(new Error('Keystore no disponible')),
            },
          },
        ],
      });
      return TestBed.inject(EncryptedStorageService);
    }

    it('un blob cifrado válido da "unavailable" (no "corrupt") y no se toca', async () => {
      await freshStorage().setJson('ana', 'k:ana', { a: 1 });
      const before = (await Preferences.get({ key: 'k:ana' })).value;

      expect(await storageWithBrokenKeyStore().getJson('ana', 'k:ana')).toEqual({ state: 'unavailable' });
      expect((await Preferences.get({ key: 'k:ana' })).value).toBe(before);
    });

    it('al volver a funcionar el almacén, los mismos datos se leen bien', async () => {
      await freshStorage().setJson('ana', 'k:ana', { a: 1 });
      expect(await storageWithBrokenKeyStore().getJson('ana', 'k:ana')).toEqual({ state: 'unavailable' });
      expect(await freshStorage().getJson('ana', 'k:ana')).toEqual({ state: 'ok', value: { a: 1 } });
    });

    it('el texto plano sigue siendo "corrupt": no se acepta ni con el almacén roto', async () => {
      await Preferences.set({ key: 'k:ana', value: JSON.stringify({ inyectado: true }) });
      expect(await storageWithBrokenKeyStore().getJson('ana', 'k:ana')).toEqual({ state: 'corrupt' });
    });
  });

  describe('orden de escritura', () => {
    afterEach(() => vi.restoreAllMocks());

    it('dos guardados seguidos de la misma clave: en disco queda el último, aunque el primero tarde más', async () => {
      const storage = freshStorage();
      // El cifrado es asíncrono: el del primer guardado se atrasa y terminaría después del segundo
      const realEncrypt = crypto.subtle.encrypt.bind(crypto.subtle);
      let calls = 0;
      vi.spyOn(crypto.subtle, 'encrypt').mockImplementation(async (...args: Parameters<typeof realEncrypt>) => {
        if (calls++ === 0) {
          await new Promise((resolve) => setTimeout(resolve, 30));
        }
        return realEncrypt(...args);
      });

      await Promise.all([storage.setJson('ana', 'k:ana', 'viejo'), storage.setJson('ana', 'k:ana', 'nuevo')]);
      expect(await storage.getJson('ana', 'k:ana')).toEqual({ state: 'ok', value: 'nuevo' });
    });

    it('un guardado que falla no bloquea los siguientes', async () => {
      const storage = freshStorage();
      const realEncrypt = crypto.subtle.encrypt.bind(crypto.subtle);
      let calls = 0;
      vi.spyOn(crypto.subtle, 'encrypt').mockImplementation(async (...args: Parameters<typeof realEncrypt>) => {
        if (calls++ === 0) {
          throw new Error('disco lleno');
        }
        return realEncrypt(...args);
      });

      const first = storage.setJson('ana', 'k:ana', 1);
      const second = storage.setJson('ana', 'k:ana', 2);
      await expect(first).rejects.toThrow('disco lleno');
      await second;
      expect(await storage.getJson('ana', 'k:ana')).toEqual({ state: 'ok', value: 2 });
    });
  });
});
