// Zugriffsregeln gegen PocketBase 0.40, je Zusage verboten und erlaubt; null gibt 403, nicht greifend 200 leer beim Listen und 404 beim Einzelabruf.

import { describe, it, expect, beforeAll } from 'vitest';
import { call, superuserToken, adminList, registerAndLogin } from './helpers.mjs';

const NUR_SUPERUSER = { status: 403, message: 'Only superusers can perform this action.' };

const tokenVon = (konto) => konto.pb.authStore.token;
const kurz = (res) => ({ status: res.status, message: res.body && res.body.message });

async function alsSuperuserAnlegen(sammlung, body) {
  const res = await call('POST', `/api/collections/${sammlung}/records`, { token: await superuserToken(), body });
  if (res.status !== 200) throw new Error(`${sammlung} anlegen: HTTP ${res.status} ${JSON.stringify(res.body)}`);
  return res.body;
}

let anna; // Besucherin, schaut
let ben; // Besucher, dessen Daten sie nicht sehen darf
let secretRow;
let storeRow;

beforeAll(async () => {
  anna = await registerAndLogin('anna-regeln');
  ben = await registerAndLogin('ben-regeln');
  [secretRow] = await adminList('store_secrets');
  [storeRow] = await adminList('store');
});

describe('store_secrets: Türgeheimnis nur für Superuser', () => {
  it('Liste ohne Anmeldung: 403', async () => {
    const res = await call('GET', '/api/collections/store_secrets/records');
    expect(kurz(res)).toEqual(NUR_SUPERUSER);
  });

  it('Liste als Besucherin: 403', async () => {
    const res = await call('GET', '/api/collections/store_secrets/records', { token: tokenVon(anna) });
    expect(kurz(res)).toEqual(NUR_SUPERUSER);
  });

  it('Einzelabruf ohne Anmeldung und als Besucherin: 403', async () => {
    const pfad = `/api/collections/store_secrets/records/${secretRow.id}`;
    expect(kurz(await call('GET', pfad))).toEqual(NUR_SUPERUSER);
    expect(kurz(await call('GET', pfad, { token: tokenVon(anna) }))).toEqual(NUR_SUPERUSER);
  });

  it('Anlegen und Überschreiben als Besucherin: 403', async () => {
    const token = tokenVon(anna);
    const body = { checkin_qr_secret: 'selbst-gesetzt' };
    expect(kurz(await call('POST', '/api/collections/store_secrets/records', { token, body }))).toEqual(NUR_SUPERUSER);
    expect(
      kurz(await call('PATCH', `/api/collections/store_secrets/records/${secretRow.id}`, { token, body }))
    ).toEqual(NUR_SUPERUSER);
    // Und das Geheimnis ist unverändert.
    const [nachher] = await adminList('store_secrets');
    expect(nachher.checkin_qr_secret).toBe(secretRow.checkin_qr_secret);
  });

  it('der Superuser sieht es', async () => {
    const res = await call('GET', '/api/collections/store_secrets/records', { token: await superuserToken() });
    expect(res.status).toBe(200);
    expect(res.body.totalItems).toBe(1);
    expect(res.body.items[0].checkin_qr_secret).toMatch(/^[A-Za-z0-9]{32}$/);
  });
});

describe('store: lesbar für Angemeldete, ohne Türgeheimnis', () => {
  it('ohne Anmeldung: leere Liste und 404 beim Einzelabruf', async () => {
    const liste = await call('GET', '/api/collections/store/records');
    expect(liste.status).toBe(200);
    expect(liste.body.totalItems).toBe(0);
    expect(liste.body.items).toEqual([]);
    const einzeln = await call('GET', `/api/collections/store/records/${storeRow.id}`);
    expect(einzeln.status).toBe(404);
  });

  it('als Besucherin: der Laden, das Altfeld leer, das Geheimnis nirgends in der Antwort', async () => {
    const res = await call('GET', '/api/collections/store/records', { token: tokenVon(anna) });
    expect(res.status).toBe(200);
    expect(res.body.totalItems).toBe(1);
    const s = res.body.items[0];
    expect(s.id).toBe(storeRow.id);
    expect(s.name).toBe('Plietsche Plünn');
    expect(s.checkin_qr_secret).toBe('');
    // Nicht nur im Altfeld: Der Wert steht an keiner Stelle der Antwort.
    expect(JSON.stringify(res.body).includes(secretRow.checkin_qr_secret)).toBe(false);
  });

  it('als Besucherin: der Einzelabruf enthält das Geheimnis ebenso wenig', async () => {
    const res = await call('GET', `/api/collections/store/records/${storeRow.id}`, { token: tokenVon(anna) });
    expect(res.status).toBe(200);
    expect(res.body.checkin_qr_secret).toBe('');
    expect(JSON.stringify(res.body).includes(secretRow.checkin_qr_secret)).toBe(false);
  });

  it('als Besucherin: nicht änderbar (404)', async () => {
    // Auch eine nicht erfüllte Schreibregel gibt 404.
    const res = await call('PATCH', `/api/collections/store/records/${storeRow.id}`, {
      token: tokenVon(anna),
      body: { checkin_qr_secret: 'selbst-gesetzt' },
    });
    expect(res.status).toBe(404);
    const [nachher] = await adminList('store');
    expect(nachher.checkin_qr_secret).toBe('');
  });
});

describe('visits: nur die eigenen', () => {
  let bensBesuch;
  let annasBesuch;

  beforeAll(async () => {
    const besuch = (user) => ({ user, checkin_at: '2026-09-26 10:00:00.000Z', items_count: 0 });
    bensBesuch = await alsSuperuserAnlegen('visits', besuch(ben.id));
    annasBesuch = await alsSuperuserAnlegen('visits', besuch(anna.id));
  });

  it('fremder Besuch: nicht in der Liste, 404 beim Einzelabruf', async () => {
    const liste = await call('GET', '/api/collections/visits/records?perPage=200', { token: tokenVon(anna) });
    expect(liste.status).toBe(200);
    expect(liste.body.items.map((v) => v.id)).toEqual([annasBesuch.id]);
    const einzeln = await call('GET', `/api/collections/visits/records/${bensBesuch.id}`, { token: tokenVon(anna) });
    expect(einzeln.status).toBe(404);
  });

  it('fremder Besuch auch nicht über einen Filter auf dessen Nutzer-ID', async () => {
    const q = new URLSearchParams({ filter: `user = "${ben.id}"` });
    const res = await call('GET', `/api/collections/visits/records?${q}`, { token: tokenVon(anna) });
    expect(res.status).toBe(200);
    expect(res.body.totalItems).toBe(0);
  });

  it('eigener Besuch: sichtbar', async () => {
    const res = await call('GET', `/api/collections/visits/records/${bensBesuch.id}`, { token: tokenVon(ben) });
    expect(res.status).toBe(200);
    expect(res.body.user).toBe(ben.id);
  });

  it('ohne Anmeldung: leere Liste', async () => {
    const res = await call('GET', '/api/collections/visits/records');
    expect(res.status).toBe(200);
    expect(res.body.totalItems).toBe(0);
  });

  it('selbst anlegen: 403, auch für das eigene Konto', async () => {
    const res = await call('POST', '/api/collections/visits/records', {
      token: tokenVon(anna),
      body: { user: anna.id, checkin_at: '2026-09-26 11:00:00.000Z' },
    });
    expect(kurz(res)).toEqual(NUR_SUPERUSER);
  });
});

describe('points_log: nur die eigenen Buchungen', () => {
  let bensBuchung;
  let annasBuchung;

  beforeAll(async () => {
    bensBuchung = await alsSuperuserAnlegen('points_log', { user: ben.id, points: 10, kind: 'checkin', label: 'Check-in' });
    annasBuchung = await alsSuperuserAnlegen('points_log', { user: anna.id, points: 5, kind: 'scan', label: 'Mitgenommen' });
  });

  it('fremde Buchung: nicht in der Liste, 404 beim Einzelabruf', async () => {
    const liste = await call('GET', '/api/collections/points_log/records?perPage=200', { token: tokenVon(anna) });
    expect(liste.status).toBe(200);
    expect(liste.body.items.map((p) => p.id)).toEqual([annasBuchung.id]);
    const einzeln = await call('GET', `/api/collections/points_log/records/${bensBuchung.id}`, {
      token: tokenVon(anna),
    });
    expect(einzeln.status).toBe(404);
  });

  it('eigene Buchung: sichtbar', async () => {
    const res = await call('GET', `/api/collections/points_log/records/${bensBuchung.id}`, { token: tokenVon(ben) });
    expect(res.status).toBe(200);
    expect(res.body.points).toBe(10);
  });

  it('selbst buchen: 403', async () => {
    const res = await call('POST', '/api/collections/points_log/records', {
      token: tokenVon(anna),
      body: { user: anna.id, points: 1000, kind: 'adjustment', label: 'selbst' },
    });
    expect(kurz(res)).toEqual(NUR_SUPERUSER);
  });
});

describe('action_counts: nur die eigenen Teilnahmezahlen', () => {
  let bensZaehler;

  beforeAll(async () => {
    // Beendet, weil eine laufende die Punkte der anderen Testdateien vervielfachte.
    const aktion = await alsSuperuserAnlegen('campaigns', {
      name: 'Regel-Aktion (beendet)',
      multiplier: 1,
      starts_at: '2020-01-01 00:00:00.000Z',
      ends_at: '2020-01-31 23:59:59.000Z',
    });
    bensZaehler = await alsSuperuserAnlegen('action_counts', { user: ben.id, campaign: aktion.id, count: 3 });
  });

  it('fremde Zeile: nicht in der Liste, 404 beim Einzelabruf', async () => {
    const liste = await call('GET', '/api/collections/action_counts/records', { token: tokenVon(anna) });
    expect(liste.status).toBe(200);
    expect(liste.body.totalItems).toBe(0);
    const einzeln = await call('GET', `/api/collections/action_counts/records/${bensZaehler.id}`, {
      token: tokenVon(anna),
    });
    expect(einzeln.status).toBe(404);
  });

  it('eigene Zeile: sichtbar', async () => {
    const res = await call('GET', '/api/collections/action_counts/records', { token: tokenVon(ben) });
    expect(res.status).toBe(200);
    expect(res.body.items.map((a) => [a.id, a.count])).toEqual([[bensZaehler.id, 3]]);
  });
});

describe('items: fremde Einreichungen samt Standort bleiben verborgen', () => {
  let bensEinreichung;

  beforeAll(async () => {
    // Eingereicht über die App: Der Hook setzt status "pending".
    bensEinreichung = await ben.pb.collection('items').create({
      title: 'Winterjacke',
      location: 'Musterweg 1, bei Familie Beispiel',
      stays_external: true,
    });
  });

  it('der Hook hat die Einreichung als pending angelegt', () => {
    expect(bensEinreichung.status).toBe('pending');
    expect(bensEinreichung.created_by).toBe(ben.id);
  });

  it('fremde Einreichung: nicht in der Liste, 404 beim Einzelabruf', async () => {
    const q = new URLSearchParams({ filter: `created_by = "${ben.id}"`, perPage: '200' });
    const liste = await call('GET', `/api/collections/items/records?${q}`, { token: tokenVon(anna) });
    expect(liste.status).toBe(200);
    expect(liste.body.totalItems).toBe(0);
    const einzeln = await call('GET', `/api/collections/items/records/${bensEinreichung.id}`, {
      token: tokenVon(anna),
    });
    expect(einzeln.status).toBe(404);
  });

  it('fremde Einreichung: auch der Standort ist nicht über einen Filter abzutasten', async () => {
    // Sonst ließe sich die Adresse Zeichen für Zeichen erraten.
    const q = new URLSearchParams({ filter: 'location ~ "Musterweg"' });
    const res = await call('GET', `/api/collections/items/records?${q}`, { token: tokenVon(anna) });
    expect(res.status).toBe(200);
    expect(res.body.totalItems).toBe(0);
  });

  it('eigene Einreichung: sichtbar, mit Standort', async () => {
    const res = await call('GET', `/api/collections/items/records/${bensEinreichung.id}`, { token: tokenVon(ben) });
    expect(res.status).toBe(200);
    expect(res.body.status).toBe('pending');
    expect(res.body.location).toBe('Musterweg 1, bei Familie Beispiel');
  });

  it('ohne Anmeldung: leere Liste', async () => {
    const res = await call('GET', '/api/collections/items/records');
    expect(res.status).toBe(200);
    expect(res.body.totalItems).toBe(0);
  });
});

describe('items: Abholadresse freigegebener Teile nur für Team und Einsender:in', () => {
  const ADRESSE = 'Musterweg 7, bei Familie Beispiel';
  let helfer;
  let teil;

  const rolleSetzen = async (konto, role) => {
    const res = await call('PATCH', `/api/collections/users/records/${konto.id}`, {
      token: await superuserToken(),
      body: { role },
    });
    expect(res.status).toBe(200);
  };
  const abrufen = (konto) => call('GET', `/api/collections/items/records/${teil.id}`, { token: tokenVon(konto) });

  beforeAll(async () => {
    helfer = await registerAndLogin('helfer-adresse');
    await rolleSetzen(helfer, 'volunteer');
    teil = await ben.pb.collection('items').create({ title: 'Kinderwagen', location: ADRESSE, stays_external: true });
    // Freigabe wie in der App, ohne location im Aufruf.
    const frei = await call('PATCH', `/api/collections/items/records/${teil.id}`, {
      token: tokenVon(helfer),
      body: { status: 'approved' },
    });
    expect(frei.status).toBe(200);
    expect(frei.body.location).toBe(ADRESSE);
  });

  it('die Antwort auf das Einreichen enthält die eigene Adresse', () => {
    expect(teil.location).toBe(ADRESSE);
  });

  it('fremde Besucherin: Teil sichtbar, Feld vorhanden, aber leer', async () => {
    const einzeln = await abrufen(anna);
    expect(einzeln.status).toBe(200);
    expect(einzeln.body.title).toBe('Kinderwagen');
    expect(einzeln.body.stays_external).toBe(true);
    expect(einzeln.body.location).toBe('');

    const liste = await call('GET', '/api/collections/items/records?perPage=200', { token: tokenVon(anna) });
    expect(liste.status).toBe(200);
    expect(liste.body.items.find((i) => i.id === teil.id).location).toBe('');
    expect(JSON.stringify(liste.body).includes('Musterweg 7')).toBe(false);
  });

  it('Einsender:in und Team sehen die Adresse', async () => {
    expect((await abrufen(ben)).body.location).toBe(ADRESSE);
    expect((await abrufen(helfer)).body.location).toBe(ADRESSE);
  });

  it('kein Filter tastet die Adresse ab, auch nicht über Beziehungen', async () => {
    const treffer = async (sammlung, filter, konto) => {
      const q = new URLSearchParams({ filter });
      const res = await call('GET', `/api/collections/${sammlung}/records?${q}`, { token: tokenVon(konto) });
      return [res.status, res.body.totalItems];
    };
    expect(await treffer('items', 'location ~ "Musterweg"', anna)).toEqual([200, 0]);
    expect(await treffer('items', '@collection.items.location ~ "Musterweg"', anna)).toEqual([403, undefined]);
    expect(await treffer('users', 'items_via_created_by.location ~ "Musterweg"', ben)).toEqual([200, 0]);
    // Das interne Feld kennt die API für normale Konten nicht.
    expect((await treffer('items', 'location_intern ~ "Musterweg"', anna))[0]).toBe(400);
    const sortiert = await call('GET', '/api/collections/items/records?sort=location_intern', { token: tokenVon(anna) });
    expect(sortiert.status).toBe(400);
  });

  it('das interne Feld taucht in keiner Antwort an die Apps auf', async () => {
    for (const konto of [anna, ben, helfer]) {
      expect(Object.keys((await abrufen(konto)).body)).not.toContain('location_intern');
    }
  });

  it('das Team ändert die Adresse wie bisher, und sie bleibt gespeichert', async () => {
    const neu = await call('PATCH', `/api/collections/items/records/${teil.id}`, {
      token: tokenVon(helfer),
      body: { title: 'Kinderwagen', location: `${ADRESSE}, Hinterhof` },
    });
    expect(neu.status).toBe(200);
    expect(neu.body.location).toBe(`${ADRESSE}, Hinterhof`);
    // Ein Abruf durch Fremde darf den gespeicherten Wert nicht leeren.
    expect((await abrufen(anna)).body.location).toBe('');
    const gespeichert = (await adminList('items')).find((i) => i.id === teil.id);
    expect(gespeichert.location_intern).toBe(`${ADRESSE}, Hinterhof`);
    // Die Freigabe speichert nach der Antwort noch einmal; auch danach bleibt das offene Feld leer.
    expect(await adminList('items', `id = "${teil.id}" && location != ""`)).toEqual([]);
  });

  it('als Formular geschickt wie mit Foto, beim Einreichen und Bearbeiten', async () => {
    const form = new FormData();
    form.append('title', 'Laufrad');
    form.append('location', ADRESSE);
    form.append('stays_external', 'true');
    const neu = await ben.pb.collection('items').create(form);
    expect(neu.location).toBe(ADRESSE);
    const aendern = new FormData();
    aendern.append('location', 'Regal 3');
    const geaendert = await helfer.pb.collection('items').update(neu.id, aendern);
    expect(geaendert.location).toBe('Regal 3');
    expect((await adminList('items')).find((i) => i.id === neu.id).location_intern).toBe('Regal 3');
    // Der Editor schickt ein geleertes Feld als leeren Text.
    const geleert = await call('PATCH', `/api/collections/items/records/${neu.id}`, {
      token: tokenVon(helfer),
      body: { location: '' },
    });
    expect(geleert.body.location).toBe('');
    expect((await adminList('items')).find((i) => i.id === neu.id).location_intern).toBe('');
  });

  it('Besucher:innen ändern auch die eigene Adresse nicht, zu lange Angaben lehnt der Server ab', async () => {
    const fremd = await call('PATCH', `/api/collections/items/records/${teil.id}`, {
      token: tokenVon(ben),
      body: { location: 'anderswo' },
    });
    expect(fremd.status).toBe(404);
    const lang = await call('POST', '/api/collections/items/records', {
      token: tokenVon(ben),
      body: { title: 'Zu lang', location: 'x'.repeat(121) },
    });
    expect(lang.status).toBe(400);
  });

  it('Live-Abos geben Fremden keine Adresse', async () => {
    const abo = async (konto) => {
      const stopp = new AbortController();
      const strom = await fetch(`${konto.pb.baseUrl}/api/realtime`, { signal: stopp.signal });
      const leser = strom.body.getReader();
      const text = new TextDecoder();
      let puffer = '';
      const bis = async (muster) => {
        while (!muster.test(puffer)) {
          const { value, done } = await leser.read();
          if (done) throw new Error('Strom beendet');
          puffer += text.decode(value, { stream: true });
        }
        return puffer;
      };
      const clientId = (await bis(/"clientId":"([^"]+)"/)).match(/"clientId":"([^"]+)"/)[1];
      const res = await call('POST', '/api/realtime', {
        token: tokenVon(konto),
        body: { clientId, subscriptions: ['items/*'] },
      });
      expect(res.status).toBe(204);
      return { bis, ende: () => stopp.abort() };
    };
    const team = await abo(helfer);
    const fremd = await abo(anna);
    try {
      const res = await call('PATCH', `/api/collections/items/records/${teil.id}`, {
        token: tokenVon(helfer),
        body: { title: 'Kinderwagen blau' },
      });
      expect(res.status).toBe(200);
      const empfangen = await fremd.bis(/Kinderwagen blau/);
      expect(empfangen.includes('Musterweg 7')).toBe(false);
      expect(await team.bis(/Kinderwagen blau/)).toContain('Musterweg 7');
    } finally {
      team.ende();
      fremd.ende();
    }
  });
});
