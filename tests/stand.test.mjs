// De stand en de naspeler: hoe berichten uit de stroom de momentopname bijwerken.
import test from 'node:test';
import assert from 'node:assert/strict';
import { alleBlokken, pasBlokToe, pasStapToe, pasVersToe, vindBlok } from '../web/js/stand.js';
import { maakNaspeler } from '../web/js/naspelen.js';
import { kloon, momentopname, stroom } from './hulp.mjs';

test('een blok wordt gevonden op zijn pad, onzin niet', () => {
  const m = momentopname();
  assert.equal(vindBlok(m, 'kamers/demo/rekening').kamer, 'demo');
  assert.equal(vindBlok(m, 'bovenbalk/kuma').kamer, null);
  assert.equal(vindBlok(m, 'kamers/bestaatniet/rekening'), null);
  assert.equal(vindBlok(m, 'kamers/demo/naam'), null, 'alleen blokken, geen andere velden van de kamer');
  assert.equal(vindBlok(m, 'bronnen/x'), null);
  assert.equal(alleBlokken(m).length, 3 + 3 * 13);
});

test("'blok' vervangt het hele blok", () => {
  const m = momentopname();
  const nieuw = { ...kloon(m.kamers[2].noodstop), waarden: { actief: true, sinds: '2026-12-11T12:20:00Z', reden: 'proef' } };
  assert.equal(pasBlokToe(m, { pad: 'kamers/demo/noodstop', blok: nieuw }).kamer, 'demo');
  assert.equal(m.kamers[2].noodstop.waarden.actief, true);
  assert.equal(pasBlokToe(m, { pad: 'kamers/weg/noodstop', blok: nieuw }), null);
});

test("'vers' schuift alleen de meettijd op", () => {
  const m = momentopname();
  const voor = kloon(m.kamers[1].rekening);
  const n = pasVersToe(m, { metingen: [{ pad: 'kamers/kamer3/rekening', gemeten_op: '2026-12-11T12:19:00Z', gelezen_op: '2026-12-11T12:19:01Z' }, { pad: 'kamers/weg/klok', gemeten_op: '2026-12-11T12:19:00Z', gelezen_op: '2026-12-11T12:19:00Z' }] });
  assert.equal(n, 1);
  assert.equal(m.kamers[1].rekening.gemeten_op, '2026-12-11T12:19:00Z');
  assert.deepEqual(m.kamers[1].rekening.waarden, voor.waarden);
  assert.equal(m.kamers[1].rekening.staat, voor.staat);
});

test("'stap' vervangt een bekende stap en voegt een nieuwe toe; een andere beurt wordt genegeerd", () => {
  const m = momentopname();
  const live = m.kamers[2].live.waarden;
  const aantal = live.stappen.length;
  const laatste = live.stappen.at(-1);
  assert.equal(laatste.staat, 'bezig');
  assert.equal(pasStapToe(m, { kamer: 'demo', beurt_id: live.beurt_id, stap: { ...laatste, staat: 'klaar', klaar_op: '2026-12-11T12:18:26Z' } }), true);
  assert.equal(live.stappen.length, aantal);
  assert.equal(live.stappen.at(-1).staat, 'klaar');
  assert.equal(pasStapToe(m, { kamer: 'demo', beurt_id: live.beurt_id, stap: { ...laatste, nr: laatste.nr + 1 } }), true);
  assert.equal(live.stappen.length, aantal + 1);
  assert.equal(pasStapToe(m, { kamer: 'demo', beurt_id: 'andere-beurt', stap: laatste }), false);
  assert.equal(pasStapToe(m, { kamer: 'kamer1', beurt_id: 'x', stap: laatste }), false, 'kamer zonder lopende beurt');
});

test('de naspeler speelt de voorbeeldbeurt uit en houdt de bronnen vers', () => {
  const n = maakNaspeler(momentopname(), stroom());
  const begin = n.momentopname();
  assert.equal(begin.kamers[2].live.waarden.stappen.at(-1).staat, 'bezig');

  const eerste = n.vooruit(40);
  assert.ok(eerste.filter((b) => b.soort === 'hartslag').length === 2, 'een hartslag per 15 s');
  const na40 = n.momentopname();
  assert.equal(na40.server_tijd, '2026-12-11T12:19:00Z');
  assert.equal(na40.kamers[2].live.waarden, null, 'de beurt is afgelopen');
  assert.equal(na40.kamers[2].beurten.waarden.beurten.at(-1).staat, 'klaar');
  assert.equal(na40.kamers[2].besluit.waarden.beurt_id, begin.kamers[2].live.waarden.beurt_id);

  n.vooruit(60);
  assert.equal(n.momentopname().bovenbalk.kuma.waarden.monitors.find((x) => x.id === '10').staat, 'neer');
  n.vooruit(300);
  const laat = n.momentopname();
  assert.equal(laat.bovenbalk.kuma.waarden.monitors.find((x) => x.id === '10').staat, 'op');
  // Vers blijft vers, verouderd blijft verouderd.
  const leeftijd = (blok) => (Date.parse(laat.server_tijd) - Date.parse(blok.gemeten_op)) / 1000;
  assert.ok(leeftijd(laat.kamers[1].rekening) <= laat.bronnen[laat.kamers[1].rekening.bron].max_leeftijd_s);
  assert.equal(laat.kamers[0].markt.staat, 'verouderd');
  assert.equal(laat.kamers[0].markt.gemeten_op, begin.kamers[0].markt.gemeten_op);
});

test('de naspeler is voorspelbaar: twee keer hetzelfde geeft hetzelfde', () => {
  const a = maakNaspeler(momentopname(), stroom());
  const b = maakNaspeler(momentopname(), stroom());
  a.vooruit(120);
  for (let s = 1; s <= 120; s += 7) b.vooruit(s);
  b.vooruit(120);
  assert.deepEqual(a.momentopname(), b.momentopname());
});
