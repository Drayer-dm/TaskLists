import { TestBed } from '@angular/core/testing';

import { ApiError } from '../api/api-error';
import { TaskApiService } from '../api/task-api.service';

import type { FirebaseAuthApi, FirebaseSettings } from './auth.service';
import {
  AUTH_EMULATOR_URL,
  authErrorMessage,
  AuthService,
  ACCOUNT_NOT_DELETED_MESSAGE,
  deleteAccountErrorMessage,
  FIREBASE_AUTH_API,
  FIREBASE_SETTINGS,
} from './auth.service';
import { EncryptedStorageService } from './encrypted-storage.service';

// Firebase se reemplaza por un doble: las pruebas no usan red ni el emulador.
const firebase = vi.hoisted(() => {
  const auth: {
    currentUser: { uid: string; email: string; getIdToken: ReturnType<typeof vi.fn> } | null;
    authStateReady: ReturnType<typeof vi.fn>;
  } = { currentUser: null, authStateReady: vi.fn() };
  return {
    auth,
    persistence: { type: 'INDEXED_DB' },
    stateListener: undefined as undefined | ((user: unknown) => void),
    initializeApp: vi.fn(),
    getApps: vi.fn(),
    getApp: vi.fn(),
    initializeAuth: vi.fn(),
    getAuth: vi.fn(),
    connectAuthEmulator: vi.fn(),
    createUserWithEmailAndPassword: vi.fn(),
    signInWithEmailAndPassword: vi.fn(),
    signOut: vi.fn(),
    onAuthStateChanged: vi.fn(),
    deleteUser: vi.fn(),
    reauthenticateWithCredential: vi.fn(),
    credential: vi.fn(),
  };
});

const sdk = {
  initializeApp: firebase.initializeApp,
  getApps: firebase.getApps,
  getApp: firebase.getApp,
  initializeAuth: firebase.initializeAuth,
  getAuth: firebase.getAuth,
  connectAuthEmulator: firebase.connectAuthEmulator,
  indexedDBLocalPersistence: firebase.persistence,
  signInWithEmailAndPassword: firebase.signInWithEmailAndPassword,
  createUserWithEmailAndPassword: firebase.createUserWithEmailAndPassword,
  signOut: firebase.signOut,
  onAuthStateChanged: firebase.onAuthStateChanged,
  reauthenticateWithCredential: firebase.reauthenticateWithCredential,
  EmailAuthProvider: { credential: firebase.credential },
  deleteUser: firebase.deleteUser,
} as unknown as FirebaseAuthApi;

const SETTINGS: FirebaseSettings = {
  apiKey: 'clave-de-prueba',
  authDomain: 'demo-tasklist.firebaseapp.com',
  projectId: 'demo-tasklist',
  appId: '1:0:web:prueba',
  useEmulator: false,
  modo: 'desarrollo',
};

const ANA = { uid: 'uid-ana', email: 'ana@example.com' };

function firebaseError(code: string): Error {
  return Object.assign(new Error(`Firebase: Error (${code}).`), { code });
}

describe('AuthService (Firebase Authentication)', () => {
  function freshService(settings: Partial<FirebaseSettings> = {}): AuthService {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        { provide: FIREBASE_AUTH_API, useValue: sdk },
        { provide: FIREBASE_SETTINGS, useValue: { ...SETTINGS, ...settings } },
      ],
    });
    return TestBed.inject(AuthService);
  }

  beforeEach(() => {
    vi.resetAllMocks();
    firebase.auth.currentUser = null;
    firebase.stateListener = undefined;
    firebase.getApps.mockReturnValue([]);
    firebase.initializeApp.mockReturnValue({ name: 'app' });
    firebase.initializeAuth.mockReturnValue(firebase.auth);
    firebase.auth.authStateReady.mockResolvedValue(undefined);
    firebase.createUserWithEmailAndPassword.mockResolvedValue({ user: ANA });
    firebase.signInWithEmailAndPassword.mockResolvedValue({ user: ANA });
    firebase.signOut.mockResolvedValue(undefined);
    firebase.onAuthStateChanged.mockImplementation((_auth: unknown, listener: (user: unknown) => void) => {
      firebase.stateListener = listener;
      return () => undefined;
    });
  });

  describe('inicialización', () => {
    it('usa IndexedDB como persistencia y la configuración recibida', async () => {
      await freshService().login('ana@example.com', 'clave-segura');
      expect(firebase.initializeApp).toHaveBeenCalledWith({
        apiKey: 'clave-de-prueba',
        authDomain: 'demo-tasklist.firebaseapp.com',
        projectId: 'demo-tasklist',
        appId: '1:0:web:prueba',
      });
      expect(firebase.initializeAuth).toHaveBeenCalledWith({ name: 'app' }, { persistence: firebase.persistence });
      expect(firebase.getAuth).not.toHaveBeenCalled();
    });

    it('conecta el emulador solo si la configuración lo pide', async () => {
      await freshService({ useEmulator: true }).login('ana@example.com', 'clave-segura');
      expect(firebase.connectAuthEmulator).toHaveBeenCalledWith(firebase.auth, AUTH_EMULATOR_URL, {
        disableWarnings: true,
      });
      expect(AUTH_EMULATOR_URL).toBe('http://127.0.0.1:9099');

      firebase.connectAuthEmulator.mockClear();
      await freshService({ useEmulator: false }).login('ana@example.com', 'clave-segura');
      expect(firebase.connectAuthEmulator).not.toHaveBeenCalled();
    });

    it('reutiliza la app y la autenticación ya creadas (recarga en caliente)', async () => {
      firebase.getApps.mockReturnValue([{ name: 'app' }]);
      firebase.getApp.mockReturnValue({ name: 'existente' });
      firebase.initializeAuth.mockImplementation(() => {
        throw firebaseError('auth/already-initialized');
      });
      firebase.getAuth.mockReturnValue(firebase.auth);

      expect(await freshService({ useEmulator: true }).login('ana@example.com', 'clave-segura')).toEqual({ ok: true });
      expect(firebase.initializeApp).not.toHaveBeenCalled();
      expect(firebase.getAuth).toHaveBeenCalledWith({ name: 'existente' });
      expect(firebase.connectAuthEmulator).not.toHaveBeenCalled();
    });
  });

  describe('registro', () => {
    it('crea la cuenta con el correo normalizado y deja la sesión abierta', async () => {
      const auth = freshService();
      expect(await auth.register('  Ana@Example.COM ', 'clave-segura')).toEqual({ ok: true });
      expect(firebase.createUserWithEmailAndPassword).toHaveBeenCalledWith(
        firebase.auth,
        'ana@example.com',
        'clave-segura',
      );
      expect(auth.user()).toEqual(ANA);
    });

    it('no confirma si el correo ya tiene cuenta con más detalle del inevitable', async () => {
      firebase.createUserWithEmailAndPassword.mockRejectedValue(firebaseError('auth/email-already-in-use'));
      const auth = freshService();
      const result = await auth.register('ana@example.com', 'clave-segura');
      expect(result).toEqual({ ok: false, error: authErrorMessage(firebaseError('auth/email-already-in-use')) });
      expect(JSON.stringify(result)).not.toContain('ana@example.com');
      expect(auth.user()).toBeNull();
    });
  });

  describe('inicio de sesión', () => {
    it('entra con el correo normalizado y expone uid y correo', async () => {
      const auth = freshService();
      expect(await auth.login('ANA@example.com', 'clave-segura')).toEqual({ ok: true });
      expect(firebase.signInWithEmailAndPassword).toHaveBeenCalledWith(
        firebase.auth,
        'ana@example.com',
        'clave-segura',
      );
      expect(auth.user()).toEqual(ANA);
    });

    it.each([
      ['auth/invalid-credential', 'Correo o contraseña incorrectos.'],
      ['auth/wrong-password', 'Correo o contraseña incorrectos.'],
      ['auth/user-not-found', 'Correo o contraseña incorrectos.'],
      ['auth/user-disabled', 'Esta cuenta está desactivada.'],
      ['auth/too-many-requests', 'Demasiados intentos. Espera un momento.'],
      ['auth/network-request-failed', 'Sin conexión: el primer inicio de sesión necesita internet.'],
      ['auth/weak-password', 'La contraseña es demasiado débil. Usa al menos 8 caracteres.'],
      ['auth/algo-desconocido', 'No se pudo completar la operación. Inténtalo de nuevo.'],
    ])('traduce %s a un mensaje genérico en español', async (code, message) => {
      firebase.signInWithEmailAndPassword.mockRejectedValue(firebaseError(code));
      const auth = freshService();
      expect(await auth.login('ana@example.com', 'clave-segura')).toEqual({ ok: false, error: message });
      expect(auth.user()).toBeNull();
    });

    it('un error sin código (o que no es un Error) también da el mensaje genérico', () => {
      const generic = 'No se pudo completar la operación. Inténtalo de nuevo.';
      expect(authErrorMessage(new Error('boom'))).toBe(generic);
      expect(authErrorMessage('texto')).toBe(generic);
      expect(authErrorMessage(null)).toBe(generic);
    });

    it('no escribe contraseñas ni tokens en la consola', async () => {
      const spies = (['log', 'info', 'warn', 'error', 'debug'] as const).map((method) =>
        vi.spyOn(console, method).mockImplementation(() => undefined),
      );
      firebase.signInWithEmailAndPassword.mockRejectedValue(firebaseError('auth/invalid-credential'));
      await freshService().login('ana@example.com', 'clave-secreta-123');
      for (const spy of spies) {
        expect(spy).not.toHaveBeenCalled();
        spy.mockRestore();
      }
    });
  });

  describe('validación local (no se llama a Firebase)', () => {
    it.each([
      '',
      'ana',
      'ana@',
      '@example.com',
      'ana@correo',
      'ana perez@example.com',
      `${'a'.repeat(250)}@example.com`,
    ])('rechaza el correo "%s" con registro y con login', async (email) => {
      const auth = freshService();
      const expected = { ok: false, error: 'Escribe un correo válido, por ejemplo ana@example.com.' };
      expect(await auth.register(email, 'clave-segura')).toEqual(expected);
      expect(await auth.login(email, 'clave-segura')).toEqual(expected);
      expect(firebase.createUserWithEmailAndPassword).not.toHaveBeenCalled();
      expect(firebase.signInWithEmailAndPassword).not.toHaveBeenCalled();
    });

    it('exige 8 caracteres como mínimo en la contraseña', async () => {
      const auth = freshService();
      const expected = { ok: false, error: 'La contraseña debe tener al menos 8 caracteres.' };
      expect(await auth.register('ana@example.com', '1234567')).toEqual(expected);
      expect(await auth.login('ana@example.com', '1234567')).toEqual(expected);
      expect(firebase.createUserWithEmailAndPassword).not.toHaveBeenCalled();
      expect(firebase.signInWithEmailAndPassword).not.toHaveBeenCalled();
      expect(await auth.register('ana@example.com', '12345678')).toEqual({ ok: true });
    });
  });

  describe('cierre de sesión', () => {
    it('cierra la sesión en Firebase y deja user() en null', async () => {
      const auth = freshService();
      await auth.login('ana@example.com', 'clave-segura');
      await auth.logout();
      expect(firebase.signOut).toHaveBeenCalledWith(firebase.auth);
      expect(auth.user()).toBeNull();
    });

    it('queda cerrada en la app aunque Firebase falle', async () => {
      firebase.signOut.mockRejectedValue(firebaseError('auth/network-request-failed'));
      const auth = freshService();
      await auth.login('ana@example.com', 'clave-segura');
      await expect(auth.logout()).resolves.toBeUndefined();
      expect(auth.user()).toBeNull();
    });
  });

  describe('restore', () => {
    it('espera a que Firebase lea la sesión guardada y la expone', async () => {
      firebase.auth.currentUser = { ...ANA, getIdToken: vi.fn() };
      let release: () => void = () => undefined;
      firebase.auth.authStateReady.mockReturnValue(new Promise<void>((resolve) => (release = resolve)));
      const auth = freshService();

      const restoring = auth.restore();
      expect(auth.user()).toBeNull();
      release();
      await restoring;
      expect(auth.user()).toEqual(ANA);
    });

    it('sin sesión guardada deja user() en null y solo lee una vez', async () => {
      const auth = freshService();
      await auth.restore();
      await auth.restore();
      expect(auth.user()).toBeNull();
      expect(firebase.auth.authStateReady).toHaveBeenCalledTimes(1);
    });

    it('sigue a Firebase si cierra o cambia la sesión por su cuenta', async () => {
      const auth = freshService();
      await auth.restore();
      firebase.stateListener?.({ ...ANA, displayName: 'no se expone' });
      expect(auth.user()).toEqual(ANA);
      firebase.stateListener?.(null);
      expect(auth.user()).toBeNull();
    });
  });

  describe('idToken', () => {
    it('entrega el ID token del usuario actual', async () => {
      const getIdToken = vi.fn().mockResolvedValue('token-123');
      firebase.auth.currentUser = { ...ANA, getIdToken };
      expect(await freshService().idToken()).toBe('token-123');
      expect(getIdToken).toHaveBeenCalledWith();
    });

    it('es null sin sesión', async () => {
      expect(await freshService().idToken()).toBeNull();
    });

    it('es null (sin lanzar) si no se pudo obtener', async () => {
      firebase.auth.currentUser = {
        ...ANA,
        getIdToken: vi.fn().mockRejectedValue(firebaseError('auth/network-request-failed')),
      };
      expect(await freshService().idToken()).toBeNull();
    });
  });

  describe('eliminar la cuenta', () => {
    const FIREBASE_USER = { ...ANA, getIdToken: vi.fn() };
    let calls: string[];
    let deleteAllTasks: ReturnType<typeof vi.fn>;
    let removeUserData: ReturnType<typeof vi.fn>;
    let reopenUser: ReturnType<typeof vi.fn>;

    async function signedIn(): Promise<AuthService> {
      TestBed.resetTestingModule();
      TestBed.configureTestingModule({
        providers: [
          { provide: FIREBASE_AUTH_API, useValue: sdk },
          { provide: FIREBASE_SETTINGS, useValue: SETTINGS },
          { provide: TaskApiService, useValue: { deleteAllTasks } },
          { provide: EncryptedStorageService, useValue: { removeUserData, reopenUser } },
        ],
      });
      const auth = TestBed.inject(AuthService);
      await auth.login('ana@example.com', 'clave-segura');
      firebase.auth.currentUser = FIREBASE_USER;
      return auth;
    }

    beforeEach(() => {
      calls = [];
      deleteAllTasks = vi.fn(async () => void calls.push('servidor'));
      removeUserData = vi.fn(async () => void calls.push('local'));
      reopenUser = vi.fn();
      firebase.credential.mockImplementation((email: string, password: string) => ({ email, password }));
      firebase.reauthenticateWithCredential.mockImplementation(async () => void calls.push('reautenticar'));
      firebase.deleteUser.mockImplementation(async () => void calls.push('cuenta'));
    });

    it('camino feliz: reautentica, borra el servidor, luego lo local y la llave, y al final la cuenta', async () => {
      const auth = await signedIn();

      expect(await auth.deleteAccount('clave-segura')).toEqual({ ok: true });

      expect(calls).toEqual(['reautenticar', 'servidor', 'local', 'cuenta']);
      expect(firebase.credential).toHaveBeenCalledWith('ana@example.com', 'clave-segura');
      expect(firebase.reauthenticateWithCredential).toHaveBeenCalledWith(FIREBASE_USER, {
        email: 'ana@example.com',
        password: 'clave-segura',
      });
      expect(firebase.deleteUser).toHaveBeenCalledWith(FIREBASE_USER);
      expect(auth.user()).toBeNull();
      expect(firebase.signOut).toHaveBeenCalled();
      expect(auth.deletingAccount()).toBe(false);
    });

    it('borra los tres datos locales del usuario (tareas, borrados y consentimiento) y su llave', async () => {
      const auth = await signedIn();
      await auth.deleteAccount('clave-segura');
      expect(removeUserData).toHaveBeenCalledWith('uid-ana', [
        'tareas:v2:uid-ana',
        'tareas-borradas:v2:uid-ana',
        'politica-aceptada:uid-ana',
      ]);
    });

    it('contraseña incorrecta: no toca el servidor, ni lo local, ni la cuenta', async () => {
      firebase.reauthenticateWithCredential.mockRejectedValue(firebaseError('auth/invalid-credential'));
      const auth = await signedIn();

      expect(await auth.deleteAccount('mala-clave-1')).toEqual({ ok: false, error: 'La contraseña no es correcta.' });

      expect(deleteAllTasks).not.toHaveBeenCalled();
      expect(removeUserData).not.toHaveBeenCalled();
      expect(firebase.deleteUser).not.toHaveBeenCalled();
      expect(auth.user()).toEqual(ANA);
      expect(auth.deletingAccount()).toBe(false);
    });

    it('si falla el servidor aborta: no borra lo local ni la cuenta, y no quedan datos huérfanos', async () => {
      deleteAllTasks.mockRejectedValue(new ApiError('server', 'Error del servidor (503).'));
      const auth = await signedIn();

      const result = await auth.deleteAccount('clave-segura');

      expect(result.ok).toBe(false);
      expect(result).toEqual({ ok: false, error: expect.stringContaining('no se eliminó nada') });
      expect(removeUserData).not.toHaveBeenCalled();
      expect(firebase.deleteUser).not.toHaveBeenCalled();
      expect(firebase.signOut).not.toHaveBeenCalled();
      expect(auth.user()).toEqual(ANA);
    });

    it('sin conexión con el servidor también aborta, con un mensaje de red', async () => {
      deleteAllTasks.mockRejectedValue(new ApiError('offline', 'Sin conexión con el servidor.'));
      const auth = await signedIn();

      expect(await auth.deleteAccount('clave-segura')).toEqual({
        ok: false,
        error: expect.stringContaining('Sin conexión'),
      });
      expect(removeUserData).not.toHaveBeenCalled();
      expect(firebase.deleteUser).not.toHaveBeenCalled();
    });

    it('si falla el borrado local (llave) no borra la cuenta: se puede reintentar', async () => {
      removeUserData.mockRejectedValue(new Error('Keystore'));
      const auth = await signedIn();

      expect((await auth.deleteAccount('clave-segura')).ok).toBe(false);
      expect(firebase.deleteUser).not.toHaveBeenCalled();
      expect(auth.user()).toEqual(ANA);
    });

    it('si Firebase falla al borrar la cuenta (datos ya borrados), avisa con un mensaje propio y reabre al usuario', async () => {
      firebase.deleteUser.mockRejectedValue(firebaseError('auth/network-request-failed'));
      const auth = await signedIn();

      expect(await auth.deleteAccount('clave-segura')).toEqual({ ok: false, error: ACCOUNT_NOT_DELETED_MESSAGE });
      expect(ACCOUNT_NOT_DELETED_MESSAGE).toBe(
        'Tus datos ya se borraron, pero la cuenta no se pudo eliminar. Vuelve a intentarlo con conexión.',
      );
      expect(reopenUser).toHaveBeenCalledWith('uid-ana');
      expect(auth.user()).toEqual(ANA);
      expect(auth.deletingAccount()).toBe(false);
    });

    it('si falla el borrado local, también reabre al usuario (la cuenta sigue viva)', async () => {
      removeUserData.mockRejectedValue(new Error('Keystore'));
      const auth = await signedIn();
      await auth.deleteAccount('clave-segura');
      expect(reopenUser).toHaveBeenCalledWith('uid-ana');
    });

    it('los ganchos: espera a la sincronización antes del servidor y vacía las tareas después de lo local y antes de la cuenta', async () => {
      const auth = await signedIn();
      auth.addDeleteAccountHooks({
        beforeDelete: async () => void calls.push('esperar-sync'),
        afterLocalDataRemoved: () => void calls.push('vaciar-tareas'),
      });

      await auth.deleteAccount('clave-segura');

      expect(calls).toEqual(['reautenticar', 'esperar-sync', 'servidor', 'local', 'vaciar-tareas', 'cuenta']);
    });

    it('si el servidor responde 410 al borrar (cuenta ya eliminada), sigue con el resto', async () => {
      deleteAllTasks.mockRejectedValue(new ApiError('gone', 'Esta cuenta ya no existe.'));
      const auth = await signedIn();

      expect(await auth.deleteAccount('clave-segura')).toEqual({ ok: true });
      expect(firebase.deleteUser).toHaveBeenCalled();
    });

    it('SyncService puede saber que se está eliminando la cuenta (deletingAccount) mientras dura', async () => {
      let during: boolean | undefined;
      const auth = await signedIn();
      deleteAllTasks.mockImplementation(async () => {
        during = auth.deletingAccount();
      });
      await auth.deleteAccount('clave-segura');
      expect(during).toBe(true);
      expect(auth.deletingAccount()).toBe(false);
    });

    it('exige contraseña y sesión, y no llama a nada sin ellas', async () => {
      const auth = await signedIn();
      expect((await auth.deleteAccount('')).ok).toBe(false);
      expect(firebase.reauthenticateWithCredential).not.toHaveBeenCalled();

      await auth.logout();
      expect(await auth.deleteAccount('clave-segura')).toEqual({ ok: false, error: 'No hay una sesión abierta.' });
      expect(deleteAllTasks).not.toHaveBeenCalled();
    });

    it.each([
      ['auth/wrong-password', 'La contraseña no es correcta.'],
      ['auth/invalid-credential', 'La contraseña no es correcta.'],
      ['auth/too-many-requests', 'Demasiados intentos. Espera un momento.'],
      ['auth/network-request-failed', 'Sin conexión: para eliminar la cuenta necesitas internet.'],
      ['auth/algo-desconocido', 'No se pudo eliminar la cuenta. Inténtalo de nuevo.'],
    ])('traduce %s a un mensaje en español', (code, message) => {
      expect(deleteAccountErrorMessage(firebaseError(code))).toBe(message);
    });

    it('no escribe contraseñas ni correos en la consola', async () => {
      const spies = (['log', 'info', 'warn', 'error', 'debug'] as const).map((method) =>
        vi.spyOn(console, method).mockImplementation(() => undefined),
      );
      firebase.reauthenticateWithCredential.mockRejectedValue(firebaseError('auth/invalid-credential'));
      await (await signedIn()).deleteAccount('clave-secreta-123');
      for (const spy of spies) {
        expect(spy).not.toHaveBeenCalled();
        spy.mockRestore();
      }
    });
  });
});
