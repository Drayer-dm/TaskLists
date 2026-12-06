import { TestBed } from '@angular/core/testing';
import { Preferences } from '@capacitor/preferences';

import { PRIVACY_VERSION } from '../privacy/privacy.content';

import { PolicyConsentService } from './policy-consent.service';

describe('PolicyConsentService', () => {
  beforeEach(() => localStorage.clear());

  function service(): PolicyConsentService {
    return TestBed.inject(PolicyConsentService);
  }

  it('guarda la versión de la política y la fecha en "politica-aceptada:<uid>"', async () => {
    await service().record('uid-ana', new Date('2026-12-05T15:30:00.000Z'));

    const { value } = await Preferences.get({ key: 'politica-aceptada:uid-ana' });
    expect(JSON.parse(value as string)).toEqual({ version: PRIVACY_VERSION, acceptedAt: '2026-12-05T15:30:00.000Z' });
  });

  it('lee lo aceptado por ese usuario y no el de otro', async () => {
    await service().record('uid-ana', new Date('2026-12-05T15:30:00.000Z'));

    expect((await service().read('uid-ana'))?.version).toBe(PRIVACY_VERSION);
    expect(await service().read('uid-luis')).toBeNull();
    expect(await service().hasAcceptedCurrent('uid-ana')).toBe(true);
    expect(await service().hasAcceptedCurrent('uid-luis')).toBe(false);
  });

  it('una versión vieja o un valor dañado cuentan como "no aceptó la vigente"', async () => {
    await Preferences.set({
      key: 'politica-aceptada:uid-ana',
      value: JSON.stringify({ version: '0.9', acceptedAt: '2026-01-01T00:00:00.000Z' }),
    });
    expect(await service().hasAcceptedCurrent('uid-ana')).toBe(false);

    for (const bad of ['{no es json', 'null', '{"version":1}']) {
      await Preferences.set({ key: 'politica-aceptada:uid-ana', value: bad });
      expect(await service().read('uid-ana')).toBeNull();
    }
  });
});
