import type { PolicyDocument } from '../ui/organisms';

/*
 * Texto de la política de privacidad, los permisos y las condiciones de uso.
 * La fuente es docs/PRIVACIDAD.md (la URL pública): si cambias uno, cambia el otro.
 * privacy.content.spec.ts compara este archivo con el Markdown y falla si se desincronizan.
 */

/** Versión vigente de la política: se guarda con el consentimiento y, si cambia, se puede volver a pedir */
export const PRIVACY_VERSION = '1.1';

export const PRIVACY_DOCUMENT: PolicyDocument = {
  title: 'Política de privacidad, permisos y condiciones de uso de TaskList',
  version: PRIVACY_VERSION,
  date: '5 de diciembre de 2026',
  notice:
    'Este texto corresponde a un proyecto académico de la asignatura Desarrollo de aplicaciones móviles. No constituye asesoría legal.',
  sections: [
    {
      title: 'Qué datos usamos y para qué',
      blocks: [
        {
          type: 'table',
          columns: ['Dato', 'Para qué', 'Dónde se guarda', 'Se comparte con'],
          rows: [
            [
              'Correo y sesión de Firebase',
              'Iniciar sesión y saber de quién son las tareas',
              'Firebase (Google) y la sesión, en el teléfono',
              'Firebase (Google)',
            ],
            [
              'Título, descripción y fecha de la tarea; el clima obtenido (temperatura y descripción) y, si la importaste, su identificador externo de DummyJSON',
              'Mostrar y gestionar tus tareas',
              'Teléfono (cifrado) y servidor del proyecto',
              'Servidor del proyecto, asociado a tu identificador de Firebase',
            ],
            [
              'Ubicación precisa (latitud, longitud y precisión)',
              'Guardar dónde creaste la tarea, si lo aceptas',
              'Teléfono (cifrado) y servidor del proyecto',
              'Servidor del proyecto',
            ],
            [
              'Zona aproximada (2 decimales, unos 1 km)',
              'Mostrar el clima de tu zona',
              'No se guarda: solo se envía en la consulta. El clima obtenido (temperatura y descripción) se guarda con la tarea',
              'Open-Meteo',
            ],
            [
              'Foto de la tarea',
              'Adjuntar una imagen a una tarea',
              'Solo en el teléfono (cifrada)',
              'Nadie: nunca se envía al servidor',
            ],
          ],
        },
      ],
    },
    {
      title: 'Permisos del teléfono',
      blocks: [
        {
          type: 'paragraph',
          text: 'La app pide cada permiso solo cuando lo necesita, y siempre con una explicación antes.',
        },
        {
          type: 'table',
          columns: ['Permiso', 'Para qué', 'Cuándo se pide', 'Si lo rechazas'],
          rows: [
            [
              'Ubicación precisa y aproximada',
              'Guardar dónde creaste la tarea y mostrar el clima',
              'Al crear una tarea',
              'La tarea se crea sin ubicación y sin clima',
            ],
            ['Cámara', 'Adjuntar una foto a una tarea', 'Al tocar "Tomar foto"', 'La tarea se crea sin foto'],
            [
              'Internet y estado de la red',
              'Iniciar sesión, sincronizar y saber si hay conexión',
              'Al instalar la app',
              'No se pide en uso; sin red, la app sigue funcionando',
            ],
          ],
        },
        {
          type: 'paragraph',
          text: 'Para revisar o revocar un permiso, ve a Ajustes de Android → Aplicaciones → TaskList → Permisos.',
        },
      ],
    },
    {
      title: 'Servicios de terceros',
      blocks: [
        {
          type: 'list',
          items: [
            {
              term: 'Firebase Authentication (Google):',
              text: 'recibe tu correo y tu contraseña para iniciar sesión, y gestiona tu cuenta. La app no guarda tu contraseña.',
            },
            {
              term: 'Open-Meteo:',
              text: 'recibe solo una zona aproximada, redondeada a 2 decimales, para mostrar el clima.',
            },
            {
              term: 'DummyJSON:',
              text: 'API pública de la que se descargan tareas de ejemplo. No recibe ningún dato tuyo.',
            },
          ],
        },
        { type: 'paragraph', text: 'No hay publicidad, analítica, venta de datos ni seguimiento entre apps.' },
      ],
    },
    {
      title: 'Cómo protegemos tus datos',
      blocks: [
        {
          type: 'list',
          items: [
            { text: 'Todas las conexiones usan HTTPS.' },
            {
              text: 'Las tareas se guardan cifradas en el teléfono con AES-GCM de 256 bits. La llave está protegida por el almacén de llaves de Android (Keystore).',
            },
            { text: 'Cada cuenta solo ve sus tareas.' },
            {
              text: 'La contraseña nunca llega al servidor del proyecto. Ese servidor solo recibe un token de sesión, que verifica.',
            },
            {
              text: 'La copia de seguridad de Android y la transferencia entre dispositivos están desactivadas para los datos de la app.',
            },
          ],
        },
      ],
    },
    {
      title: 'Cuánto tiempo guardamos tus datos',
      blocks: [
        {
          type: 'list',
          items: [
            { text: 'Guardamos tus datos mientras tengas la cuenta.' },
            {
              text: 'Al cerrar sesión, la lista se quita de la memoria y la sesión se cierra. Los datos cifrados quedan en el teléfono para cuando vuelvas a entrar.',
            },
            { text: 'Al eliminar tu cuenta, los datos se borran (ver la sección siguiente).' },
          ],
        },
      ],
    },
    {
      title: 'Tus derechos y cómo eliminar tu cuenta',
      blocks: [
        { type: 'paragraph', text: 'Tienes derecho a:' },
        {
          type: 'list',
          items: [
            { term: 'Acceder', text: 'a tus datos: están en la app.' },
            { term: 'Corregirlos:', text: 'edita la tarea.' },
            { term: 'Eliminarlos:', text: 'borra tareas o elimina tu cuenta.' },
            { term: 'Oponerte:', text: 'no concedas los permisos que no quieras.' },
          ],
        },
        {
          type: 'paragraph',
          text: 'El proyecto toma como referencia la legislación chilena de protección de datos personales: la Ley 19.628 y la Ley 21.719, que la reemplaza. Este texto no certifica el cumplimiento de esas leyes.',
        },
        { type: 'paragraph', term: 'Para eliminar tu cuenta:', text: '' },
        {
          type: 'list',
          ordered: true,
          items: [
            { text: 'Abre el menú → "Privacidad, permisos y condiciones" → "Eliminar mi cuenta".' },
            { text: 'Escribe tu contraseña otra vez.' },
            {
              text: 'La app borra tus tareas del servidor, tus datos y la llave de cifrado de este teléfono, y después tu cuenta de Firebase.',
            },
          ],
        },
        {
          type: 'paragraph',
          term: 'Otros dispositivos:',
          text: 'los datos de otro teléfono donde hayas iniciado sesión no se borran desde aquí. En ese teléfono cierra sesión o desinstala la app.',
        },
        { type: 'paragraph', term: 'Atención:', text: 'esta acción no se puede deshacer.' },
      ],
    },
    {
      title: 'Condiciones de uso',
      blocks: [
        {
          type: 'list',
          ordered: true,
          items: [
            { text: 'TaskList es un proyecto académico, sin fines comerciales. Se ofrece sin garantías.' },
            { text: 'Tu cuenta es personal. Tú eres responsable de tu contraseña y de tu sesión.' },
            { text: 'No guardes en las tareas contenido ilegal ni ofensivo.' },
            { text: 'Podemos cerrar el servicio al terminar el curso.' },
            { text: 'Podemos cambiar estas condiciones. La versión vigente es la publicada aquí.' },
            { text: 'La app no está dirigida a menores de 14 años.' },
          ],
        },
      ],
    },
    {
      title: 'Cambios en esta política',
      blocks: [
        {
          type: 'paragraph',
          text: 'Si cambiamos esta política, actualizaremos el número de versión y la fecha de la parte superior.',
        },
      ],
    },
    {
      title: 'Contacto',
      blocks: [
        {
          type: 'paragraph',
          text: 'Para cualquier duda sobre tus datos, escribe a: [correo de contacto del equipo]',
        },
      ],
    },
  ],
};
