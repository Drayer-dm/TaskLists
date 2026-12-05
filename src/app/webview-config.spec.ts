/// <reference types="node" />
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import config from '../../capacitor.config';

// Las pruebas se ejecutan desde la raíz del proyecto.
const raiz = process.cwd();

describe('Aviso de WebView desactualizado', () => {
  it('minWebViewVersion coincide con el mínimo de Chrome de .browserslistrc', () => {
    const lista = readFileSync(resolve(raiz, '.browserslistrc'), 'utf8');
    const linea = lista.split(/\r?\n/).find((l) => /^\s*Chrome\s*>=\s*\d+/.test(l));
    const minimoChrome = Number(/(\d+)/.exec(linea ?? '')?.[1]);

    expect(minimoChrome).toBeGreaterThan(0);
    expect(config.android?.minWebViewVersion).toBe(minimoChrome);
  });

  it('el archivo de errorPath existe en src/ y su CSP permite el script solo por hash', () => {
    const errorPath = config.server?.errorPath;
    expect(errorPath).toBeTruthy();

    const ruta = resolve(raiz, 'src', errorPath as string);
    expect(existsSync(ruta)).toBe(true);

    const html = readFileSync(ruta, 'utf8');
    const script = /<script>([\s\S]*?)<\/script>/.exec(html)?.[1] ?? '';
    const hash = `'sha256-${createHash('sha256').update(script, 'utf8').digest('base64')}'`;
    const csp = /http-equiv="Content-Security-Policy"\s+content="([^"]*)"/.exec(html)?.[1] ?? '';

    expect(csp).toContain(`script-src ${hash}`);
    expect(csp).not.toContain('*');
  });
});

describe('Configuración de seguridad de red de Android', () => {
  const leer = (ruta: string) => readFileSync(resolve(raiz, ruta), 'utf8');
  const quitarComentarios = (xml: string) => xml.replace(/<!--[\s\S]*?-->/g, '');

  it('main (release) no referencia @raw ni permite HTTP en claro', () => {
    const xml = quitarComentarios(leer('android/app/src/main/res/xml/network_security_config.xml'));
    expect(xml).not.toContain('@raw');
    expect(xml).not.toContain('cleartextTrafficPermitted="true"');
  });

  it('debug limita el certificado local a localhost (domain-config, sin debug-overrides)', () => {
    const xml = quitarComentarios(leer('android/app/src/debug/res/xml/network_security_config.xml'));
    expect(xml).not.toContain('debug-overrides');
    expect(xml).not.toContain('cleartextTrafficPermitted="true"');

    const dominio = /<domain-config[^>]*>([\s\S]*?)<\/domain-config>/.exec(xml)?.[1] ?? '';
    expect(dominio).toContain('<domain includeSubdomains="false">localhost</domain>');
    expect(dominio).toContain('@raw/api_local_cert');
    // El certificado local solo aparece dentro del domain-config, nunca en el base-config
    const base = /<base-config[\s\S]*?<\/base-config>/.exec(xml)?.[0] ?? '';
    expect(base).not.toContain('@raw');
  });
});
