/*
 * Firebase Auth por su API REST, para las pruebas de Android (proyecto REAL, no el emulador):
 *   - la cuenta de prueba fija (E2E_EMAIL / E2E_PASSWORD de .env), y
 *   - borrar al terminar la cuenta que crea la prueba de registro.
 * Nunca se escribe en un log ni en un mensaje de error el correo, la contraseña ni un token.
 */

const IDENTITY_TOOLKIT = 'https://identitytoolkit.googleapis.com/v1';

/** Largo máximo del mensaje de Firebase que se muestra en un error */
const MENSAJE_MAX = 80;

/**
 * Error de la API REST de Firebase. `codigo` es la primera palabra del mensaje (p. ej. INVALID_LOGIN_CREDENTIALS,
 * EMAIL_NOT_FOUND) y sirve para decidir qué hacer; el mensaje del Error lleva el estado HTTP y el mensaje de
 * Firebase recortado (p. ej. "API key not valid. Please pass a valid API key.").
 */
export class FirebaseRestError extends Error {
  constructor(
    readonly codigo: string,
    operacion: string,
    estado?: number,
    detalle?: string,
  ) {
    super(`Firebase (${operacion}): ${estado !== undefined ? `HTTP ${estado} · ` : ''}${detalle ?? codigo}`);
  }
}

/**
 * Mensaje de Firebase listo para mostrar: recortado, sin saltos de línea y sin nada sensible. Los mensajes de
 * Firebase no llevan datos del usuario, pero por si acaso se tapan los valores que se enviaron (correo,
 * contraseña, token) y cualquier cosa con forma de token JWT.
 */
export function mensajeSeguro(mensaje: string, enviados: Record<string, unknown>): string {
  let texto = mensaje.replace(/\s+/g, ' ').trim();
  for (const valor of Object.values(enviados)) {
    if (typeof valor === 'string' && valor.length >= 3) {
      texto = texto.split(valor).join('[oculto]');
    }
  }
  texto = texto.replace(/eyJ[\w-]+\.[\w-]+\.[\w-]*/g, '[oculto]');
  return texto.length > MENSAJE_MAX ? `${texto.slice(0, MENSAJE_MAX)}…` : texto;
}

function variable(nombre: string): string {
  const valor = (process.env[nombre] ?? '').trim();
  if (!valor) throw new Error(`Falta ${nombre} en .env (ver .env.example).`);
  return valor;
}

/** Cuenta de prueba fija del proyecto real (definida en .env, fuera de git) */
export function cuentaDePrueba(): { email: string; password: string } {
  return { email: variable('E2E_EMAIL'), password: variable('E2E_PASSWORD') };
}

async function llamar<T>(operacion: string, cuerpo: Record<string, unknown>): Promise<T> {
  const url = `${IDENTITY_TOOLKIT}/accounts:${operacion}?key=${encodeURIComponent(variable('FIREBASE_API_KEY'))}`;
  const respuesta = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(cuerpo),
    signal: AbortSignal.timeout(20_000),
  });
  const datos = (await respuesta.json().catch(() => ({}))) as { error?: { message?: string } };
  if (!respuesta.ok) {
    // El mensaje de Firebase es un código ("EMAIL_NOT_FOUND", "INVALID_LOGIN_CREDENTIALS"...) o una frase corta
    // ("API key not valid..."), nunca datos del usuario. Aun así se recorta y se tapa lo enviado (mensajeSeguro).
    const mensaje = datos.error?.message ?? `HTTP ${respuesta.status}`;
    const codigo = mensaje.split(' ')[0] || 'DESCONOCIDO';
    throw new FirebaseRestError(codigo, operacion, respuesta.status, mensajeSeguro(mensaje, cuerpo));
  }
  return datos as T;
}

/** Inicia sesión por REST y devuelve el ID token (para llamar a la API propia o borrar la cuenta) */
export async function idTokenDe(email: string, password: string): Promise<string> {
  const { idToken } = await llamar<{ idToken: string }>('signInWithPassword', {
    email,
    password,
    returnSecureToken: true,
  });
  return idToken;
}

export async function borrarCuenta(idToken: string): Promise<void> {
  await llamar('delete', { idToken });
}
