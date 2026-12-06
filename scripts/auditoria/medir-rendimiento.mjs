// Mide el rendimiento de la app en un emulador YA ENCENDIDO con la app instalada (io.ionic.starter).
//   node scripts/auditoria/medir-rendimiento.mjs [--etiqueta antes|despues] [--serie emulator-5554] [--repeticiones 5]
//
// Mide:
//   1. Arranque en frío (am force-stop + am start -W): TotalTime y WaitTime (media, mínimo y máximo).
//   2. Memoria: dumpsys meminfo (PSS total, Java heap, Native heap y Graphics).
//   3. Fluidez: dumpsys gfxinfo tras un "reset" y varios desplazamientos con input swipe (fotogramas, janky, percentiles).
//   4. WebView por CDP (adb forward al socket webview_devtools_remote_<pid>): Performance.getMetrics
//      (JSHeapUsedSize, Nodes, LayoutCount, ScriptDuration, TaskDuration).
// Deja: auditoria-salida/rendimiento/<etiqueta>.json y docs/u3/auditoria/rendimiento-<etiqueta>.md.
// Con --etiqueta despues, si existe la medición "antes", escribe además docs/u3/auditoria/rendimiento-comparacion.md.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { DOCS, SALIDA, argumentos, crearCarpeta, ejecutar, escribir, fechaHoy, herramientaSdk, pausa, puertoLibre } from './lib.mjs';

const PAQUETE = 'io.ionic.starter';
const ACTIVIDAD = `${PAQUETE}/.MainActivity`;
const args = argumentos();
const etiqueta = String(args.etiqueta ?? 'medicion');
if (!/^[a-z0-9_-]{1,30}$/i.test(etiqueta)) throw new Error('--etiqueta solo admite letras, números, guion y guion bajo.');
const repeticiones = Math.min(20, Math.max(1, Number(args.repeticiones ?? 5) || 5));
const adbBin = herramientaSdk('adb');
let serie = typeof args.serie === 'string' ? args.serie : null;

function adb(...parametros) {
  const prefijo = serie ? ['-s', serie] : [];
  const r = ejecutar(adbBin, [...prefijo, ...parametros], { timeout: 120_000 });
  if (r.codigo !== 0) {
    throw new Error(`adb ${parametros.join(' ')} falló: ${(r.error || r.salida).slice(0, 300)}`);
  }
  return r.salida;
}
const shell = (...c) => adb('shell', ...c);

// --------------------------------------------------------------------------- Dispositivo
function elegirDispositivo() {
  const lista = ejecutar(adbBin, ['devices']).salida
    .split(/\r?\n/)
    .slice(1)
    .map((l) => l.trim().split(/\s+/))
    .filter(([, estado]) => estado === 'device')
    .map(([s]) => s);
  if (!serie) {
    if (lista.length === 0) throw new Error('No hay ningún dispositivo/emulador encendido (adb devices).');
    if (lista.length > 1) throw new Error(`Hay varios dispositivos (${lista.join(', ')}): indica uno con --serie.`);
    serie = lista[0];
  } else if (!lista.includes(serie)) {
    throw new Error(`El dispositivo ${serie} no está disponible.`);
  }
}

const numero = (texto, re) => {
  const m = re.exec(texto);
  return m ? Number(m[1]) : null;
};
const media = (v) => (v.length ? v.reduce((a, b) => a + b, 0) / v.length : null);
const resumen = (v) => ({ media: media(v) === null ? null : Math.round(media(v)), minimo: v.length ? Math.min(...v) : null, maximo: v.length ? Math.max(...v) : null, muestras: v });

// --------------------------------------------------------------------------- 1. Arranque en frío
/**
 * Calentamiento: el primer WebView tras encender el emulador puede tardar más de un minuto (bitácora P3) y
 * `am start -W` corta a los 10 s. Se abre la app una vez y se espera a que su WebView exponga el socket de
 * depuración: así los arranques medidos son arranques en frío del PROCESO, comparables entre emuladores.
 */
function calentar() {
  shell('am', 'force-stop', PAQUETE);
  shell('am', 'start', '-n', ACTIVIDAD);
  const inicio = Date.now();
  while (Date.now() - inicio < 240_000) {
    let pid = '';
    try {
      pid = shell('pidof', PAQUETE).trim().split(/\s+/)[0];
    } catch {
      // pidof sale con código 1 mientras el proceso aún no existe
    }
    if (/^\d+$/.test(pid) && shell('cat', '/proc/net/unix').includes(`webview_devtools_remote_${pid}`)) {
      console.log(`  calentamiento: WebView listo en ${Math.round((Date.now() - inicio) / 1000)} s`);
      adb('shell', 'sleep', '5');
      return;
    }
    adb('shell', 'sleep', '2');
  }
  console.log('  calentamiento: el WebView no respondió en 240 s; se mide igualmente');
}

function arranqueEnFrio() {
  calentar();
  const total = [];
  const espera = [];
  for (let i = 0; i < repeticiones; i++) {
    shell('am', 'force-stop', PAQUETE);
    shell('input', 'keyevent', 'KEYCODE_HOME');
    adb('shell', 'sleep', '2');
    const salida = shell('am', 'start', '-W', '-n', ACTIVIDAD);
    const t = numero(salida, /TotalTime:\s*(\d+)/);
    const w = numero(salida, /WaitTime:\s*(\d+)/);
    if (t === null) {
      // "Status: timeout": el arranque superó el límite de am start -W (~10 s). Se anota con su WaitTime.
      if (w === null) throw new Error(`am start -W no devolvió tiempos:\n${salida.slice(0, 300)}`);
      espera.push(w);
      console.log(`  arranque ${i + 1}/${repeticiones}: tiempo agotado (WaitTime ${w} ms, sin TotalTime)`);
      adb('shell', 'sleep', '3');
      continue;
    }
    total.push(t);
    espera.push(w ?? t);
    console.log(`  arranque ${i + 1}/${repeticiones}: TotalTime ${t} ms, WaitTime ${w} ms`);
    adb('shell', 'sleep', '3');
  }
  return { totalTimeMs: resumen(total), waitTimeMs: resumen(espera) };
}

// --------------------------------------------------------------------------- 2. Memoria
function memoria() {
  const t = shell('dumpsys', 'meminfo', PAQUETE);
  const fila = (nombre) => numero(t, new RegExp(`^\\s*${nombre}:\\s+(\\d+)`, 'm'));
  return {
    pssTotalKb: numero(t, /TOTAL PSS:\s*(\d+)/) ?? numero(t, /^\s*TOTAL\s+(\d+)/m),
    javaHeapKb: fila('Java Heap'),
    nativeHeapKb: fila('Native Heap'),
    graphicsKb: fila('Graphics'),
  };
}

// --------------------------------------------------------------------------- 3. Fluidez
function fluidez() {
  const tam = /(\d+)x(\d+)/.exec(shell('wm', 'size'));
  const ancho = tam ? Number(tam[1]) : 1080;
  const alto = tam ? Number(tam[2]) : 2400;
  shell('dumpsys', 'gfxinfo', PAQUETE, 'reset');
  for (let i = 0; i < 6; i++) {
    const x = Math.round(ancho / 2);
    const [desde, hasta] = i % 2 === 0 ? [0.75, 0.25] : [0.25, 0.75];
    shell('input', 'swipe', String(x), String(Math.round(alto * desde)), String(x), String(Math.round(alto * hasta)), '300');
    adb('shell', 'sleep', '1');
  }
  const t = shell('dumpsys', 'gfxinfo', PAQUETE);
  return {
    fotogramasTotales: numero(t, /Total frames rendered:\s*(\d+)/),
    fotogramasJanky: numero(t, /Janky frames:\s*(\d+)/),
    porcentajeJanky: numero(t, /Janky frames:\s*\d+\s*\(([\d.]+)%\)/),
    p50Ms: numero(t, /50th percentile:\s*(\d+)ms/),
    p90Ms: numero(t, /90th percentile:\s*(\d+)ms/),
    p95Ms: numero(t, /95th percentile:\s*(\d+)ms/),
    p99Ms: numero(t, /99th percentile:\s*(\d+)ms/),
  };
}

// --------------------------------------------------------------------------- 4. CDP
async function cdp() {
  const pid = shell('pidof', PAQUETE).trim().split(/\s+/)[0];
  if (!/^\d+$/.test(pid)) throw new Error('La app no está en marcha (pidof vacío).');
  const socket = `webview_devtools_remote_${pid}`;
  if (!shell('cat', '/proc/net/unix').includes(socket)) throw new Error(`No existe el socket ${socket}: ¿WebView depurable?`);
  const puerto = await puertoLibre();
  adb('forward', `tcp:${puerto}`, `localabstract:${socket}`);
  try {
    const paginas = await (await fetch(`http://127.0.0.1:${puerto}/json`, { signal: AbortSignal.timeout(10_000) })).json();
    const pagina = paginas.find((p) => p.type === 'page');
    if (!pagina?.webSocketDebuggerUrl) throw new Error('El WebView no ofrece ninguna página por CDP.');
    // La URL del WebSocket que anuncia el WebView usa localhost:<puerto interno>; se reconstruye con el puerto reenviado
    const url = new URL(pagina.webSocketDebuggerUrl);
    const ws = new WebSocket(`ws://127.0.0.1:${puerto}${url.pathname}`);
    await new Promise((ok, mal) => {
      ws.onopen = ok;
      ws.onerror = () => mal(new Error('No se pudo abrir el WebSocket de CDP.'));
    });
    let n = 0;
    const pendientes = new Map();
    ws.onmessage = (e) => {
      const m = JSON.parse(e.data);
      if (m.id && pendientes.has(m.id)) pendientes.get(m.id)(m);
    };
    const llamar = (metodo, params = {}) =>
      new Promise((ok, mal) => {
        const id = ++n;
        const timer = setTimeout(() => mal(new Error(`CDP ${metodo}: tiempo agotado`)), 15_000);
        pendientes.set(id, (m) => {
          clearTimeout(timer);
          ok(m);
        });
        ws.send(JSON.stringify({ id, method: metodo, params }));
      });
    await llamar('Performance.enable');
    const r = await llamar('Performance.getMetrics');
    ws.close();
    const por = Object.fromEntries((r.result?.metrics ?? []).map((m) => [m.name, m.value]));
    return {
      pagina: new URL(pagina.url).origin,
      JSHeapUsedSize: por.JSHeapUsedSize ?? null,
      Nodes: por.Nodes ?? null,
      LayoutCount: por.LayoutCount ?? null,
      ScriptDuration: por.ScriptDuration ?? null,
      TaskDuration: por.TaskDuration ?? null,
    };
  } finally {
    ejecutar(adbBin, [...(serie ? ['-s', serie] : []), 'forward', '--remove', `tcp:${puerto}`]);
  }
}

// --------------------------------------------------------------------------- Informe
const f = (v, d = 0) => (v === null || v === undefined ? 'n/d' : Number(v).toFixed(d));
const mb = (kb) => (kb === null || kb === undefined ? 'n/d' : (kb / 1024).toFixed(1));

function tablaMarkdown(r) {
  return `# Rendimiento en el emulador (${r.etiqueta})

Generado por \`npm run perf:medir -- --etiqueta ${r.etiqueta}\` (\`scripts/auditoria/medir-rendimiento.mjs\`) el ${fechaHoy()}. Dispositivo: ${r.dispositivo.modelo} (Android ${r.dispositivo.android}, API ${r.dispositivo.api}${r.dispositivo.avd ? `, AVD ${r.dispositivo.avd}` : ''}). Paquete \`${PAQUETE}\`. Las cifras de un emulador sirven para **comparar antes y después** en el mismo emulador, no como valores absolutos de un teléfono real.

## Arranque en frío (${r.repeticiones} repeticiones)

| Métrica | Media | Mínimo | Máximo |
|---|---|---|---|
| TotalTime (ms) | ${f(r.arranque.totalTimeMs.media)} | ${f(r.arranque.totalTimeMs.minimo)} | ${f(r.arranque.totalTimeMs.maximo)} |
| WaitTime (ms) | ${f(r.arranque.waitTimeMs.media)} | ${f(r.arranque.waitTimeMs.minimo)} | ${f(r.arranque.waitTimeMs.maximo)} |

Muestras de TotalTime: ${r.arranque.totalTimeMs.muestras.join(', ')} ms.

## Memoria (dumpsys meminfo)

| Concepto | MB |
|---|---|
| PSS total | ${mb(r.memoria.pssTotalKb)} |
| Java heap | ${mb(r.memoria.javaHeapKb)} |
| Native heap | ${mb(r.memoria.nativeHeapKb)} |
| Graphics | ${mb(r.memoria.graphicsKb)} |

## Fluidez (dumpsys gfxinfo tras desplazarse)

| Métrica | Valor |
|---|---|
| Fotogramas renderizados | ${f(r.fluidez.fotogramasTotales)} |
| Fotogramas janky | ${f(r.fluidez.fotogramasJanky)} (${f(r.fluidez.porcentajeJanky, 2)} %) |
| Percentil 50 / 90 / 95 / 99 (ms) | ${f(r.fluidez.p50Ms)} / ${f(r.fluidez.p90Ms)} / ${f(r.fluidez.p95Ms)} / ${f(r.fluidez.p99Ms)} |

## WebView (CDP, Performance.getMetrics)

| Métrica | Valor |
|---|---|
| JSHeapUsedSize | ${r.cdp.JSHeapUsedSize === null ? 'n/d' : `${mb(r.cdp.JSHeapUsedSize / 1024)} MB`} |
| Nodes (DOM) | ${f(r.cdp.Nodes)} |
| LayoutCount | ${f(r.cdp.LayoutCount)} |
| ScriptDuration | ${f(r.cdp.ScriptDuration, 3)} s |
| TaskDuration | ${f(r.cdp.TaskDuration, 3)} s |
${r.cdp.error ? `\nAviso: CDP no disponible (${r.cdp.error}).\n` : ''}`;
}

function comparar(antes, despues) {
  const fila = (nombre, a, d, dec = 0, menorEsMejor = true) => {
    if (a === null || d === null || a === undefined || d === undefined) return `| ${nombre} | ${f(a, dec)} | ${f(d, dec)} | n/d |`;
    const dif = d - a;
    const pct = a === 0 ? 'n/d' : `${dif > 0 ? '+' : ''}${((dif / a) * 100).toFixed(1)} %`;
    const mejora = dif === 0 ? '=' : (dif < 0) === menorEsMejor ? 'mejora' : 'empeora';
    return `| ${nombre} | ${f(a, dec)} | ${f(d, dec)} | ${pct} (${mejora}) |`;
  };
  return `# Comparación de rendimiento: antes y después

Generado por \`npm run perf:medir\` el ${fechaHoy()}. Menos es mejor en todas las filas. Mismo emulador: antes en ${antes.dispositivo.avd ?? antes.dispositivo.modelo}, después en ${despues.dispositivo.avd ?? despues.dispositivo.modelo}.

| Métrica | Antes | Después | Cambio |
|---|---|---|---|
${[
    fila('Arranque en frío, TotalTime medio (ms)', antes.arranque.totalTimeMs.media, despues.arranque.totalTimeMs.media),
    fila('Arranque en frío, WaitTime medio (ms)', antes.arranque.waitTimeMs.media, despues.arranque.waitTimeMs.media),
    fila('PSS total (KB)', antes.memoria.pssTotalKb, despues.memoria.pssTotalKb),
    fila('Java heap (KB)', antes.memoria.javaHeapKb, despues.memoria.javaHeapKb),
    fila('Native heap (KB)', antes.memoria.nativeHeapKb, despues.memoria.nativeHeapKb),
    fila('Graphics (KB)', antes.memoria.graphicsKb, despues.memoria.graphicsKb),
    fila('Fotogramas janky (%)', antes.fluidez.porcentajeJanky, despues.fluidez.porcentajeJanky, 2),
    fila('Percentil 95 de fotograma (ms)', antes.fluidez.p95Ms, despues.fluidez.p95Ms),
    fila('JSHeapUsedSize (bytes)', antes.cdp.JSHeapUsedSize, despues.cdp.JSHeapUsedSize),
    fila('Nodos DOM', antes.cdp.Nodes, despues.cdp.Nodes),
    fila('ScriptDuration (s)', antes.cdp.ScriptDuration, despues.cdp.ScriptDuration, 3),
    fila('TaskDuration (s)', antes.cdp.TaskDuration, despues.cdp.TaskDuration, 3),
  ].join('\n')}
`;
}

// --------------------------------------------------------------------------- Principal
elegirDispositivo();
console.log(`Dispositivo: ${serie}`);
if (!shell('pm', 'list', 'packages', PAQUETE).includes(`package:${PAQUETE}`)) throw new Error(`La app ${PAQUETE} no está instalada en ${serie}.`);

const dispositivo = {
  serie,
  modelo: shell('getprop', 'ro.product.model').trim(),
  android: shell('getprop', 'ro.build.version.release').trim(),
  api: shell('getprop', 'ro.build.version.sdk').trim(),
  avd: shell('getprop', 'ro.boot.qemu.avd_name').trim() || null,
};
console.log('Arranque en frío:');
const arranque = arranqueEnFrio();
await pausa(4000);
console.log('Memoria...');
const mem = memoria();
console.log('Fluidez (desplazamientos)...');
const flu = fluidez();
console.log('Métricas del WebView por CDP...');
let cdpDatos;
try {
  cdpDatos = await cdp();
} catch (error) {
  console.warn(`AVISO: CDP no disponible: ${error.message}`);
  cdpDatos = { error: error.message, JSHeapUsedSize: null, Nodes: null, LayoutCount: null, ScriptDuration: null, TaskDuration: null };
}

const resultado = { etiqueta, fecha: new Date().toISOString(), repeticiones, dispositivo, arranque, memoria: mem, fluidez: flu, cdp: cdpDatos };
const carpeta = crearCarpeta(join(SALIDA, 'rendimiento'));
writeFileSync(join(carpeta, `${etiqueta}.json`), JSON.stringify(resultado, null, 2));
escribir(join(DOCS, `rendimiento-${etiqueta}.md`), tablaMarkdown(resultado));
console.log(`Resultados en auditoria-salida/rendimiento/${etiqueta}.json y docs/u3/auditoria/rendimiento-${etiqueta}.md`);

const rutaAntes = join(carpeta, 'antes.json');
if (etiqueta === 'despues' && existsSync(rutaAntes)) {
  escribir(join(DOCS, 'rendimiento-comparacion.md'), comparar(JSON.parse(readFileSync(rutaAntes, 'utf8')), resultado));
  console.log('Comparación en docs/u3/auditoria/rendimiento-comparacion.md');
}
