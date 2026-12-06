/// <reference types="node" />
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import type { PolicyBlock } from '../ui/organisms';

import { PRIVACY_DOCUMENT, PRIVACY_VERSION } from './privacy.content';

// Las pruebas se ejecutan desde la raíz del proyecto. docs/PRIVACIDAD.md es la fuente del texto (URL pública).
const markdown = readFileSync(resolve(process.cwd(), 'docs/PRIVACIDAD.md'), 'utf8').replace(/\r\n/g, '\n');

/** Texto del Markdown sin la sintaxis de énfasis (**negrita**, *cursiva*), para buscar frases dentro */
const plain = markdown.replace(/\*\*/g, '').replace(/^\*(.*)\*$/gm, '$1');

function blockTexts(block: PolicyBlock): string[] {
  switch (block.type) {
    case 'paragraph':
      return [[block.term, block.text].filter(Boolean).join(' ')];
    case 'list':
      return block.items.map((item) => [item.term, item.text].filter(Boolean).join(' '));
    case 'table':
      return [...block.columns, ...block.rows.flat()];
  }
}

describe('Contenido de la política (src/app/privacy/privacy.content.ts) frente a docs/PRIVACIDAD.md', () => {
  it('el título coincide con el encabezado principal', () => {
    expect(/^# (.+)$/m.exec(markdown)?.[1]).toBe(PRIVACY_DOCUMENT.title);
  });

  it('la versión y la fecha coinciden con la línea de versión', () => {
    const line = /^Versión (\S+) · Última actualización: (.+)$/m.exec(markdown);
    expect(line).not.toBeNull();
    expect(PRIVACY_DOCUMENT.version).toBe(line?.[1]);
    expect(PRIVACY_DOCUMENT.date).toBe(line?.[2]);
    expect(PRIVACY_VERSION).toBe(PRIVACY_DOCUMENT.version);
  });

  it('el aviso (no es asesoría legal) coincide', () => {
    expect(/^\*(Este texto.+)\*$/m.exec(markdown)?.[1]).toBe(PRIVACY_DOCUMENT.notice);
  });

  it('los títulos de las secciones coinciden, en el mismo orden', () => {
    const titles = [...markdown.matchAll(/^## (.+)$/gm)].map((match) => match[1]);
    expect(titles.length).toBeGreaterThan(5);
    expect(PRIVACY_DOCUMENT.sections.map((section) => section.title)).toEqual(titles);
  });

  it('cada fila de tabla, punto de lista y párrafo del contenido está en el Markdown', () => {
    const missing: string[] = [];
    for (const section of PRIVACY_DOCUMENT.sections) {
      for (const text of section.blocks.flatMap(blockTexts)) {
        if (!plain.includes(text)) {
          missing.push(`${section.title}: ${text}`);
        }
      }
    }
    expect(missing).toEqual([]);
  });

  it('el contenido tiene tantas filas de tabla y puntos de lista como el Markdown', () => {
    const tableRows = markdown.split('\n').filter((line) => line.startsWith('|') && !/^\|[-| ]+\|$/.test(line));
    const listItems = markdown.split('\n').filter((line) => /^(- |\d+\. )/.test(line));
    const blocks = PRIVACY_DOCUMENT.sections.flatMap((section) => section.blocks);
    const rows = blocks.flatMap((block) => (block.type === 'table' ? [block.columns, ...block.rows] : []));
    const items = blocks.flatMap((block) => (block.type === 'list' ? block.items : []));
    expect(rows.length).toBe(tableRows.length);
    expect(items.length).toBe(listItems.length);
  });
});
