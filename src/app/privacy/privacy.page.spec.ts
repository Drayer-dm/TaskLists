import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';

import { PRIVACY_DOCUMENT } from './privacy.content';
import { PrivacyPage } from './privacy.page';

describe('PrivacyPage', () => {
  function render(): HTMLElement {
    TestBed.configureTestingModule({ providers: [provideRouter([])] });
    const fixture = TestBed.createComponent(PrivacyPage);
    fixture.detectChanges();
    return fixture.nativeElement;
  }

  it('muestra el título, la versión, la fecha y el aviso', () => {
    const element = render();
    expect(element.querySelector('h1')?.textContent).toContain(PRIVACY_DOCUMENT.title);
    expect(element.querySelector('.meta')?.textContent).toContain(`Versión ${PRIVACY_DOCUMENT.version}`);
    expect(element.querySelector('.meta')?.textContent).toContain(PRIVACY_DOCUMENT.date);
    expect(element.querySelector('.notice')?.textContent).toContain('No constituye asesoría legal');
  });

  it('muestra todas las secciones del documento, cada una con su título (h2)', () => {
    const element = render();
    const headings = Array.from(element.querySelectorAll('section h2')).map((h) => h.textContent?.trim());
    expect(headings).toEqual(PRIVACY_DOCUMENT.sections.map((section) => section.title));
  });

  it('las tablas se muestran como tarjetas con cada dato rotulado', () => {
    const element = render();
    const cards = element.querySelectorAll('.card');
    // 5 datos + 3 permisos
    expect(cards.length).toBe(8);
    const camera = Array.from(cards).find((card) => card.querySelector('h3')?.textContent === 'Cámara');
    expect(camera?.textContent).toContain('Cuándo se pide');
    expect(camera?.textContent).toContain('La tarea se crea sin foto');
  });

  it('explica el cifrado AES-GCM y cómo eliminar la cuenta', () => {
    const text = render().textContent ?? '';
    expect(text).toContain('AES-GCM de 256 bits');
    expect(text).toContain('Eliminar mi cuenta');
    expect(text).toContain('esta acción no se puede deshacer');
  });

  it('muestra el texto como texto (no interpreta HTML)', () => {
    const element = render();
    expect(element.querySelector('script')).toBeNull();
    expect(element.querySelectorAll('a').length).toBe(0);
  });
});
