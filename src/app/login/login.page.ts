import { ChangeDetectorRef, Component, computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute } from '@angular/router';
import {
  IonButton,
  IonButtons,
  IonCheckbox,
  IonContent,
  IonHeader,
  IonInput,
  IonInputPasswordToggle,
  IonItem,
  IonLabel,
  IonModal,
  IonSegment,
  IonSegmentButton,
  IonSpinner,
  IonTitle,
  IonToolbar,
  NavController,
} from '@ionic/angular';

import { PRIVACY_DOCUMENT } from '../privacy/privacy.content';
import { AuthService, PASSWORD_MIN_LENGTH } from '../services/auth.service';
import { PolicyConsentService } from '../services/policy-consent.service';
import { SectionLabelComponent } from '../ui/atoms';
import { BoardHeaderComponent, PolicyDocumentComponent } from '../ui/organisms';
import { PageTemplateComponent } from '../ui/templates';

type Mode = 'login' | 'register';

/**
 * PÁGINA · Inicio de sesión y registro con Firebase Authentication (correo y contraseña).
 * Cada cuenta tiene su propia lista de tareas en el dispositivo.
 */
@Component({
  selector: 'app-login',
  templateUrl: 'login.page.html',
  styleUrl: 'login.page.scss',
  imports: [
    FormsModule,
    IonHeader,
    IonToolbar,
    IonTitle,
    IonContent,
    IonSegment,
    IonSegmentButton,
    IonLabel,
    IonItem,
    IonInput,
    IonInputPasswordToggle,
    IonButton,
    IonSpinner,
    IonCheckbox,
    IonModal,
    IonButtons,
    PolicyDocumentComponent,
    PageTemplateComponent,
    BoardHeaderComponent,
    SectionLabelComponent,
  ],
})
export class LoginPage {
  private readonly auth = inject(AuthService);
  private readonly navCtrl = inject(NavController);
  private readonly cdr = inject(ChangeDetectorRef);
  private readonly consent = inject(PolicyConsentService);
  private readonly queryParams = toSignal(inject(ActivatedRoute).queryParamMap);

  readonly mode = signal<Mode>('login');
  readonly error = signal('');
  readonly busy = signal(false);
  readonly passwordMin = PASSWORD_MIN_LENGTH;
  readonly policy = PRIVACY_DOCUMENT;
  /** La política se lee en una ventana emergente: así no se pierde lo escrito en el formulario */
  readonly policyOpen = signal(false);

  /** Aviso al volver del botón "Eliminar mi cuenta" (/login?cuenta=eliminada) */
  readonly accountDeleted = computed(() => this.queryParams()?.get('cuenta') === 'eliminada');

  /** Aviso cuando otro dispositivo eliminó la cuenta (/login?cuenta=inexistente) */
  readonly accountGone = computed(() => this.queryParams()?.get('cuenta') === 'inexistente');

  // Campos del formulario
  email = '';
  password = '';
  confirm = '';
  /** Casilla "He leído y acepto la política de privacidad y las condiciones de uso" (solo al registrarse) */
  accepted = false;

  setMode(value: unknown): void {
    this.mode.set(value === 'register' ? 'register' : 'login');
    this.error.set('');
  }

  async submit(): Promise<void> {
    if (this.busy()) {
      return;
    }
    if (!this.email.trim() || !this.password) {
      this.error.set('Completa el correo y la contraseña.');
      return;
    }
    if (this.mode() === 'register' && this.password !== this.confirm) {
      this.error.set('Las contraseñas no coinciden.');
      return;
    }
    if (this.mode() === 'register' && !this.accepted) {
      this.error.set('Para crear la cuenta debes aceptar la política de privacidad y las condiciones de uso.');
      return;
    }
    this.busy.set(true);
    this.error.set('');
    try {
      const result =
        this.mode() === 'register'
          ? await this.auth.register(this.email, this.password)
          : await this.auth.login(this.email, this.password);
      if (!result.ok) {
        this.error.set(result.error);
        return;
      }
      if (this.mode() === 'register') {
        await this.recordConsent();
      }
      // La contraseña no se queda en memoria más de lo necesario
      this.password = '';
      this.confirm = '';
      this.cdr.markForCheck();
      await this.navCtrl.navigateRoot('/home');
    } finally {
      this.busy.set(false);
    }
  }

  /** Guarda en el dispositivo qué versión de la política aceptó (si falla, el registro ya está hecho: no se bloquea) */
  private async recordConsent(): Promise<void> {
    const uid = this.auth.user()?.uid;
    if (!uid) {
      return;
    }
    try {
      await this.consent.record(uid);
    } catch {
      // Sin almacenamiento no se puede guardar; la cuenta ya existe
    }
  }
}
