import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  MATRIZ,
  aplicarConfig,
  argsCrearAvd,
  argsEmulador,
  argsGps,
  diferenciasConfig,
  herramientas,
  parsearArgs,
  parsearEmuladores,
  parsearInstalados,
  planEscenario,
  rotacionOpuesta,
  rutaSdk,
  validarAvd,
  validarCoordenadas,
  validarNivelBateria,
  validarPausaMs,
} from './lib.mjs';

const adbDe = (plan) => plan.pasos.filter((p) => p.adb).map((p) => p.adb.join(' '));

test('matriz: los 3 AVD con imagen, device y config completos', () => {
  assert.deepEqual(Object.keys(MATRIZ), ['Medium_Phone_API_37.0', 'Tablet_API_34', 'Pixel_4_API_30']);
  for (const m of Object.values(MATRIZ)) {
    assert.match(m.imagen, /^system-images;android-[\w.-]+;google_apis_playstore;x86_64$/);
    assert.equal(m.config['PlayStore.enabled'], 'true');
    assert.equal(m.config['hw.ramSize'], '2048');
  }
});

test('validarAvd acepta los de la matriz y rechaza el resto', () => {
  assert.equal(validarAvd('Tablet_API_34'), 'Tablet_API_34');
  for (const malo of [
    '; rm -rf /',
    'Tablet_API_34 && calc',
    '../x',
    '',
    'Otro_AVD',
    '__proto__',
    'constructor',
    undefined,
    42,
  ]) {
    assert.throws(() => validarAvd(malo), /AVD/, String(malo));
  }
});

test('validarNivelBateria: solo enteros de 0 a 100', () => {
  assert.equal(validarNivelBateria('0'), 0);
  assert.equal(validarNivelBateria('100'), 100);
  for (const malo of ['101', '-1', '5.5', 'abc', '', '5; ls', '1e1', ' 5'])
    assert.throws(() => validarNivelBateria(malo), /batería/, malo);
});

test('validarCoordenadas: formato y rango', () => {
  assert.deepEqual(validarCoordenadas('-33.4378', '-70.6505'), { lat: -33.4378, lon: -70.6505 });
  assert.throws(() => validarCoordenadas('91', '0'), /Latitud/);
  assert.throws(() => validarCoordenadas('0', '-181'), /Longitud/);
  for (const malo of ['abc', '', '1e2', '0x10', '1;ls', 'NaN', 'Infinity'])
    assert.throws(() => validarCoordenadas(malo, '0'), /no válidas/, malo);
});

test('validarPausaMs: entre 100 y 60000', () => {
  assert.equal(validarPausaMs('500'), 500);
  for (const malo of ['99', '60001', 'x', true]) assert.throws(() => validarPausaMs(malo), /Pausa/);
});

test('GPS: el orden es lon, lat', () => {
  assert.deepEqual(argsGps(-33.4378, -70.6505), ['emu', 'geo', 'fix', '-70.6505', '-33.4378']);
  assert.deepEqual(adbDe(planEscenario('gps')), ['emu geo fix -70.6505 -33.4378']);
  assert.deepEqual(adbDe(planEscenario('gps', { posicionales: ['40.4168', '-3.7038'] })), [
    'emu geo fix -3.7038 40.4168',
  ]);
  assert.throws(() => planEscenario('gps', { posicionales: ['1'] }), /Uso/);
  assert.throws(() => planEscenario('gps', { posicionales: ['100', '0'] }), /Latitud/);
});

test('gps-ruta: 5 puntos con pausas entre ellos', () => {
  const plan = planEscenario('gps-ruta', { pausaMs: 300 });
  assert.equal(adbDe(plan).length, 5);
  assert.equal(plan.pasos.filter((p) => p.pausaMs === 300).length, 4);
  assert.ok(adbDe(plan).every((c) => c.startsWith('emu geo fix ')));
  assert.throws(() => planEscenario('gps-ruta', { pausaMs: '5' }), /Pausa/);
});

test('red: sin-red, con-red, red-lenta, red-normal', () => {
  assert.deepEqual(adbDe(planEscenario('sin-red')), ['shell svc wifi disable', 'shell svc data disable']);
  assert.deepEqual(adbDe(planEscenario('con-red')), ['shell svc wifi enable', 'shell svc data enable']);
  assert.deepEqual(adbDe(planEscenario('red-lenta')), ['emu network speed gsm', 'emu network delay gprs']);
  assert.deepEqual(adbDe(planEscenario('red-normal')), ['emu network speed full', 'emu network delay none']);
});

test('rotación: fija user_rotation y desactiva la autorrotación', () => {
  assert.deepEqual(adbDe(planEscenario('horizontal')), [
    'shell settings put system accelerometer_rotation 0',
    'shell settings put system user_rotation 1',
  ]);
  assert.equal(adbDe(planEscenario('vertical'))[1], 'shell settings put system user_rotation 0');
  assert.equal(rotacionOpuesta('0\n'), 1);
  assert.equal(rotacionOpuesta('1\n'), 0);
  assert.equal(rotacionOpuesta('null'), 1);
  assert.equal(adbDe(planEscenario('rotar', { rotacionActual: '0' }))[1], 'shell settings put system user_rotation 1');
  assert.equal(adbDe(planEscenario('rotar', { rotacionActual: '1' }))[1], 'shell settings put system user_rotation 0');
});

test('batería: baja (por defecto 5), cargando y normal', () => {
  assert.deepEqual(adbDe(planEscenario('bateria-baja')), [
    'emu power ac off',
    'emu power status discharging',
    'emu power capacity 5',
  ]);
  assert.ok(adbDe(planEscenario('bateria-baja', { posicionales: ['15'] })).includes('emu power capacity 15'));
  assert.throws(() => planEscenario('bateria-baja', { posicionales: ['150'] }), /batería/);
  assert.throws(() => planEscenario('bateria-baja', { posicionales: ['; rm -rf'] }), /batería/);
  assert.deepEqual(adbDe(planEscenario('bateria-cargando')), ['emu power ac on', 'emu power status charging']);
  assert.deepEqual(adbDe(planEscenario('bateria-normal')), [
    'emu power capacity 100',
    'emu power ac on',
    'emu power status charging',
  ]);
});

test('restaurar: red, velocidad, autorrotación y batería', () => {
  const cmds = adbDe(planEscenario('restaurar'));
  for (const esperado of [
    'shell svc wifi enable',
    'shell svc data enable',
    'emu network speed full',
    'emu network delay none',
    'shell settings put system accelerometer_rotation 1',
    'emu power capacity 100',
    'emu power status charging',
  ])
    assert.ok(cmds.includes(esperado), esperado);
});

test('escenario desconocido y todos traen título y cómo deshacer', () => {
  assert.throws(() => planEscenario('x; ls'), /desconocido/);
  for (const n of [
    'gps',
    'gps-ruta',
    'sin-red',
    'con-red',
    'red-lenta',
    'red-normal',
    'rotar',
    'vertical',
    'horizontal',
    'bateria-baja',
    'bateria-cargando',
    'bateria-normal',
    'restaurar',
  ]) {
    const p = planEscenario(n);
    assert.ok(p.titulo && p.deshacer && p.pasos.length, n);
  }
});

test('argumentos de avdmanager y emulator', () => {
  assert.deepEqual(argsCrearAvd('Pixel_4_API_30'), [
    'create',
    'avd',
    '-n',
    'Pixel_4_API_30',
    '-k',
    'system-images;android-30;google_apis_playstore;x86_64',
    '-d',
    'pixel_4',
  ]);
  assert.equal(argsCrearAvd('Pixel_4_API_30', true).at(-1), '--force');
  assert.throws(() => argsCrearAvd('a; calc'), /AVD/);
  assert.deepEqual(argsEmulador('Tablet_API_34'), ['-avd', 'Tablet_API_34', '-no-boot-anim']);
  assert.ok(argsEmulador('Tablet_API_34', true).includes('-no-window'));
});

test('parsearArgs admite negativos y rechaza opciones desconocidas', () => {
  assert.deepEqual(parsearArgs(['gps', '-33.4', '-70.6', '--pausa=500'], ['pausa']), {
    posicionales: ['gps', '-33.4', '-70.6'],
    opciones: { pausa: '500' },
  });
  assert.throws(() => parsearArgs(['--rm'], ['pausa']), /desconocida/);
});

const EJEMPLO = ['PlayStore.enabled=false', 'hw.ramSize=1536', 'hw.keyboard=no', 'hw.gps=yes', ''].join('\n');
const ESPERADO = { 'PlayStore.enabled': 'true', 'hw.ramSize': '2048', 'hw.gpu.mode': 'auto', 'hw.gps': 'yes' };

test('config.ini: diferencias y aplicación', () => {
  assert.deepEqual(diferenciasConfig(EJEMPLO, ESPERADO), [
    { clave: 'PlayStore.enabled', antes: 'false', despues: 'true' },
    { clave: 'hw.ramSize', antes: '1536', despues: '2048' },
    { clave: 'hw.gpu.mode', antes: null, despues: 'auto' },
  ]);
  const { texto, cambios } = aplicarConfig(EJEMPLO, ESPERADO);
  assert.equal(cambios.length, 3);
  assert.equal(texto, 'PlayStore.enabled=true\nhw.ramSize=2048\nhw.keyboard=no\nhw.gps=yes\nhw.gpu.mode=auto\n');
  assert.deepEqual(diferenciasConfig(texto, ESPERADO), []);
  assert.equal(aplicarConfig(texto, ESPERADO).texto, texto);
});

test('config.ini: conserva CRLF', () => {
  const { texto } = aplicarConfig('hw.ramSize=1\r\nhw.gps=yes\r\n', { 'hw.ramSize': '2048' });
  assert.equal(texto, 'hw.ramSize=2048\r\nhw.gps=yes\r\n');
});

test('parsear salida de sdkmanager y adb', () => {
  const sm = [
    'Installed packages:',
    '  Path                                   | Version | Description | Location',
    '  -------                                | ------- | -------     | -------',
    '  emulator                               | 36.1.9  | Android Emulator | emulator',
    '  system-images;android-30;google_apis_playstore;x86_64 | 14 | Google Play | system-images\\x',
  ].join('\n');
  const set = parsearInstalados(sm);
  assert.ok(set.has('system-images;android-30;google_apis_playstore;x86_64'));
  assert.equal(set.size, 1);
  assert.deepEqual(parsearEmuladores('List of devices attached\nemulator-5554\tdevice\n\nR58M\tdevice\n'), [
    { serie: 'emulator-5554', estado: 'device' },
  ]);
  assert.deepEqual(parsearEmuladores('List of devices attached\n\n'), []);
});

test('rutas del SDK: error claro sin ANDROID_HOME', () => {
  assert.throws(() => rutaSdk({}), /ANDROID_HOME/);
  assert.equal(rutaSdk({ ANDROID_SDK_ROOT: '/sdk' }), '/sdk');
  assert.match(herramientas({ ANDROID_HOME: '/sdk' }, false).adb, /platform-tools[\\/]adb$/);
  assert.match(herramientas({ ANDROID_HOME: '/sdk' }, true).avdmanager, /avdmanager\.bat$/);
});

test('parsearInstalados entiende el formato con "/" y sin barras verticales', () => {
  const texto =
    'Installed packages:\r\n  system-images/android-30/google_apis_playstore/x86_64   10.0.0   Google Play\n  emulator   37.2   Android Emulator\n';
  assert.ok(parsearInstalados(texto).has('system-images;android-30;google_apis_playstore;x86_64'));
});
