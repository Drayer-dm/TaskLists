import { $, expect } from '@wdio/globals';

import { registerAndLogin } from '../helpers/auth';
import { switchToWebview } from '../helpers/context';

describe('Autenticación', () => {
  it('crea una cuenta con un usuario único y llega a la lista de tareas', async () => {
    await switchToWebview();
    await registerAndLogin();
    await expect($('app-home')).toBeExisting();
    await expect($('app-home ion-button.add-button')).toBeDisplayed();
  });
});
