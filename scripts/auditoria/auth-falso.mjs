// Sustituto MÍNIMO del emulador de Firebase Auth, solo para el contenedor temporal del escaneo de ZAP.
// firebase-admin, en modo emulador, consulta accounts:lookup para comprobar que el usuario del token existe;
// aquí se responde que existe cualquier localId. NO es seguro y NO debe usarse fuera de ese contenedor aislado
// (escucha en 127.0.0.1 del propio contenedor, sin puertos publicados).
import { createServer } from 'node:http';

createServer((req, res) => {
  const trozos = [];
  req.on('data', (c) => trozos.push(c));
  req.on('end', () => {
    let ids = [];
    try {
      const cuerpo = JSON.parse(Buffer.concat(trozos).toString('utf8'));
      ids = Array.isArray(cuerpo.localId) ? cuerpo.localId.filter((x) => typeof x === 'string') : [];
    } catch {
      // cuerpo no válido: se responde sin usuarios
    }
    res.setHeader('Content-Type', 'application/json');
    res.end(JSON.stringify({ users: ids.map((localId) => ({ localId, validSince: '0' })) }));
  });
}).listen(9099, '127.0.0.1');
