import type { Provider, WritableSignal } from '@angular/core';
import { computed, signal } from '@angular/core';

import { WeatherService } from '../app/api/weather.service';
import { AuthService } from '../app/services/auth.service';
import type { DataKeyStore } from '../app/services/data-key-store';
import { DATA_KEY_STORE } from '../app/services/data-key-store';
import { LocationService } from '../app/services/location.service';
import type { TaskLocation, TaskWeather } from '../app/task.model';

/*
 * Dobles de prueba (fakes) compartidos por las pruebas unitarias.
 * Reemplazan a los servicios que hablan con el hardware o con internet, así
 * cada prueba controla exactamente qué "responde" el dispositivo.
 */

/** Plaza de Armas de Santiago, precisión de 12 metros */
export const SANTIAGO: TaskLocation = { latitude: -33.4378, longitude: -70.6505, accuracy: 12 };
export const CLOUDY: TaskWeather = { temperature: 18, code: 3, description: 'Nublado' };
/** Foto mínima válida (JPEG en data URL) */
export const PHOTO = 'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQ==';

/** ID token que entrega la sesión falsa */
export const TEST_TOKEN = 'id-token-de-prueba';

/** Sesión falsa: `user` es el uid y se puede cambiar en la prueba para simular otro usuario */
export function fakeAuth(user: string | null = 'ana'): {
  provider: Provider;
  user: WritableSignal<string | null>;
  deleting: WritableSignal<boolean>;
} {
  const userSignal = signal<string | null>(user);
  const deleting = signal(false);
  return {
    user: userSignal,
    deleting,
    provider: {
      provide: AuthService,
      useValue: {
        user: computed(() => (userSignal() ? { uid: userSignal(), email: `${userSignal()}@correo.test` } : null)),
        idToken: async () => (userSignal() ? TEST_TOKEN : null),
        deletingAccount: deleting.asReadonly(),
        addDeleteAccountHooks: () => undefined,
        restore: async () => undefined,
        logout: async () => userSignal.set(null),
      },
    },
  };
}

/** GPS falso: responde `location` (null = sin permiso o sin señal) */
export function fakeLocation(location: TaskLocation | null = SANTIAGO): Provider {
  return {
    provide: LocationService,
    useValue: {
      getCurrentLocation: async () => location,
      checkPermission: async () => (location ? 'granted' : 'denied'),
      requestPermission: async () => 'granted',
    },
  };
}

/** API del clima falsa */
export function fakeWeather(weather: TaskWeather | null = CLOUDY): Provider {
  return { provide: WeatherService, useValue: { getCurrent: async () => weather } };
}

/**
 * Almacén de llaves falso, en memoria. Pasar el mismo `keys` a varios TestBed simula
 * "cerrar y volver a abrir la app" (la llave sobrevive). `created` cuenta las llaves creadas.
 */
export function fakeKeyStore(keys = new Map<string, CryptoKey>()): {
  provider: Provider;
  store: DataKeyStore;
  keys: Map<string, CryptoKey>;
  created: string[];
} {
  const created: string[] = [];
  const store: DataKeyStore = {
    get: async (uid) => keys.get(uid) ?? null,
    create: async (uid) => {
      const key = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
      keys.set(uid, key);
      created.push(uid);
      return key;
    },
    delete: async (uid) => {
      keys.delete(uid);
    },
  };
  return { provider: { provide: DATA_KEY_STORE, useValue: store }, store, keys, created };
}
