import { TestBed } from '@angular/core/testing';
import { Preferences } from '@capacitor/preferences';

import { CLOUDY, fakeAuth, fakeKeyStore, fakeLocation, fakeWeather, PHOTO, SANTIAGO } from '../../testing/test-helpers';
import type { Task, TaskLocation, TaskWeather } from '../task.model';

import { DATA_KEY_STORE } from './data-key-store';
import { EncryptedStorageService } from './encrypted-storage.service';
import { TaskService } from './task.service';

// Pruebas del almacenamiento local: en el navegador (y en estas pruebas) Preferences
// guarda en localStorage; en Android usa SharedPreferences. El servicio es el mismo.
describe('TaskService', () => {
  // Las llaves viven fuera del TestBed: al "reabrir la app" la llave del usuario sigue ahí
  let keys = new Map<string, CryptoKey>();

  /**
   * Crea un servicio nuevo, como si se cerrara y se volviera a abrir la app.
   * El GPS y el clima son falsos: `location` null = sin permiso o sin señal.
   */
  function freshService({
    user = 'ana' as string | null,
    location = null as TaskLocation | null,
    weather = CLOUDY as TaskWeather | null,
  } = {}) {
    TestBed.resetTestingModule();
    const auth = fakeAuth(user);
    TestBed.configureTestingModule({
      providers: [auth.provider, fakeLocation(location), fakeWeather(weather), fakeKeyStore(keys).provider],
    });
    return { service: TestBed.inject(TaskService), auth };
  }

  beforeEach(() => {
    localStorage.clear();
    keys = new Map();
  });

  it('la primera vez carga las 2 tareas de ejemplo', async () => {
    const { service } = freshService();
    await service.load();
    expect(service.tasks().length).toBe(2);
  });

  it('las tareas siguen ahí al volver a abrir la app (con su fecha como Date)', async () => {
    await freshService().service.add('Comprar pan', 'En la esquina');

    const { service: reopened } = freshService();
    await reopened.load();

    const saved = reopened.tasks().find((task) => task.title === 'Comprar pan');
    expect(saved).toBeDefined();
    expect(saved?.description).toBe('En la esquina');
    expect(saved?.createdAt).toBeInstanceOf(Date);
  });

  it('si el usuario borra todas, no vuelven las de ejemplo', async () => {
    const { service } = freshService();
    await service.load();
    for (const task of service.tasks()) {
      await service.remove(task.id);
    }

    const { service: reopened } = freshService();
    await reopened.load();
    expect(reopened.tasks()).toEqual([]);
  });

  it('no agrega ni edita si el título o la descripción quedan vacíos', async () => {
    const { service } = freshService();
    await service.load();
    const [first] = service.tasks();

    expect(await service.add('   ', 'Algo')).toBe(false);
    expect(await service.add('Algo', '')).toBe(false);
    expect(await service.update(first.id, '', 'Algo')).toBe(false);
    expect(service.tasks().length).toBe(2);
    expect(service.tasks()[0].title).toBe(first.title);
  });

  it('recorta los espacios y respeta los largos máximos', async () => {
    const { service } = freshService();
    await service.add('  ' + 'a'.repeat(100), '  desc  ');
    const added = service.tasks().at(-1);
    expect(added?.title.length).toBe(60);
    expect(added?.description).toBe('desc');
  });

  it('con datos dañados en el almacenamiento parte con la lista vacía', async () => {
    await Preferences.set({ key: 'tareas:v2:ana', value: '{esto no es JSON' });
    const { service } = freshService();
    await service.load();
    expect(service.tasks()).toEqual([]);
  });

  it('descarta las tareas guardadas con forma inválida (datos manipulados)', async () => {
    const valid = { id: 1, title: 'Válida', description: 'ok', createdAt: '2026-11-18T12:00:00.000Z' };
    // Cifradas con la llave real del usuario: lo que se descarta es el contenido, no el envoltorio
    const { service: writer } = freshService();
    await writer.load();
    await TestBed.inject(EncryptedStorageService).setJson('ana', 'tareas:v2:ana', [valid, { id: 'x' }, { title: 5 }]);
    const { service } = freshService();
    await service.load();
    expect(service.tasks().map((task) => task.title)).toEqual(['Válida']);
  });

  describe('cifrado en el dispositivo', () => {
    it('lo guardado en Preferences no contiene el título, la descripción ni la foto en claro', async () => {
      const { service } = freshService();
      await service.add('Título secreto', 'Descripción secreta', PHOTO);

      const { value } = await Preferences.get({ key: 'tareas:v2:ana' });
      expect(value).not.toBeNull();
      expect(value).not.toContain('Título secreto');
      expect(value).not.toContain('Descripción secreta');
      expect(value).not.toContain('/9j/4AAQ');
      expect(JSON.parse(value as string)).toEqual({ v: 1, iv: expect.any(String), ct: expect.any(String) });
    });

    it('un blob manipulado se trata como datos dañados: lista vacía, sin romper ni escribir en consola', async () => {
      await freshService().service.add('Secreta', 'desc');
      const log = vi.spyOn(console, 'error').mockImplementation(() => undefined);
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
      const { value } = await Preferences.get({ key: 'tareas:v2:ana' });
      const blob = JSON.parse(value as string) as { ct: string };
      blob.ct = (blob.ct[0] === 'A' ? 'B' : 'A') + blob.ct.slice(1);
      await Preferences.set({ key: 'tareas:v2:ana', value: JSON.stringify(blob) });

      const { service: reopened } = freshService();
      await reopened.load();
      expect(reopened.tasks()).toEqual([]);
      expect(log).not.toHaveBeenCalled();
      expect(warn).not.toHaveBeenCalled();
      log.mockRestore();
      warn.mockRestore();
    });

    it('un blob copiado a otro usuario no se descifra', async () => {
      await freshService({ user: 'ana' }).service.add('Tarea de Ana', 'privada');
      const { value } = await Preferences.get({ key: 'tareas:v2:ana' });
      await Preferences.set({ key: 'tareas:v2:pedro', value: value as string });

      const { service: pedro } = freshService({ user: 'pedro' });
      await pedro.load();
      expect(pedro.tasks()).toEqual([]);
    });

    it('si falta la llave, los datos cifrados se tratan como dañados', async () => {
      await freshService().service.add('Secreta', 'desc');
      keys.clear();
      const { service: reopened } = freshService();
      await reopened.load();
      expect(reopened.tasks()).toEqual([]);
    });

    it('con llave existente, tareas en texto plano inyectadas se descartan y no se recifran', async () => {
      await freshService().service.add('Real', 'desc');
      const injected = JSON.stringify([
        { id: 9, title: 'Inyectada', description: 'x', createdAt: '2026-11-18T12:00:00.000Z' },
      ]);
      await Preferences.set({ key: 'tareas:v2:ana', value: injected });

      const { service } = freshService();
      await service.load();
      expect(service.tasks()).toEqual([]);
      expect((await Preferences.get({ key: 'tareas:v2:ana' })).value).toBe(injected);
    });

    it('los datos en texto plano (sin envoltorio) ya no se aceptan: lista vacía y no se recifran', async () => {
      const plain = JSON.stringify([
        { id: 7, title: 'Vieja en claro', description: 'ok', createdAt: '2026-11-18T12:00:00.000Z' },
      ]);
      await Preferences.set({ key: 'tareas:v2:ana', value: plain });

      const { service } = freshService();
      await service.load();
      expect(service.tasks()).toEqual([]);
      expect(service.storageError()).toBe(false);
      expect(keys.size).toBe(0);
      expect((await Preferences.get({ key: 'tareas:v2:ana' })).value).toBe(plain);
    });
  });

  describe('si el almacén de llaves falla (Keystore)', () => {
    let failing = false;

    function flakyService(user = 'ana') {
      TestBed.resetTestingModule();
      const real = fakeKeyStore(keys);
      const store = {
        get: (uid: string) => (failing ? Promise.reject(new Error('Keystore')) : real.store.get(uid)),
        create: (uid: string) => (failing ? Promise.reject(new Error('Keystore')) : real.store.create(uid)),
      };
      TestBed.configureTestingModule({
        providers: [
          fakeAuth(user).provider,
          fakeLocation(null),
          fakeWeather(null),
          { provide: DATA_KEY_STORE, useValue: store },
        ],
      });
      return TestBed.inject(TaskService);
    }

    beforeEach(() => {
      failing = false;
      vi.useFakeTimers();
    });
    afterEach(() => vi.useRealTimers());

    it('no da por cargado al usuario, no guarda ni mezcla, y las tareas guardadas siguen intactas', async () => {
      await freshService().service.add('Con foto', 'importante', PHOTO);
      const before = (await Preferences.get({ key: 'tareas:v2:ana' })).value;

      failing = true;
      const service = flakyService();
      await service.load();
      expect(service.storageError()).toBe(true);
      expect(service.tasks()).toEqual([]);

      expect(await service.add('Nueva', 'x')).toBe(false);
      expect(await service.update(1, 'a', 'b')).toBe(false);
      await service.remove(1);
      await service.setPhoto(1, PHOTO);
      expect(await service.importDrafts([{ title: 'a', description: 'b' }])).toBe(0);
      await service.applyRemote([], []);
      await service.acknowledgeDeleted([1]);
      expect(service.tasks()).toEqual([]);
      expect((await Preferences.get({ key: 'tareas:v2:ana' })).value).toBe(before);
    });

    it('reintenta con espera y, al responder el Keystore, carga lo guardado (con la foto)', async () => {
      await freshService().service.add('Con foto', 'importante', PHOTO);

      failing = true;
      const service = flakyService();
      await service.load();
      expect(service.storageError()).toBe(true);

      failing = false;
      await vi.advanceTimersByTimeAsync(5000); // salta el reintento programado...
      await service.load(); // ...y espera a que termine la lectura en curso
      expect(service.storageError()).toBe(false);
      expect(service.tasks().find((t) => t.title === 'Con foto')?.photo).toBe(PHOTO);
      expect(await service.add('Otra', 'ya funciona')).toBe(true);
    });

    it('la siguiente llamada a load() también reintenta', async () => {
      await freshService().service.add('Guardada', 'x');
      failing = true;
      const service = flakyService();
      await service.load();
      expect(service.storageError()).toBe(true);

      failing = false;
      await service.load();
      expect(service.storageError()).toBe(false);
      expect(service.tasks().some((t) => t.title === 'Guardada')).toBe(true);
    });
  });

  describe('GPS', () => {
    it('guarda la ubicación donde se crea la tarea, y sigue ahí al volver a abrir', async () => {
      const { service } = freshService({ location: SANTIAGO });
      await service.add('Con GPS', 'Creada en Santiago');
      expect(service.tasks().at(-1)?.location).toEqual(SANTIAGO);

      const { service: reopened } = freshService();
      await reopened.load();
      expect(reopened.tasks().at(-1)?.location).toEqual(SANTIAGO);
    });

    it('sin permiso o sin GPS la tarea se crea igual, pero sin ubicación', async () => {
      const { service } = freshService({ location: null });
      expect(await service.add('Sin GPS', 'desc')).toBe(true);
      expect(service.tasks().at(-1)?.location).toBeUndefined();
    });
  });

  describe('cámara', () => {
    it('guarda la foto adjunta y sigue ahí al volver a abrir la app', async () => {
      const { service } = freshService();
      await service.add('Con foto', 'desc', PHOTO);
      expect(service.tasks().at(-1)?.photo).toBe(PHOTO);

      const { service: reopened } = freshService();
      await reopened.load();
      expect(reopened.tasks().at(-1)?.photo).toBe(PHOTO);
    });

    it('no acepta como foto algo que no sea una imagen', async () => {
      const { service } = freshService();
      await service.add('Foto falsa', 'desc', 'javascript:alert(1)');
      expect(service.tasks().at(-1)?.photo).toBeUndefined();
    });

    it('adjunta, cambia y quita la foto de una tarea existente', async () => {
      const { service } = freshService();
      await service.load();
      const [first] = service.tasks();
      await service.setPhoto(first.id, PHOTO);
      expect(service.tasks()[0].photo).toBe(PHOTO);
      await service.setPhoto(first.id, null);
      expect(service.tasks()[0].photo).toBeUndefined();
    });
  });

  describe('clima (API)', () => {
    it('agrega el clima del lugar en segundo plano, sin demorar la creación', async () => {
      const { service } = freshService({ location: SANTIAGO });
      await service.add('Con clima', 'desc');
      await vi.waitFor(() => expect(service.tasks().at(-1)?.weather).toEqual(CLOUDY));
    });

    it('si la API del clima falla, la tarea queda igual (sin clima)', async () => {
      const { service } = freshService({ location: SANTIAGO, weather: null });
      await service.add('Sin clima', 'desc');
      await new Promise((resolve) => setTimeout(resolve));
      expect(service.tasks().at(-1)?.weather).toBeUndefined();
    });
  });

  describe('multiusuario', () => {
    it('cada usuario tiene su propia lista', async () => {
      const { service, auth } = freshService({ user: 'ana' });
      await service.add('Tarea de Ana', 'privada');

      auth.user.set('pedro');
      await service.load();
      expect(service.tasks().some((task) => task.title === 'Tarea de Ana')).toBe(false);

      auth.user.set('ana');
      await service.load();
      expect(service.tasks().some((task) => task.title === 'Tarea de Ana')).toBe(true);
    });

    it('guarda con el uid y el prefijo nuevo, sin tocar el esquema anterior', async () => {
      const { service } = freshService({ user: 'uid-ana' });
      await service.add('Tarea', 'desc');
      await service.remove(service.tasks()[0].id);

      const { keys } = await Preferences.keys();
      expect(keys.sort()).toEqual(['tareas-borradas:v2:uid-ana', 'tareas:v2:uid-ana']);
    });

    it('sin sesión no hay tareas', async () => {
      const { service } = freshService({ user: null });
      await service.load();
      expect(service.tasks()).toEqual([]);
    });
  });

  describe('importar desde API', () => {
    const drafts = [
      { title: 'Importada 1', description: 'Importada desde DummyJSON · pendiente', externalId: 1 },
      { title: 'Importada 2', description: 'Importada desde DummyJSON · completada', externalId: 2 },
    ];

    it('agrega las tareas importadas y no las repite si se importan de nuevo', async () => {
      const { service } = freshService();
      expect(await service.importDrafts(drafts)).toBe(2);
      expect(await service.importDrafts(drafts)).toBe(0);
      expect(service.tasks().filter((task) => task.externalId !== undefined).length).toBe(2);
      expect(service.lastImportedId()).toBe(2);
    });

    it('les da ids únicos aunque se creen en el mismo milisegundo', async () => {
      const { service } = freshService();
      await service.importDrafts(drafts);
      const ids = service.tasks().map((task) => task.id);
      expect(new Set(ids).size).toBe(ids.length);
    });
  });

  describe('sincronización', () => {
    it('cada cambio local queda contado para sincronizarlo', async () => {
      const { service } = freshService();
      await service.load();
      const before = service.changes();
      await service.add('Nueva', 'desc');
      await service.update(service.tasks()[0].id, 'Editada', 'desc');
      await service.remove(service.tasks()[0].id);
      expect(service.changes()).toBe(before + 3);
    });

    it('recuerda los ids borrados hasta que el servidor los recibe', async () => {
      const { service } = freshService();
      await service.load();
      const [first] = service.tasks();
      await service.remove(first.id);
      expect(service.snapshot().deleted).toEqual([first.id]);

      await service.acknowledgeDeleted([first.id]);
      expect(service.snapshot().deleted).toEqual([]);
    });

    it('applyRemote mezcla lo del servidor con lo local y lo guarda', async () => {
      const { service } = freshService();
      await service.load();
      const remote: Task = {
        id: 99,
        title: 'Desde otro celular',
        description: 'remota',
        createdAt: new Date(),
        updatedAt: new Date(),
      };
      await service.applyRemote([remote], [1]);
      expect(service.tasks().map((task) => task.id)).toEqual([2, 99]);

      const { service: reopened } = freshService();
      await reopened.load();
      expect(reopened.tasks().some((task) => task.title === 'Desde otro celular')).toBe(true);
    });

    it('aplicar datos del servidor NO cuenta como cambio local (no genera un envío extra)', async () => {
      const { service } = freshService();
      await service.load();
      const before = service.changes();
      await service.applyRemote([], []);
      expect(service.changes()).toBe(before);
    });
  });
});
