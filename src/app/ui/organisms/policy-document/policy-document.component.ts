import { ChangeDetectionStrategy, Component, input } from '@angular/core';

import { SectionHeadingComponent } from '../../molecules';

/** Un párrafo; `term` es el comienzo en negrita ("Atención:") */
export interface PolicyParagraph {
  type: 'paragraph';
  text: string;
  term?: string;
}

/** Una lista con viñetas (o numerada); `term` es el comienzo en negrita de cada punto */
export interface PolicyList {
  type: 'list';
  ordered?: boolean;
  items: readonly { term?: string; text: string }[];
}

/** Una tabla. En pantallas angostas se muestra como tarjetas: la primera columna es el título de cada una. */
export interface PolicyTable {
  type: 'table';
  columns: readonly string[];
  rows: readonly (readonly string[])[];
}

export type PolicyBlock = PolicyParagraph | PolicyList | PolicyTable;

export interface PolicySection {
  title: string;
  blocks: readonly PolicyBlock[];
}

/** Un documento legal: título, versión, fecha, aviso y secciones (ver src/app/privacy/privacy.content.ts) */
export interface PolicyDocument {
  title: string;
  version: string;
  /** Fecha como se muestra al usuario ("5 de diciembre de 2026") */
  date: string;
  notice: string;
  sections: readonly PolicySection[];
}

/**
 * ORGANISMO · Documento legal completo (política de privacidad, permisos y condiciones).
 * Lo usan la página pública /privacidad y la ventana emergente del registro: el mismo texto en los dos sitios.
 * Todo el texto se muestra con {{ }} (nunca como HTML). Las tablas se dibujan como tarjetas legibles en el móvil.
 */
@Component({
  selector: 'app-policy-document',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [SectionHeadingComponent],
  template: `
    <article>
      <header>
        <h1>{{ document().title }}</h1>
        <p class="meta">Versión {{ document().version }} · Última actualización: {{ document().date }}</p>
        <p class="notice">{{ document().notice }}</p>
      </header>

      @for (section of document().sections; track section.title) {
        <section>
          <app-section-heading [label]="section.title" />
          @for (block of section.blocks; track $index) {
            @switch (block.type) {
              @case ('paragraph') {
                <p>
                  @if (block.term) {
                    <strong>{{ block.term }}</strong>
                  }
                  {{ block.text }}
                </p>
              }
              @case ('list') {
                @if (block.ordered) {
                  <ol>
                    @for (item of block.items; track $index) {
                      <li>
                        @if (item.term) {
                          <strong>{{ item.term }}</strong>
                        }
                        {{ item.text }}
                      </li>
                    }
                  </ol>
                } @else {
                  <ul>
                    @for (item of block.items; track $index) {
                      <li>
                        @if (item.term) {
                          <strong>{{ item.term }}</strong>
                        }
                        {{ item.text }}
                      </li>
                    }
                  </ul>
                }
              }
              @case ('table') {
                <ul class="cards">
                  @for (row of block.rows; track $index) {
                    <li class="card">
                      <h3>{{ row[0] }}</h3>
                      <dl>
                        @for (column of block.columns.slice(1); track $index) {
                          <div>
                            <dt>{{ column }}</dt>
                            <dd>{{ row[$index + 1] }}</dd>
                          </div>
                        }
                      </dl>
                    </li>
                  }
                </ul>
              }
            }
          }
        </section>
      }
    </article>
  `,
  styles: `
    :host {
      display: block;
    }
    article {
      display: grid;
      gap: var(--space-6);
    }
    header {
      display: grid;
      gap: var(--space-2);
    }
    h1 {
      margin: 0;
      font-size: 1.4rem;
      font-weight: 500;
      line-height: 1.3;
    }
    p {
      margin: 0 0 var(--space-3);
      font-size: 0.95rem;
      line-height: 1.6;
      color: var(--color-ink-soft);
    }
    header p {
      margin: 0;
    }
    .meta {
      font-size: 0.85rem;
      color: var(--color-muted);
    }
    .notice {
      font-style: italic;
      font-size: 0.85rem;
      color: var(--color-muted);
    }
    ul,
    ol {
      margin: 0 0 var(--space-3);
      padding-left: var(--space-5);
      font-size: 0.95rem;
      line-height: 1.6;
      color: var(--color-ink-soft);
    }
    li {
      padding-bottom: var(--space-2);
    }
    strong {
      font-weight: 600;
      color: var(--color-ink);
    }
    ul.cards {
      display: grid;
      gap: var(--space-3);
      padding: 0;
      list-style: none;
    }
    .card {
      padding: var(--space-4);
      border: var(--border-thin);
      border-radius: var(--radius-card);
    }
    .card h3 {
      margin: 0 0 var(--space-2);
      font-size: 1rem;
      font-weight: 500;
      color: var(--color-ink);
    }
    dl {
      display: grid;
      gap: var(--space-2);
      margin: 0;
    }
    dt {
      font-size: 0.7rem;
      letter-spacing: 0.08em;
      text-transform: uppercase;
      color: var(--color-muted);
    }
    dd {
      margin: 0;
      font-size: 0.9rem;
      line-height: 1.5;
      color: var(--color-ink-soft);
      overflow-wrap: anywhere;
    }
  `,
})
export class PolicyDocumentComponent {
  readonly document = input.required<PolicyDocument>();
}
