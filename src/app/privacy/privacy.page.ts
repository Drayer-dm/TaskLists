import { ChangeDetectionStrategy, Component } from '@angular/core';
import { IonBackButton, IonButtons, IonContent, IonHeader, IonMenuButton, IonTitle, IonToolbar } from '@ionic/angular';

import { PolicyDocumentComponent } from '../ui/organisms';
import { PageTemplateComponent } from '../ui/templates';

import { PRIVACY_DOCUMENT } from './privacy.content';

/**
 * PÁGINA · Política de privacidad, permisos y condiciones de uso.
 * Es pública (sin guard): se puede leer antes de crear la cuenta. El texto vive en privacy.content.ts
 * (misma fuente que docs/PRIVACIDAD.md); aquí solo se conecta con la vista.
 */
@Component({
  selector: 'app-privacy',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    IonHeader,
    IonToolbar,
    IonButtons,
    IonBackButton,
    IonMenuButton,
    IonTitle,
    IonContent,
    PageTemplateComponent,
    PolicyDocumentComponent,
  ],
  template: `
    <ion-header class="ion-no-border" [translucent]="true">
      <ion-toolbar>
        <ion-buttons slot="start">
          <ion-back-button defaultHref="/login" text="Volver" />
          <ion-menu-button />
        </ion-buttons>
        <ion-title>Privacidad</ion-title>
      </ion-toolbar>
    </ion-header>

    <ion-content [fullscreen]="true">
      <app-page-template>
        <app-policy-document pageMain [document]="document" />
      </app-page-template>
    </ion-content>
  `,
})
export class PrivacyPage {
  protected readonly document = PRIVACY_DOCUMENT;
}
