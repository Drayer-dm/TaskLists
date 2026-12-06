// Lighthouse (móvil) sobre el build de la app (www/), servido por un servidor estático propio en 127.0.0.1.
//   node scripts/auditoria/lighthouse.mjs
// Deja: auditoria-salida/lighthouse/{lighthouse.html,lighthouse.json} y docs/u3/auditoria/lighthouse.md.
import { spawn } from 'node:child_process';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, join, normalize, resolve, sep } from 'node:path';
import { gzipSync } from 'node:zlib';

import { DOCS, RAIZ, SALIDA, WIN, celda, crearCarpeta, escribir, fechaHoy, puertoLibre } from './lib.mjs';

const WWW = join(RAIZ, 'www');
if (!existsSync(join(WWW, 'index.html'))) {
  console.error('No existe www/index.html: ejecuta antes npm run build.');
  process.exit(1);
}

const TIPOS = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.txt': 'text/plain; charset=utf-8',
  '.woff2': 'font/woff2',
  '.webmanifest': 'application/manifest+json',
};
const COMPRIMIBLES = new Set(['.html', '.js', '.css', '.json', '.svg', '.txt', '.webmanifest']);

function buscarChromium() {
  if (process.env.CHROME_PATH && existsSync(process.env.CHROME_PATH)) return process.env.CHROME_PATH;
  const base = WIN
    ? join(process.env.LOCALAPPDATA ?? '', 'ms-playwright')
    : join(process.env.HOME ?? '', '.cache', 'ms-playwright');
  if (!existsSync(base)) return null;
  for (const carpeta of readdirSync(base).filter((c) => /^chromium-\d+$/.test(c)).sort().reverse()) {
    for (const rel of ['chrome-win64/chrome.exe', 'chrome-win/chrome.exe', 'chrome-linux64/chrome', 'chrome-linux/chrome']) {
      const ruta = join(base, carpeta, ...rel.split('/'));
      if (existsSync(ruta)) return ruta;
    }
  }
  return null;
}

/** Servidor estático: solo sirve archivos dentro de www/, con gzip y fallback a index.html (SPA) */
function servir(puerto) {
  const servidor = createServer((req, res) => {
    let ruta;
    try {
      ruta = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
    } catch {
      res.writeHead(400).end();
      return;
    }
    let archivo = resolve(WWW, normalize(`.${ruta}`));
    if (archivo !== WWW && !archivo.startsWith(WWW + sep)) {
      res.writeHead(403).end();
      return;
    }
    if (!existsSync(archivo) || statSync(archivo).isDirectory()) archivo = join(WWW, 'index.html');
    const ext = extname(archivo);
    let cuerpo = readFileSync(archivo);
    const cabeceras = {
      'Content-Type': TIPOS[ext] ?? 'application/octet-stream',
      'X-Content-Type-Options': 'nosniff',
      // Los archivos con hash en el nombre no cambian: caché larga. index.html siempre se revalida.
      'Cache-Control': /chunk-|main-|polyfills-|styles-/.test(archivo) ? 'public, max-age=31536000, immutable' : 'no-cache',
    };
    if (COMPRIMIBLES.has(ext) && /\bgzip\b/.test(req.headers['accept-encoding'] ?? '')) {
      cuerpo = gzipSync(cuerpo);
      cabeceras['Content-Encoding'] = 'gzip';
      cabeceras.Vary = 'Accept-Encoding';
    }
    res.writeHead(200, cabeceras).end(cuerpo);
  });
  return new Promise((ok) => servidor.listen(puerto, '127.0.0.1', () => ok(servidor)));
}

const chrome = buscarChromium();
if (!chrome) {
  console.error('No encuentro el Chromium de Playwright. Ejecuta: npx playwright install chromium (o define CHROME_PATH).');
  process.exit(1);
}

const puerto = await puertoLibre();
const servidor = await servir(puerto);
const url = `http://127.0.0.1:${puerto}/`;
const salida = crearCarpeta(join(SALIDA, 'lighthouse'));
const base = join(salida, 'lighthouse');
console.log(`Sirviendo www/ en ${url}; Chromium: ${chrome}`);

const args = [
  '--yes',
  'lighthouse@latest',
  url,
  '--output=html',
  '--output=json',
  `--output-path=${base}`,
  '--only-categories=performance,accessibility,best-practices,seo',
  '--form-factor=mobile',
  '--locale=es',
  '--chrome-flags=--headless=new',
  '--quiet',
];
const codigo = await new Promise((ok) => {
  const q = (t) => (/[\s"]/.test(t) ? `"${t}"` : t);
  const hijo = WIN
    ? spawn(['npx.cmd', ...args.map(q)].join(' '), { shell: true, stdio: 'inherit', env: { ...process.env, CHROME_PATH: chrome } })
    : spawn('npx', args, { stdio: 'inherit', env: { ...process.env, CHROME_PATH: chrome } });
  hijo.on('exit', (c) => ok(c ?? -1));
  hijo.on('error', () => ok(-1));
});
servidor.close();
const jsonRuta = `${base}.report.json`;
if (codigo !== 0 || !existsSync(jsonRuta)) {
  console.error(`Lighthouse terminó con código ${codigo} y sin informe JSON.`);
  process.exit(1);
}

const r = JSON.parse(readFileSync(jsonRuta, 'utf8'));
const cat = (id) => Math.round((r.categories[id]?.score ?? 0) * 100);
const m = (id) => r.audits[id]?.displayValue ?? 'n/d';
const aprobadas = (id) => {
  const a = r.categories[id].auditRefs.map((x) => r.audits[x.id]).filter((x) => x && x.score !== null && x.scoreDisplayMode !== 'informative' && x.scoreDisplayMode !== 'notApplicable');
  return { fallan: a.filter((x) => x.score < 0.9), total: a.length };
};
const oportunidades = Object.values(r.audits)
  .filter((a) => a.details?.type === 'opportunity' && (a.details.overallSavingsMs ?? 0) > 0 && a.score !== null && a.score < 0.9)
  .sort((a, b) => b.details.overallSavingsMs - a.details.overallSavingsMs)
  .slice(0, 5);
// Si hay menos de 5 oportunidades con ahorro en ms, se completa con diagnósticos de rendimiento que no pasan
const diagnosticos = r.categories.performance.auditRefs
  .map((x) => r.audits[x.id])
  .filter((a) => a && a.score !== null && a.score < 0.9 && a.scoreDisplayMode !== 'informative' && !oportunidades.includes(a) && !['first-contentful-paint', 'largest-contentful-paint', 'total-blocking-time', 'cumulative-layout-shift', 'speed-index', 'interactive'].includes(a.id));
const mejoras = [...oportunidades, ...diagnosticos].slice(0, 5);

const fallosOtras = ['accessibility', 'best-practices', 'seo'].map((id) => [id, aprobadas(id)]);
const md = `# Lighthouse (móvil)

Generado por \`npm run audit:lighthouse\` (\`scripts/auditoria/lighthouse.mjs\`) el ${fechaHoy()}. Lighthouse ${r.lighthouseVersion} sobre el build de \`www/\` servido con un servidor estático local (con gzip y caché larga para los archivos con hash, como haría un alojamiento normal) y el Chromium de Playwright (${celda(r.environment?.hostUserAgent ?? '')}). Perfil móvil por defecto de Lighthouse (pantalla de 412x823, CPU x4 más lenta y red 4G simulada). La app sin sesión muestra la pantalla de login: es lo que se mide. **La puntuación varía entre ejecuciones**: en este PC, la primera ejecución en frío dio 64 de rendimiento y la siguiente 91; conviene repetir y quedarse con la mediana.

Informe completo (HTML y JSON) en \`auditoria-salida/lighthouse/\` (fuera de git).

## Puntuaciones

| Categoría | Puntuación |
|---|---|
| Rendimiento | ${cat('performance')} |
| Accesibilidad | ${cat('accessibility')} |
| Buenas prácticas | ${cat('best-practices')} |
| SEO | ${cat('seo')} |

## Métricas

| Métrica | Valor |
|---|---|
| First Contentful Paint (FCP) | ${m('first-contentful-paint')} |
| Largest Contentful Paint (LCP) | ${m('largest-contentful-paint')} |
| Total Blocking Time (TBT) | ${m('total-blocking-time')} |
| Cumulative Layout Shift (CLS) | ${m('cumulative-layout-shift')} |
| Speed Index | ${m('speed-index')} |

## Cinco mejoras principales

${mejoras.length ? '| Mejora | Detalle | Ahorro estimado |\n|---|---|---|\n' + mejoras.map((a) => `| ${celda(a.title)} | ${celda((a.description ?? '').replace(/\[([^\]]+)\]\([^)]*\)/g, '$1').slice(0, 160))} | ${celda(a.displayValue ?? (a.details?.overallSavingsMs ? `${Math.round(a.details.overallSavingsMs)} ms` : ''))} |`).join('\n') : 'Lighthouse no encontró oportunidades con ahorro medible.'}

## Auditorías que no pasan en las otras categorías

${fallosOtras.map(([id, { fallan, total }]) => `**${id}** (${total - fallan.length} de ${total} pasan)\n\n${fallan.length ? fallan.map((a) => `- ${celda(a.title)}`).join('\n') : '- Todas pasan.'}`).join('\n\n')}
`;
escribir(join(DOCS, 'lighthouse.md'), md);
console.log(`Rendimiento ${cat('performance')}, accesibilidad ${cat('accessibility')}, buenas prácticas ${cat('best-practices')}, SEO ${cat('seo')}. Informe en docs/u3/auditoria/lighthouse.md`);
