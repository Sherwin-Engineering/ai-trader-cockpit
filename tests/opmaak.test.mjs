// Schrijfwijze: dollars zoals Kompas, tijden in Nederlandse tijd.
import test from 'node:test';
import assert from 'node:assert/strict';
import { tussenpoos, aanvraagKort, dag, dagTijd, duur, leeftijd, nlDelen, over, prijs, tijd, tijdOfDag, tijdSec, usd, usdTeken, faseNaam, besluitNaam } from '../web/js/opmaak.js';

test('dollars zoals Kompas', () => {
  assert.equal(usd(10000, 0), '$10.000');
  assert.equal(usd(10038.82), '$10.038,82');
  assert.equal(usd(-372.38), '−$372,38');
  assert.equal(usdTeken(611.03), '+$611,03');
  assert.equal(usdTeken(-372.38), '−$372,38');
  assert.equal(usdTeken(0), '$0,00');
  assert.equal(usdTeken(0.004), '$0,00', 'afronding naar nul krijgt geen teken');
  assert.equal(usd(null), '—');
  assert.equal(usdTeken(64.20000000000073), '+$64,20');
});

test('koersen houden hun decimalen', () => {
  assert.equal(prijs(24318.5, 1), '24.318,5');
  assert.equal(prijs(6905, 1), '6.905,0');
  assert.equal(prijs(1.08342), '1,08342');
  assert.equal(prijs(null), '—');
});

test('tijden staan in Nederlandse tijd, ook in de zomer', () => {
  assert.equal(tijd('2026-12-11T12:18:20Z'), '13:18');
  assert.equal(tijdSec('2026-12-11T12:18:20Z'), '13:18:20');
  assert.equal(tijd('2026-07-01T12:00:00Z'), '14:00');
  assert.equal(tijd('2026-12-10T23:30:00Z'), '00:30');
});

test('de weekdag komt uit de kalender, niet uit een lijstje', () => {
  assert.equal(dag('2026-12-11T12:18:20Z'), 'vr 11 dec');
  assert.equal(dag('2026-12-10T23:30:00Z'), 'vr 11 dec', 'na middernacht Nederlandse tijd is het de volgende dag');
  assert.equal(dagTijd('2026-12-09T20:03:00Z'), 'wo 9 dec 21:03');
  assert.deepEqual(nlDelen('2026-12-10T23:30:00Z'), { datum: '2026-12-11', uur: 0, minuut: 30 });
});

test('vandaag alleen de tijd, anders met de dag erbij', () => {
  const nu = Date.parse('2026-12-11T12:18:20Z');
  assert.equal(tijdOfDag('2026-12-11T11:00:04Z', nu), '12:00');
  assert.equal(tijdOfDag('2026-12-09T20:03:00Z', nu), 'wo 9 dec 21:03');
  assert.equal(tijdOfDag(null, nu), '—');
});

test('leeftijd en aftellen', () => {
  assert.equal(leeftijd(9), '9 s');
  assert.equal(leeftijd(240), '4 min');
  assert.equal(leeftijd(7500), '2 u 05 min');
  assert.equal(leeftijd(4 * 86400), '4 dagen');
  assert.equal(over(Date.parse('2026-12-11T13:00:00Z'), Date.parse('2026-12-11T12:18:20Z')), 'over 42 min');
  assert.equal(over(Date.parse('2026-12-11T12:18:00Z'), Date.parse('2026-12-11T12:18:20Z')), 'nu');
  assert.equal(duur(504), '8 min 24 s');
  assert.equal(tussenpoos(90), '90 s');
  assert.equal(tussenpoos(15), '15 s');
  assert.equal(tussenpoos(300), '5 min');
});

test('codes krijgen een Nederlands woord, onbekende codes blijven staan', () => {
  assert.equal(faseNaam('CHALLENGE_PHASE_1'), 'Challenge · fase 1');
  assert.equal(faseNaam('IETS_NIEUWS'), 'IETS_NIEUWS');
  assert.equal(besluitNaam('WAIT'), 'wachten');
  assert.equal(aanvraagKort({ actie: 'PLACE', symbool: 'US500.cash', richting: 'BUY', ordersoort: 'LIMIT' }), 'US500.cash kooplimiet');
  assert.equal(aanvraagKort({ actie: 'CANCEL', symbool: 'GBPAUD' }), 'GBPAUD intrekken');
});
