# Política de privacidad, permisos y condiciones de uso de TaskList

Versión 1.1 · Última actualización: 5 de diciembre de 2026

*Este texto corresponde a un proyecto académico de la asignatura Desarrollo de aplicaciones móviles. No constituye asesoría legal.*

## Qué datos usamos y para qué

| Dato | Para qué | Dónde se guarda | Se comparte con |
|---|---|---|---|
| Correo y sesión de Firebase | Iniciar sesión y saber de quién son las tareas | Firebase (Google) y la sesión, en el teléfono | Firebase (Google) |
| Título, descripción y fecha de la tarea; el clima obtenido (temperatura y descripción) y, si la importaste, su identificador externo de DummyJSON | Mostrar y gestionar tus tareas | Teléfono (cifrado) y servidor del proyecto | Servidor del proyecto, asociado a tu identificador de Firebase |
| Ubicación precisa (latitud, longitud y precisión) | Guardar dónde creaste la tarea, si lo aceptas | Teléfono (cifrado) y servidor del proyecto | Servidor del proyecto |
| Zona aproximada (2 decimales, unos 1 km) | Mostrar el clima de tu zona | No se guarda: solo se envía en la consulta. El clima obtenido (temperatura y descripción) se guarda con la tarea | Open-Meteo |
| Foto de la tarea | Adjuntar una imagen a una tarea | Solo en el teléfono (cifrada) | Nadie: nunca se envía al servidor |

## Permisos del teléfono

La app pide cada permiso solo cuando lo necesita, y siempre con una explicación antes.

| Permiso | Para qué | Cuándo se pide | Si lo rechazas |
|---|---|---|---|
| Ubicación precisa y aproximada | Guardar dónde creaste la tarea y mostrar el clima | Al crear una tarea | La tarea se crea sin ubicación y sin clima |
| Cámara | Adjuntar una foto a una tarea | Al tocar "Tomar foto" | La tarea se crea sin foto |
| Internet y estado de la red | Iniciar sesión, sincronizar y saber si hay conexión | Al instalar la app | No se pide en uso; sin red, la app sigue funcionando |

Para revisar o revocar un permiso, ve a Ajustes de Android → Aplicaciones → TaskList → Permisos.

## Servicios de terceros

- **Firebase Authentication (Google):** recibe tu correo y tu contraseña para iniciar sesión, y gestiona tu cuenta. La app no guarda tu contraseña.
- **Open-Meteo:** recibe solo una zona aproximada, redondeada a 2 decimales, para mostrar el clima.
- **DummyJSON:** API pública de la que se descargan tareas de ejemplo. No recibe ningún dato tuyo.

No hay publicidad, analítica, venta de datos ni seguimiento entre apps.

## Cómo protegemos tus datos

- Todas las conexiones usan HTTPS.
- Las tareas se guardan cifradas en el teléfono con AES-GCM de 256 bits. La llave está protegida por el almacén de llaves de Android (Keystore).
- Cada cuenta solo ve sus tareas.
- La contraseña nunca llega al servidor del proyecto. Ese servidor solo recibe un token de sesión, que verifica.
- La copia de seguridad de Android y la transferencia entre dispositivos están desactivadas para los datos de la app.

## Cuánto tiempo guardamos tus datos

- Guardamos tus datos mientras tengas la cuenta.
- Al cerrar sesión, la lista se quita de la memoria y la sesión se cierra. Los datos cifrados quedan en el teléfono para cuando vuelvas a entrar.
- Al eliminar tu cuenta, los datos se borran (ver la sección siguiente).

## Tus derechos y cómo eliminar tu cuenta

Tienes derecho a:

- **Acceder** a tus datos: están en la app.
- **Corregirlos**: edita la tarea.
- **Eliminarlos**: borra tareas o elimina tu cuenta.
- **Oponerte**: no concedas los permisos que no quieras.

El proyecto toma como referencia la legislación chilena de protección de datos personales: la Ley 19.628 y la Ley 21.719, que la reemplaza. Este texto no certifica el cumplimiento de esas leyes.

**Para eliminar tu cuenta:**

1. Abre el menú → "Privacidad, permisos y condiciones" → "Eliminar mi cuenta".
2. Escribe tu contraseña otra vez.
3. La app borra tus tareas del servidor, tus datos y la llave de cifrado de este teléfono, y después tu cuenta de Firebase.

**Otros dispositivos:** los datos de otro teléfono donde hayas iniciado sesión no se borran desde aquí. En ese teléfono cierra sesión o desinstala la app.

**Atención:** esta acción no se puede deshacer.

## Condiciones de uso

1. TaskList es un proyecto académico, sin fines comerciales. Se ofrece sin garantías.
2. Tu cuenta es personal. Tú eres responsable de tu contraseña y de tu sesión.
3. No guardes en las tareas contenido ilegal ni ofensivo.
4. Podemos cerrar el servicio al terminar el curso.
5. Podemos cambiar estas condiciones. La versión vigente es la publicada aquí.
6. La app no está dirigida a menores de 14 años.

## Cambios en esta política

Si cambiamos esta política, actualizaremos el número de versión y la fecha de la parte superior.

## Contacto

Para cualquier duda sobre tus datos, escribe a: [correo de contacto del equipo]
