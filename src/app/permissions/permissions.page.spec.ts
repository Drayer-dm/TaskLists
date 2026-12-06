import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { AlertController, NavController } from '@ionic/angular';

import { AuthService } from '../services/auth.service';
import { CameraService } from '../services/camera.service';
import { LocationService } from '../services/location.service';
import type { AppPermissionState } from '../services/permissions';
import { SyncService } from '../services/sync.service';
import { TaskService } from '../services/task.service';

import { PermissionsPage } from './permissions.page';

describe('PermissionsPage', () => {
  function setup(location: AppPermissionState, camera: AppPermissionState) {
    const locationService = {
      checkPermission: vi.fn(async () => location),
      requestPermission: vi.fn(async (): Promise<AppPermissionState> => 'granted'),
    };
    const cameraService = {
      checkPermission: vi.fn(async () => camera),
      requestPermission: vi.fn(async (): Promise<AppPermissionState> => 'granted'),
    };
    const deleteAccount = vi.fn(async (_password: string): Promise<{ ok: true } | { ok: false; error: string }> => ({
      ok: true,
    }));
    const clear = vi.fn();
    const reset = vi.fn();
    const navigateRoot = vi.fn(async () => true);
    const alert = { present: vi.fn(async () => undefined) };
    const create = vi.fn(async (_options: unknown) => alert);
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: LocationService, useValue: locationService },
        { provide: CameraService, useValue: cameraService },
        { provide: AuthService, useValue: { deleteAccount } },
        { provide: TaskService, useValue: { clear } },
        { provide: SyncService, useValue: { reset } },
        { provide: NavController, useValue: { navigateRoot } },
        { provide: AlertController, useValue: { create } },
      ],
    });
    const fixture = TestBed.createComponent(PermissionsPage);
    return {
      fixture,
      page: fixture.componentInstance,
      locationService,
      cameraService,
      deleteAccount,
      clear,
      reset,
      navigateRoot,
      create,
      alert,
    };
  }

  function row(element: HTMLElement, kind: string): HTMLElement {
    return element.querySelector(`[data-kind="${kind}"]`)!;
  }

  it('muestra el estado de cada permiso y para qué se usa', async () => {
    const { fixture, page } = setup('granted', 'prompt');
    await page.refresh();
    fixture.detectChanges();
    const element: HTMLElement = fixture.nativeElement;
    expect(row(element, 'location').textContent).toContain('Concedido');
    expect(row(element, 'location').textContent).toContain('Guardar dónde se creó cada tarea');
    expect(row(element, 'camera').textContent).toContain('Sin decidir');
  });

  it('permite pedir un permiso que aún no se decide', async () => {
    const { fixture, page, cameraService } = setup('granted', 'prompt');
    await page.refresh();
    fixture.detectChanges();
    const button: HTMLElement = row(fixture.nativeElement, 'camera').querySelector('ion-button')!;
    expect(button.getAttribute('aria-label')).toBe('Permitir Cámara');

    await page.request('camera');
    fixture.detectChanges();
    expect(cameraService.requestPermission).toHaveBeenCalled();
    expect(row(fixture.nativeElement, 'camera').textContent).toContain('Concedido');
  });

  it('si está bloqueado, explica cómo activarlo en Ajustes (no muestra "Permitir")', async () => {
    const { fixture, page } = setup('denied', 'granted');
    await page.refresh();
    fixture.detectChanges();
    const location = row(fixture.nativeElement, 'location');
    expect(location.textContent).toContain('Ajustes › Apps › TaskList › Permisos');
    expect(location.querySelector('ion-button')).toBeNull();
  });

  it('lista las prácticas de privacidad de la app', () => {
    const { fixture } = setup('granted', 'granted');
    fixture.detectChanges();
    const text = (fixture.nativeElement as HTMLElement).querySelector('.practices')!.textContent;
    expect(text).toContain('nunca se envían al servidor');
  });

  it('las prácticas mencionan el cifrado AES-GCM y la copia de seguridad desactivada', () => {
    const { fixture } = setup('granted', 'granted');
    fixture.detectChanges();
    const text = (fixture.nativeElement as HTMLElement).querySelector('.practices')!.textContent;
    expect(text).toContain('AES-GCM');
    expect(text).toContain('copia de seguridad de Android');
  });

  it('se llama "Privacidad, permisos y condiciones" y enlaza la política completa', () => {
    const { fixture } = setup('granted', 'granted');
    fixture.detectChanges();
    const element: HTMLElement = fixture.nativeElement;
    expect(element.querySelector('app-board-header')?.textContent).toContain('Privacidad, permisos y condiciones');
    const link = element.querySelector('a[href="/privacidad"]');
    expect(link?.textContent).toContain('Leer la política completa');
  });

  describe('Tu cuenta · Eliminar mi cuenta', () => {
    it('tiene la sección y el botón', () => {
      const { fixture } = setup('granted', 'granted');
      fixture.detectChanges();
      const section = (fixture.nativeElement as HTMLElement).querySelector('.account')!;
      expect(section.textContent).toContain('Tu cuenta');
      expect(section.querySelector('ion-button')?.textContent).toContain('Eliminar mi cuenta');
    });

    it('el diálogo avisa que no se puede deshacer, pide la contraseña y tiene un botón destructivo', async () => {
      const { page, create, alert } = setup('granted', 'granted');
      await page.confirmDeleteAccount();

      expect(alert.present).toHaveBeenCalled();
      const options = create.mock.calls[0][0] as {
        message: string;
        inputs: { type: string }[];
        buttons: { text: string; role?: string }[];
      };
      expect(options.message).toContain('no se puede deshacer');
      expect(options.inputs[0].type).toBe('password');
      expect(options.buttons.map((b) => [b.text, b.role])).toEqual([
        ['Cancelar', 'cancel'],
        ['Eliminar definitivamente', 'destructive'],
      ]);
    });

    it('al confirmar elimina la cuenta, vacía la sesión y va al login con el aviso', async () => {
      const { page, deleteAccount, clear, reset, navigateRoot } = setup('granted', 'granted');

      await page.deleteAccount('clave-segura');

      expect(deleteAccount).toHaveBeenCalledWith('clave-segura');
      expect(clear).toHaveBeenCalled();
      expect(reset).toHaveBeenCalled();
      expect(navigateRoot).toHaveBeenCalledWith('/login', { queryParams: { cuenta: 'eliminada' } });
      expect(page.deleting()).toBe(false);
    });

    it('con la contraseña incorrecta muestra el error y no cierra la sesión ni vacía nada', async () => {
      const { fixture, page, deleteAccount, clear, navigateRoot } = setup('granted', 'granted');
      deleteAccount.mockResolvedValue({ ok: false, error: 'La contraseña no es correcta.' });

      await page.deleteAccount('mala');
      fixture.detectChanges();

      expect((fixture.nativeElement as HTMLElement).querySelector('.account [role="alert"]')?.textContent).toContain(
        'La contraseña no es correcta.',
      );
      expect(clear).not.toHaveBeenCalled();
      expect(navigateRoot).not.toHaveBeenCalled();
      expect(page.deleting()).toBe(false);
    });

    it('no lanza dos eliminaciones a la vez', async () => {
      const { page, deleteAccount } = setup('granted', 'granted');
      let release: () => void = () => undefined;
      deleteAccount.mockReturnValue(new Promise((resolve) => (release = () => resolve({ ok: true }))));

      const first = page.deleteAccount('clave-segura');
      await page.deleteAccount('clave-segura');
      release();
      await first;

      expect(deleteAccount).toHaveBeenCalledTimes(1);
    });
  });
});
