import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { NavController } from '@ionic/angular';
import { of } from 'rxjs';

import type { AuthResult } from '../services/auth.service';
import { AuthService } from '../services/auth.service';
import { PolicyConsentService } from '../services/policy-consent.service';

import { LoginPage } from './login.page';

// El servicio de autenticación se prueba aparte (con Firebase simulado): aquí es un doble.
describe('LoginPage', () => {
  let navigateRoot: ReturnType<typeof vi.fn>;
  let register: ReturnType<typeof vi.fn<(email: string, password: string) => Promise<AuthResult>>>;
  let login: ReturnType<typeof vi.fn<(email: string, password: string) => Promise<AuthResult>>>;
  let recordConsent: ReturnType<typeof vi.fn<(uid: string) => Promise<unknown>>>;
  let queryParams: Record<string, string>;

  function create() {
    const fixture = TestBed.createComponent(LoginPage);
    fixture.detectChanges();
    return { fixture, page: fixture.componentInstance };
  }

  beforeEach(() => {
    navigateRoot = vi.fn(async () => true);
    register = vi.fn(async () => ({ ok: true }));
    login = vi.fn(async () => ({ ok: true }));
    recordConsent = vi.fn(async () => ({}));
    queryParams = {};
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: AuthService, useValue: { register, login, user: () => ({ uid: 'uid-nuevo', email: null }) } },
        { provide: PolicyConsentService, useValue: { record: recordConsent } },
        { provide: ActivatedRoute, useFactory: () => ({ queryParamMap: of(convertToParamMap(queryParams)) }) },
        { provide: NavController, useValue: { navigateRoot } },
      ],
    });
  });

  it('usa un campo de correo con teclado y autocompletado de correo', () => {
    const { fixture, page } = create();
    const input = () => fixture.nativeElement.querySelector('ion-input[name="email"]') as HTMLIonInputElement;
    expect(input().getAttribute('type')).toBe('email');
    expect(input().getAttribute('inputmode')).toBe('email');
    expect(input().autocomplete).toBe('username');

    page.setMode('register');
    fixture.detectChanges();
    expect(input().autocomplete).toBe('email');
  });

  it('crea la cuenta y va a la lista de tareas', async () => {
    const { page } = create();
    page.setMode('register');
    page.email = 'drayer@example.com';
    page.password = 'clave-segura';
    page.confirm = 'clave-segura';
    page.accepted = true;

    await page.submit();

    expect(register).toHaveBeenCalledWith('drayer@example.com', 'clave-segura');
    expect(login).not.toHaveBeenCalled();
    expect(navigateRoot).toHaveBeenCalledWith('/home');
    // La contraseña no queda en memoria
    expect(page.password).toBe('');
    expect(page.confirm).toBe('');
  });

  it('inicia sesión y va a la lista de tareas', async () => {
    const { page } = create();
    page.email = 'drayer@example.com';
    page.password = 'clave-segura';

    await page.submit();

    expect(login).toHaveBeenCalledWith('drayer@example.com', 'clave-segura');
    expect(navigateRoot).toHaveBeenCalledWith('/home');
  });

  it('avisa si las contraseñas no coinciden', async () => {
    const { page, fixture } = create();
    page.setMode('register');
    page.email = 'drayer@example.com';
    page.password = 'clave-segura';
    page.confirm = 'otra-clave';
    page.accepted = true;

    await page.submit();
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('[role="alert"]').textContent).toContain('no coinciden');
    expect(register).not.toHaveBeenCalled();
    expect(navigateRoot).not.toHaveBeenCalled();
  });

  it('muestra el error que devuelve el servicio y no navega', async () => {
    login.mockResolvedValue({ ok: false, error: 'Correo o contraseña incorrectos.' });
    const { page } = create();
    page.email = 'drayer@example.com';
    page.password = 'incorrecta';

    await page.submit();

    expect(page.error()).toBe('Correo o contraseña incorrectos.');
    expect(navigateRoot).not.toHaveBeenCalled();
    expect(page.busy()).toBe(false);
  });

  it('pide completar los campos vacíos', async () => {
    const { page } = create();
    await page.submit();
    expect(page.error()).toBe('Completa el correo y la contraseña.');
    expect(login).not.toHaveBeenCalled();
  });

  describe('consentimiento al crear la cuenta', () => {
    function fillRegistration(page: LoginPage) {
      page.setMode('register');
      page.email = 'drayer@example.com';
      page.password = 'clave-segura';
      page.confirm = 'clave-segura';
    }

    it('muestra la casilla solo en "Crear cuenta", con etiqueta y enlace a la política', () => {
      const { fixture, page } = create();
      const element: HTMLElement = fixture.nativeElement;
      expect(element.querySelector('ion-checkbox')).toBeNull();

      page.setMode('register');
      fixture.detectChanges();
      const checkbox = element.querySelector('ion-checkbox')!;
      expect(checkbox.textContent).toContain('He leído y acepto la política de privacidad y las condiciones de uso');
      expect(element.querySelector('button.link')?.textContent).toContain('Leer la política');

      page.setMode('login');
      fixture.detectChanges();
      expect(element.querySelector('ion-checkbox')).toBeNull();
    });

    it('sin marcar la casilla no se registra y se explica por qué', async () => {
      const { fixture, page } = create();
      fillRegistration(page);

      await page.submit();
      fixture.detectChanges();

      expect(register).not.toHaveBeenCalled();
      expect(recordConsent).not.toHaveBeenCalled();
      expect(navigateRoot).not.toHaveBeenCalled();
      expect(fixture.nativeElement.querySelector('[role="alert"]').textContent).toContain(
        'debes aceptar la política de privacidad',
      );
      // Lo escrito se conserva
      expect(page.email).toBe('drayer@example.com');
    });

    it('con la casilla marcada se registra y se guarda la aceptación de ese usuario', async () => {
      const { page } = create();
      fillRegistration(page);
      page.accepted = true;

      await page.submit();

      expect(register).toHaveBeenCalledWith('drayer@example.com', 'clave-segura');
      expect(recordConsent).toHaveBeenCalledWith('uid-nuevo');
      expect(navigateRoot).toHaveBeenCalledWith('/home');
    });

    it('si el registro falla no se guarda ninguna aceptación', async () => {
      register.mockResolvedValue({ ok: false, error: 'No se pudo crear la cuenta con esos datos.' });
      const { page } = create();
      fillRegistration(page);
      page.accepted = true;

      await page.submit();

      expect(recordConsent).not.toHaveBeenCalled();
      expect(navigateRoot).not.toHaveBeenCalled();
    });

    it('si no se puede guardar la aceptación, la cuenta ya creada igual entra', async () => {
      recordConsent.mockRejectedValue(new Error('sin almacenamiento'));
      const { page } = create();
      fillRegistration(page);
      page.accepted = true;

      await page.submit();

      expect(navigateRoot).toHaveBeenCalledWith('/home');
    });

    it('iniciar sesión NO pide la casilla ni guarda aceptación', async () => {
      const { page } = create();
      page.email = 'drayer@example.com';
      page.password = 'clave-segura';

      await page.submit();

      expect(login).toHaveBeenCalled();
      expect(recordConsent).not.toHaveBeenCalled();
    });

    it('la política se abre en una ventana emergente (el formulario no se pierde)', () => {
      const { fixture, page } = create();
      fillRegistration(page);
      expect(page.policyOpen()).toBe(false);

      page.policyOpen.set(true);
      fixture.detectChanges();

      expect(fixture.nativeElement.querySelector('ion-modal')).not.toBeNull();
      expect(page.email).toBe('drayer@example.com');
      expect(page.password).toBe('clave-segura');
    });
  });

  describe('aviso al eliminar la cuenta', () => {
    it('muestra "Tu cuenta se eliminó" con /login?cuenta=eliminada', () => {
      queryParams = { cuenta: 'eliminada' };
      const { fixture } = create();
      expect(fixture.nativeElement.querySelector('[role="status"]').textContent).toContain('Tu cuenta se eliminó');
    });

    it('avisa con /login?cuenta=inexistente que otro dispositivo eliminó la cuenta', () => {
      queryParams = { cuenta: 'inexistente' };
      const { fixture } = create();
      expect(fixture.nativeElement.querySelector('[role="status"]').textContent).toContain('otro dispositivo');
    });

    it('sin el parámetro (o con otro valor) no muestra nada', () => {
      queryParams = { cuenta: '<b>x</b>' };
      const { fixture } = create();
      expect(fixture.nativeElement.querySelector('[role="status"]')).toBeNull();
    });
  });
});
