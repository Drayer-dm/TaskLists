import { computed, inject, Injectable, InjectionToken, Injector, signal } from '@angular/core';
import { getApp, getApps, initializeApp } from 'firebase/app';
import type { Auth } from 'firebase/auth';
import {
  connectAuthEmulator,
  createUserWithEmailAndPassword,
  deleteUser,
  EmailAuthProvider,
  indexedDBLocalPersistence,
  initializeAuth,
  reauthenticateWithCredential,
  signInWithEmailAndPassword,
  signOut,
  getAuth,
  onAuthStateChanged,
} from 'firebase/auth';

import { environment } from '../../environments/environment';
import { firebaseConfig } from '../../environments/firebase.generated';
import { ApiError, toApiError } from '../api/api-error';
import { TaskApiService } from '../api/task-api.service';

import { EncryptedStorageService } from './encrypted-storage.service';
import { consentKey, deletedKey, tasksKey } from './user-data-keys';

export type FirebaseSettings = typeof firebaseConfig;

/** Funciones del SDK de Firebase que usa AuthService */
export interface FirebaseAuthApi {
  initializeApp: typeof initializeApp;
  getApps: typeof getApps;
  getApp: typeof getApp;
  initializeAuth: typeof initializeAuth;
  getAuth: typeof getAuth;
  connectAuthEmulator: typeof connectAuthEmulator;
  indexedDBLocalPersistence: typeof indexedDBLocalPersistence;
  signInWithEmailAndPassword: typeof signInWithEmailAndPassword;
  createUserWithEmailAndPassword: typeof createUserWithEmailAndPassword;
  signOut: typeof signOut;
  onAuthStateChanged: typeof onAuthStateChanged;
  reauthenticateWithCredential: typeof reauthenticateWithCredential;
  EmailAuthProvider: Pick<typeof EmailAuthProvider, 'credential'>;
  deleteUser: typeof deleteUser;
}

/**
 * SDK de Firebase inyectable. Las pruebas proveen un doble: vi.mock de módulos externos depende del orden
 * de carga del bundle y fallaba de forma intermitente.
 */
export const FIREBASE_AUTH_API = new InjectionToken<FirebaseAuthApi>('FirebaseAuthApi', {
  providedIn: 'root',
  factory: () => ({
    initializeApp,
    getApps,
    getApp,
    initializeAuth,
    getAuth,
    connectAuthEmulator,
    indexedDBLocalPersistence,
    signInWithEmailAndPassword,
    createUserWithEmailAndPassword,
    signOut,
    onAuthStateChanged,
    reauthenticateWithCredential,
    EmailAuthProvider,
    deleteUser,
  }),
});

/** Configuración de Firebase (la genera scripts/generar-config-firebase.mjs). En las pruebas se puede cambiar. */
export const FIREBASE_SETTINGS = new InjectionToken<FirebaseSettings>('FirebaseSettings', {
  providedIn: 'root',
  factory: () => firebaseConfig,
});

/** Dirección del emulador de Firebase Auth (solo desarrollo, nunca en producción) */
export const AUTH_EMULATOR_URL = 'http://127.0.0.1:9099';

export const PASSWORD_MIN_LENGTH = 8;
const EMAIL_MAX_LENGTH = 254;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Usuario con sesión abierta */
export interface AuthUser {
  /** Identificador único e inmutable en Firebase: es la clave de sus datos */
  uid: string;
  email: string | null;
}

export type AuthResult = { ok: true } | { ok: false; error: string };

/** Resultado de eliminar la cuenta */
export type DeleteAccountResult = AuthResult;

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

/** Valida el formulario antes de llamar a Firebase. Devuelve el mensaje de error o null si está bien. */
export function validateCredentials(email: string, password: string): string | null {
  const clean = normalizeEmail(email);
  if (clean.length > EMAIL_MAX_LENGTH || !EMAIL_PATTERN.test(clean)) {
    return 'Escribe un correo válido, por ejemplo ana@example.com.';
  }
  if (password.length < PASSWORD_MIN_LENGTH) {
    return `La contraseña debe tener al menos ${PASSWORD_MIN_LENGTH} caracteres.`;
  }
  return null;
}

/** Mensaje en español (y genérico, sin revelar qué cuentas existen) para cada error de Firebase */
export function authErrorMessage(error: unknown): string {
  const code = typeof error === 'object' && error !== null ? (error as { code?: unknown }).code : undefined;
  switch (code) {
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
      return 'Correo o contraseña incorrectos.';
    case 'auth/email-already-in-use':
      // Ojo: esto SÍ revela que el correo ya existe. Firebase devuelve EMAIL_EXISTS en el registro aunque
      // esté activa la protección contra enumeración de correos (esa protección solo afecta al login y a
      // la recuperación de contraseña), así que no se puede ocultar. Se mantiene un texto amable.
      return 'No se pudo crear la cuenta con esos datos. Si ya tienes una, inicia sesión.';
    case 'auth/user-disabled':
      // Es un estado real y accionable de la cuenta, y solo se llega aquí con la contraseña correcta
      // (con una incorrecta Firebase responde invalid-credential), así que no filtra qué cuentas existen.
      return 'Esta cuenta está desactivada.';
    case 'auth/too-many-requests':
      return 'Demasiados intentos. Espera un momento.';
    case 'auth/network-request-failed':
      return 'Sin conexión: el primer inicio de sesión necesita internet.';
    case 'auth/weak-password':
      return `La contraseña es demasiado débil. Usa al menos ${PASSWORD_MIN_LENGTH} caracteres.`;
    default:
      return 'No se pudo completar la operación. Inténtalo de nuevo.';
  }
}

/** Mensaje cuando los datos ya se borraron pero Firebase no pudo eliminar la cuenta */
export const ACCOUNT_NOT_DELETED_MESSAGE =
  'Tus datos ya se borraron, pero la cuenta no se pudo eliminar. Vuelve a intentarlo con conexión.';

/**
 * Pasos que otros servicios enganchan al borrado de la cuenta. Es un gancho (y no una inyección directa)
 * porque SyncService y TaskService dependen de AuthService: inyectarlos aquí sería una dependencia circular.
 */
export interface DeleteAccountHooks {
  /** Antes de tocar el servidor: p. ej. esperar a que termine la sincronización en curso */
  beforeDelete?: () => Promise<void>;
  /** Justo después de borrar los datos del teléfono: p. ej. vaciar la lista en memoria */
  afterLocalDataRemoved?: () => void;
}

/** Mensaje en español para un fallo al eliminar la cuenta (reautenticar, borrar datos del servidor o la cuenta) */
export function deleteAccountErrorMessage(error: unknown): string {
  if (error instanceof ApiError) {
    // Falló el paso del servidor: no se borró nada de la cuenta ni del teléfono
    return error.kind === 'offline' || error.kind === 'timeout'
      ? 'Sin conexión con el servidor: no se eliminó nada. Revisa tu conexión e inténtalo de nuevo.'
      : 'No se pudieron borrar tus datos del servidor, así que no se eliminó nada. Inténtalo de nuevo en un momento.';
  }
  const code = typeof error === 'object' && error !== null ? (error as { code?: unknown }).code : undefined;
  switch (code) {
    case 'auth/wrong-password':
    case 'auth/invalid-credential':
      return 'La contraseña no es correcta.';
    case 'auth/too-many-requests':
      return 'Demasiados intentos. Espera un momento.';
    case 'auth/network-request-failed':
      return 'Sin conexión: para eliminar la cuenta necesitas internet.';
    case 'auth/requires-recent-login':
      return 'Por seguridad, escribe tu contraseña otra vez para eliminar la cuenta.';
    default:
      return 'No se pudo eliminar la cuenta. Inténtalo de nuevo.';
  }
}

/**
 * Crea (o reutiliza) la autenticación de Firebase.
 * - initializeAuth con IndexedDB y sin resolvers de popup/redirect: getAuth() en el WebView de Capacitor da problemas.
 * - El emulador solo se conecta en desarrollo y si la configuración lo pide.
 */
function createAuth(settings: FirebaseSettings, sdk: FirebaseAuthApi): Auth {
  if (environment.production && settings.modo !== 'produccion') {
    // Pasa si se compila con "ng build" a mano tras haber generado la configuración de desarrollo
    throw new Error('Configuración de Firebase de desarrollo en una compilación de producción: usa npm run build.');
  }
  const { apiKey, authDomain, projectId, appId } = settings;
  const app = sdk.getApps().length ? sdk.getApp() : sdk.initializeApp({ apiKey, authDomain, projectId, appId });
  let auth: Auth;
  try {
    auth = sdk.initializeAuth(app, { persistence: sdk.indexedDBLocalPersistence });
  } catch {
    // Ya estaba inicializada (recarga en caliente): se reutiliza
    return sdk.getAuth(app);
  }
  if (!environment.production && settings.useEmulator) {
    sdk.connectAuthEmulator(auth, AUTH_EMULATOR_URL, { disableWarnings: true });
  }
  return auth;
}

/*
 * Autenticación con Firebase Authentication (correo y contraseña).
 * - La contraseña solo viaja a Firebase por HTTPS: la app no la guarda ni la registra.
 * - La sesión queda en IndexedDB: se recupera sin internet al abrir la app.
 * - Cada usuario se identifica por su uid; TaskService lo usa en las claves de almacenamiento.
 * - Para la API se envía el ID token de Firebase (idToken()); el servidor lo verifica.
 */
@Injectable({ providedIn: 'root' })
export class AuthService {
  private readonly settings = inject(FIREBASE_SETTINGS);
  private readonly sdk = inject(FIREBASE_AUTH_API);
  private readonly storage = inject(EncryptedStorageService);
  private readonly injector = inject(Injector);
  private readonly current = signal<AuthUser | null>(null);
  private readonly deleting = signal(false);

  /** true mientras se elimina la cuenta: SyncService no debe enviar nada (volvería a crear datos en el servidor) */
  readonly deletingAccount = this.deleting.asReadonly();

  /** Usuario con sesión abierta (null = nadie). Mismo objeto mientras no cambie el usuario. */
  readonly user = computed(() => this.current(), {
    equal: (a, b) => a?.uid === b?.uid && a?.email === b?.email,
  });

  private readonly deleteHooks: DeleteAccountHooks[] = [];
  private auth?: Auth;
  private restoring?: Promise<void>;

  /** Recupera la sesión guardada (al abrir la app). Espera a que Firebase termine de leerla. */
  restore(): Promise<void> {
    this.restoring ??= this.readSession();
    return this.restoring;
  }

  async register(email: string, password: string): Promise<AuthResult> {
    const error = validateCredentials(email, password);
    if (error) {
      return { ok: false, error };
    }
    try {
      const { user } = await this.sdk.createUserWithEmailAndPassword(this.firebase(), normalizeEmail(email), password);
      this.current.set(toAuthUser(user));
      return { ok: true };
    } catch (failure) {
      return { ok: false, error: authErrorMessage(failure) };
    }
  }

  async login(email: string, password: string): Promise<AuthResult> {
    const error = validateCredentials(email, password);
    if (error) {
      return { ok: false, error };
    }
    try {
      const { user } = await this.sdk.signInWithEmailAndPassword(this.firebase(), normalizeEmail(email), password);
      this.current.set(toAuthUser(user));
      return { ok: true };
    } catch (failure) {
      return { ok: false, error: authErrorMessage(failure) };
    }
  }

  /** Engancha pasos al borrado de la cuenta (ver DeleteAccountHooks) */
  addDeleteAccountHooks(hooks: DeleteAccountHooks): void {
    this.deleteHooks.push(hooks);
  }

  /** Cierra la sesión en Firebase y en el dispositivo */
  async logout(): Promise<void> {
    this.current.set(null);
    try {
      await this.sdk.signOut(this.firebase());
    } catch {
      // Sin acceso a Firebase igual queda cerrada en la app; el próximo arranque lo reintenta
    }
  }

  /**
   * Elimina la cuenta y todos sus datos. Pasos, en este orden (cada uno solo si el anterior salió bien):
   *  0. Reautentica con la contraseña (Firebase lo exige para borrar una cuenta).
   *  0b. Espera a que termine la sincronización en curso (gancho beforeDelete): si no, podría reescribir datos.
   *  1. Borra las tareas del servidor (DELETE /api/tasks). Si falla, se aborta SIN tocar nada más:
   *     así no quedan datos huérfanos en el servidor de una cuenta que ya no existe.
   *  2. Borra los datos del teléfono: tareas, borrados pendientes, consentimiento y la llave de cifrado (DEK).
   *  3. Borra la cuenta de Firebase y cierra la sesión.
   * Reintentar tras un fallo es seguro: cada paso se puede repetir. La contraseña no se guarda ni se registra.
   * Quien llama debe vaciar TaskService/SyncService y llevar al login cuando el resultado sea ok.
   */
  async deleteAccount(password: string): Promise<DeleteAccountResult> {
    const user = this.current();
    if (!user?.email || !password) {
      return {
        ok: false,
        error: user ? 'Escribe tu contraseña para eliminar la cuenta.' : 'No hay una sesión abierta.',
      };
    }
    if (this.deleting()) {
      return { ok: false, error: 'Ya se está eliminando la cuenta.' };
    }
    this.deleting.set(true);
    try {
      const auth = this.firebase();
      const firebaseUser = auth.currentUser;
      if (!firebaseUser || firebaseUser.uid !== user.uid) {
        return { ok: false, error: 'No hay una sesión abierta.' };
      }
      await this.sdk.reauthenticateWithCredential(
        firebaseUser,
        this.sdk.EmailAuthProvider.credential(user.email, password),
      );

      // deleting() ya es true: ninguna sincronización nueva envía nada; solo se espera a la que estaba en curso
      for (const hooks of this.deleteHooks) {
        await hooks.beforeDelete?.();
      }

      try {
        await this.injector.get(TaskApiService).deleteAllTasks();
      } catch (failure) {
        const apiError = toApiError(failure);
        // 410: el servidor ya tiene esta cuenta como eliminada; repetir el borrado es seguro y sigue adelante
        if (apiError.kind !== 'gone') {
          throw apiError;
        }
      }

      try {
        await this.storage.removeUserData(user.uid, [tasksKey(user.uid), deletedKey(user.uid), consentKey(user.uid)]);
      } catch (failure) {
        this.storage.reopenUser(user.uid); // la cuenta sigue viva: se puede reintentar
        throw failure;
      }
      for (const hooks of this.deleteHooks) {
        hooks.afterLocalDataRemoved?.();
      }

      try {
        await this.sdk.deleteUser(firebaseUser);
      } catch {
        // Los datos ya no están pero la cuenta sigue viva: se vuelve a permitir guardar y se explica
        this.storage.reopenUser(user.uid);
        return { ok: false, error: ACCOUNT_NOT_DELETED_MESSAGE };
      }
      this.current.set(null);
      try {
        await this.sdk.signOut(auth);
      } catch {
        // deleteUser ya cerró la sesión; si esto falla no importa
      }
      return { ok: true };
    } catch (failure) {
      return { ok: false, error: deleteAccountErrorMessage(failure) };
    } finally {
      this.deleting.set(false);
    }
  }

  /** ID token vigente para la API (el SDK lo renueva solo). null si no hay sesión o no se pudo obtener. */
  async idToken(): Promise<string | null> {
    try {
      return (await this.firebase().currentUser?.getIdToken()) ?? null;
    } catch {
      return null;
    }
  }

  private firebase(): Auth {
    if (!this.auth) {
      this.auth = createAuth(this.settings, this.sdk);
      // Mantiene la señal al día si Firebase cierra la sesión por su cuenta (cuenta borrada, token revocado)
      this.sdk.onAuthStateChanged(this.auth, (user) => this.current.set(user ? toAuthUser(user) : null));
    }
    return this.auth;
  }

  private async readSession(): Promise<void> {
    const auth = this.firebase();
    await auth.authStateReady();
    this.current.set(auth.currentUser ? toAuthUser(auth.currentUser) : null);
  }
}

function toAuthUser(user: { uid: string; email: string | null }): AuthUser {
  return { uid: user.uid, email: user.email };
}
