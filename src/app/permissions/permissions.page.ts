import { Component, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import {
  AlertController,
  IonButton,
  IonButtons,
  IonContent,
  IonHeader,
  IonIcon,
  IonMenuButton,
  IonTitle,
  IonSpinner,
  IonToolbar,
  NavController,
} from '@ionic/angular';
import { cameraOutline, locationOutline } from 'ionicons/icons';

import { AuthService } from '../services/auth.service';
import { CameraService } from '../services/camera.service';
import { LocationService } from '../services/location.service';
import type { AppPermissionState, PermissionKind } from '../services/permissions';
import { PERMISSION_INFO } from '../services/permissions';
import { SyncService } from '../services/sync.service';
import { TaskService } from '../services/task.service';
import { ChipComponent } from '../ui/atoms';
import { SectionHeadingComponent } from '../ui/molecules';
import { BoardHeaderComponent } from '../ui/organisms';
import { PageTemplateComponent } from '../ui/templates';

/** Texto de cada estado del permiso */
const STATE_LABEL: Record<AppPermissionState, string> = {
  granted: 'Concedido',
  denied: 'Bloqueado',
  prompt: 'Sin decidir',
  unknown: 'Se pregunta al usarlo',
  'not-needed': 'No requerido aquí',
};

/** Prácticas de privacidad y seguridad que aplica la app (se muestran al usuario) */
const PRIVACY_PRACTICES = [
  'Los permisos se piden sólo al usar la función (al crear una tarea o al tocar "Tomar foto"), con una explicación previa.',
  'Si rechazas un permiso, la app sigue funcionando: la tarea se crea sin ubicación o sin foto.',
  'Las tareas se guardan cifradas en este teléfono con AES-GCM de 256 bits; la llave está protegida por el almacén de llaves de Android (Keystore).',
  'La copia de seguridad de Android y la transferencia entre dispositivos están desactivadas para los datos de la app.',
  'Las fotos se guardan sólo en este dispositivo, reducidas, y nunca se envían al servidor.',
  'Al servicio del clima sólo se le envía la zona aproximada (2 decimales ≈ 1 km), no tu ubicación exacta.',
  'Tu contraseña no se guarda en la app: la gestiona Firebase Authentication y viaja cifrada (HTTPS). Al servidor de tareas sólo llega un token de sesión.',
  'Cada cuenta ve sólo sus tareas; al cerrar sesión se quita la lista de la memoria y se cierra la sesión (los datos cifrados quedan en el teléfono).',
];

/**
 * PÁGINA · Privacidad, permisos y condiciones.
 * Muestra el estado de cada permiso, para qué se usa y permite pedirlo.
 * Si está bloqueado, explica cómo activarlo (la app no puede volver a preguntar).
 * También enlaza la política completa y permite eliminar la cuenta (pide la contraseña otra vez).
 */
@Component({
  selector: 'app-permissions',
  templateUrl: 'permissions.page.html',
  styleUrl: 'permissions.page.scss',
  imports: [
    IonHeader,
    IonToolbar,
    IonButtons,
    IonMenuButton,
    IonTitle,
    IonContent,
    IonButton,
    IonIcon,
    IonSpinner,
    RouterLink,
    PageTemplateComponent,
    BoardHeaderComponent,
    SectionHeadingComponent,
    ChipComponent,
  ],
})
export class PermissionsPage {
  private readonly camera = inject(CameraService);
  private readonly location = inject(LocationService);
  private readonly auth = inject(AuthService);
  private readonly taskService = inject(TaskService);
  private readonly sync = inject(SyncService);
  private readonly alerts = inject(AlertController);
  private readonly navCtrl = inject(NavController);

  readonly kinds: readonly PermissionKind[] = ['location', 'camera'];
  readonly info = PERMISSION_INFO;
  readonly practices = PRIVACY_PRACTICES;
  readonly icons: Record<PermissionKind, string> = { location: locationOutline, camera: cameraOutline };
  readonly states = signal<Record<PermissionKind, AppPermissionState>>({ location: 'unknown', camera: 'unknown' });
  readonly requesting = signal<PermissionKind | null>(null);
  readonly deleting = signal(false);
  readonly deleteError = signal('');

  /** Ionic lo llama cada vez que se entra a la página: el usuario pudo cambiar el permiso en Ajustes */
  ionViewWillEnter(): void {
    void this.refresh();
  }

  async refresh(): Promise<void> {
    const [location, camera] = await Promise.all([this.location.checkPermission(), this.camera.checkPermission()]);
    this.states.set({ location, camera });
  }

  async request(kind: PermissionKind): Promise<void> {
    this.requesting.set(kind);
    try {
      const state = kind === 'camera' ? await this.camera.requestPermission() : await this.location.requestPermission();
      this.states.update((states) => ({ ...states, [kind]: state }));
    } finally {
      this.requesting.set(null);
    }
  }

  label(state: AppPermissionState): string {
    return STATE_LABEL[state];
  }

  canRequest(state: AppPermissionState): boolean {
    return state === 'prompt' || state === 'unknown';
  }

  /** Abre el diálogo de confirmación: explica que no se puede deshacer y pide la contraseña */
  async confirmDeleteAccount(): Promise<void> {
    if (this.deleting()) {
      return;
    }
    this.deleteError.set('');
    const alert = await this.alerts.create({
      header: 'Eliminar mi cuenta',
      message:
        'Se borrarán tus tareas del servidor y de este teléfono, la llave de cifrado y tu cuenta. ' +
        'Esta acción no se puede deshacer. Escribe tu contraseña para confirmar.',
      cssClass: 'delete-account-alert',
      inputs: [
        {
          name: 'password',
          type: 'password',
          placeholder: 'Tu contraseña',
          attributes: { autocomplete: 'current-password', 'aria-label': 'Tu contraseña' },
        },
      ],
      buttons: [
        { text: 'Cancelar', role: 'cancel' },
        {
          text: 'Eliminar definitivamente',
          role: 'destructive',
          cssClass: 'alert-button-destructive',
          handler: (data: { password?: string }) => {
            // El diálogo se cierra y el borrado sigue por su cuenta (con "Eliminando…" en el botón)
            void this.deleteAccount(data.password ?? '');
          },
        },
      ],
    });
    await alert.present();
  }

  /** Elimina la cuenta con la contraseña dada. Si sale bien, vacía la sesión y vuelve al login con un aviso. */
  async deleteAccount(password: string): Promise<void> {
    if (this.deleting()) {
      return;
    }
    this.deleting.set(true);
    this.deleteError.set('');
    try {
      const result = await this.auth.deleteAccount(password);
      if (!result.ok) {
        this.deleteError.set(result.error);
        return;
      }
      this.taskService.clear();
      this.sync.reset();
      await this.navCtrl.navigateRoot('/login', { queryParams: { cuenta: 'eliminada' } });
    } finally {
      this.deleting.set(false);
    }
  }
}
