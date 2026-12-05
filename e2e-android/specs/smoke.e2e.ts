import { $, driver, expect } from '@wdio/globals';

import { currentContexts, switchToWebview, WEBVIEW_CONTEXT } from '../helpers/context';

describe('Humo: la app arranca', () => {
  it('aparece el contexto WEBVIEW de la app', async () => {
    await switchToWebview();
    expect(await currentContexts()).toContain(WEBVIEW_CONTEXT);
  });

  it('se ve la pantalla de login', async () => {
    await switchToWebview();
    await expect($('ion-segment-button[value="register"]')).toBeDisplayed();
    await expect($('ion-input[name="username"]')).toBeDisplayed();
    await expect($('ion-input[name="password"]')).toBeDisplayed();
    await expect($('ion-button.submit')).toBeDisplayed();
  });

  it('el paquete activo es la app', async () => {
    expect(await driver.getCurrentPackage()).toBe('io.ionic.starter');
  });
});
