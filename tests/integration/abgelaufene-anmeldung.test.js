// Weg der App im Store mit abgelaufenem Token im Speicher: das SDK 0.22.1 schickt es bei jedem Aufruf mit.

import { describe, it, expect, beforeAll } from 'vitest';
import { call, client, registerAndLogin, uniqueEmail } from './helpers.mjs';

const PASSWORT = 'ein-langes-passwort-1';
let anna;
let email;
let abgelaufen;

function mitAltemToken() {
  const pb = client();
  pb.authStore.save(abgelaufen, anna);
  return pb;
}

beforeAll(async () => {
  email = uniqueEmail('abgelaufen');
  const pb = client();
  await pb.collection('users').create({ email, password: PASSWORT, passwordConfirm: PASSWORT, name: 'Anna' });
  await pb.collection('users').authWithPassword(email, PASSWORT);
  anna = pb.authStore.model;
  const [kopf, inhalt, siegel] = pb.authStore.token.split('.');
  const daten = JSON.parse(Buffer.from(inhalt, 'base64url').toString());
  abgelaufen = [kopf, Buffer.from(JSON.stringify({ ...daten, exp: 1 })).toString('base64url'), siegel].join('.');
});

describe('abgelaufene Anmeldung im Speicher der App', () => {
  it('lässt sich neu anmelden', async () => {
    const pb = mitAltemToken();
    await pb.collection('users').authWithPassword(email, PASSWORT);
    expect(pb.authStore.isValid).toBe(true);
    expect(pb.authStore.model.id).toBe(anna.id);
  });

  it('lässt ein neues Konto anlegen', async () => {
    const neu = uniqueEmail('neu');
    const konto = await mitAltemToken().collection('users').create({
      email: neu, password: PASSWORT, passwordConfirm: PASSWORT, name: 'Neu',
    });
    expect(konto.role).toBe('visitor');
  });

  it('lässt das Passwort zurücksetzen', async () => {
    expect(await mitAltemToken().collection('users').requestPasswordReset(email)).toBe(true);
  });

  it('öffnet weder das eigene Konto noch eigene Routen', async () => {
    const konto = await call('GET', `/api/collections/users/records/${anna.id}`, { token: abgelaufen });
    expect(konto.status).toBe(404);
    const push = await call('POST', '/api/pp/push/register', {
      token: abgelaufen, body: { expo_token: 'ExponentPushToken[abgelaufen-1]', platform: 'ios' },
    });
    expect(push.status).toBe(401);
  });

  it('lässt eine gültige Anmeldung unberührt', async () => {
    const { pb, id } = await registerAndLogin('gueltig');
    const konto = await call('GET', `/api/collections/users/records/${id}`, { token: pb.authStore.token });
    expect(konto.status).toBe(200);
    expect(konto.body.id).toBe(id);
  });
});
