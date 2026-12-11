// Wat de voorkant zelf afleidt (CONTRACT.md §5): vers of verouderd, de bedragen, de statuszin, de tijdlijn en de signalen.
import test from 'node:test';
import assert from 'node:assert/strict';
import { blokSoort, blokStaat, cijfers, kamerStatus, lezer, modelAfwijking, nieuweSignalen, samenvatting, signalen, stipSoort, tijdlijn, urgentie, vastgelopen } from '../web/js/afleiden.js';
import { ctxVan, kloon, momentopname } from './hulp.mjs';

const NU = Date.parse('2026-12-11T12:18:20Z');
const kamer = (m, id) => m.kamers.find((k) => k.id === id);
const status = (m, id, extra) => kamerStatus(kamer(m, id), ctxVan(m, extra));
const codes = (s) => s.punten.map((p) => p.code);

test('een blok is vers, verouderd of onbekend', () => {
  const bron = { max_leeftijd_s: 90 };
  const blok = { staat: 'ok', gemeten_op: '2026-12-11T12:18:00Z', melding: null, waarden: {} };
  assert.equal(blokStaat(blok, bron, NU).staat, 'ok');
  assert.equal(Math.round(blokStaat(blok, bron, NU).leeftijd_s), 20);
  // de voorkant ziet zelf dat een meting te oud is, ook als de verzamelaar nog 'ok' zegt
  assert.equal(blokStaat(blok, bron, NU + 120_000).staat, 'verouderd');
  assert.equal(blokStaat({ ...blok, staat: 'verouderd', melding: 'Bron reageert niet.' }, bron, NU).melding, 'Bron reageert niet.');
  assert.equal(blokStaat({ staat: 'onbekend', gemeten_op: null, melding: 'Bestand niet gevonden.', waarden: null }, bron, NU).staat, 'onbekend');
  assert.equal(blokStaat(null, null, NU).staat, 'onbekend');
});

test('de bedragen volgen de berekeningen uit het contract', () => {
  const m = momentopname();
  const c = cijfers(lezer(kamer(m, 'kamer3'), m.bronnen, NU));
  assert.equal(c.totaal.toFixed(2), '412.50');
  assert.equal(c.vandaag.toFixed(2), '64.20');
  assert.equal(c.nogTotDoel.toFixed(2), '587.50');
  assert.equal(c.ruimteDag.toFixed(2), '364.20');
  assert.equal(c.ruimteTotaal.toFixed(2), '1212.50');
  assert.equal(c.verbruikDag, 0);
  assert.equal(c.dagremBijna, false);
});

test('ontbreekt een bouwsteen, dan is de uitkomst onbekend en geen gok', () => {
  const m = momentopname();
  const k = kamer(m, 'kamer3');
  k.rekening.waarden.dagstart_vermogen = null;
  let c = cijfers(lezer(k, m.bronnen, NU));
  assert.equal(c.vandaag, null);
  assert.equal(c.ruimteDag, null);
  assert.equal(c.dagremGeraakt, false);
  assert.notEqual(c.totaal, null);
  Object.assign(k.rekening, { staat: 'onbekend', waarden: null, gemeten_op: null, melding: 'Bestand niet gevonden.' });
  c = cijfers(lezer(k, m.bronnen, NU));
  assert.equal(c.vermogen, null);
  assert.equal(c.totaal, null);
  assert.equal(c.nogTotDoel, null);
});

test('de voorbeeldkamers krijgen de verwachte statuszin', () => {
  const m = momentopname();
  const k1 = status(m, 'kamer1');
  assert.equal(k1.niveau, 'alarm');
  assert.equal(k1.zin, 'Noodstop staat aan sinds 12:00.');
  assert.deepEqual(codes(k1), ['noodstop', 'bron_verouderd', 'klok_uit']);
  const k3 = status(m, 'kamer3');
  assert.equal(k3.niveau, 'rustig');
  assert.equal(k3.zin, 'Alles rustig, 1 positie open en 1 order wacht.');
  const demo = status(m, 'demo');
  assert.equal(demo.niveau, 'let_op');
  assert.deepEqual(codes(demo), ['onvolledig', 'beurt_loopt']);
});

test('rem bijna en rem geraakt', () => {
  const m = momentopname();
  const k = kamer(m, 'kamer3');
  k.rekening.waarden.vermogen = k.rekening.waarden.dagstart_vermogen - 250; // 83% van de dagrem
  let s = status(m, 'kamer3');
  assert.equal(s.niveau, 'let_op');
  assert.ok(codes(s).includes('dagrem_bijna'));
  k.rekening.waarden.vermogen = k.rekening.waarden.dagstart_vermogen - 300;
  s = status(m, 'kamer3');
  assert.equal(s.niveau, 'alarm');
  assert.ok(codes(s).includes('dagrem_geraakt'));
  assert.ok(!codes(s).includes('dagrem_bijna'));
  k.rekening.waarden.vermogen = 9200; // totaalrem −$800 vanaf $10.000
  s = status(m, 'kamer3');
  assert.ok(codes(s).includes('totaalrem_geraakt'));
  // zonder drempel van de bewaker bestaat "bijna" niet
  k.rekening.waarden.vermogen = k.rekening.waarden.dagstart_vermogen - 250;
  k.bewaker.waarden.waarschuw_fractie = null;
  assert.ok(!codes(status(m, 'kamer3')).includes('dagrem_bijna'));
});

test('de zwaarste gaat voor: rood, dan goud, dan oranje, dan blauw', () => {
  const m = momentopname();
  const k = kamer(m, 'demo');
  k.bewaker.waarden.doelslot_bereikt_op = '2026-12-11T12:10:00Z';
  let s = status(m, 'demo');
  assert.equal(s.niveau, 'doel');
  assert.deepEqual(codes(s), ['doelslot', 'onvolledig', 'beurt_loopt']);
  k.noodstop.waarden = { actief: true, sinds: '2026-12-11T12:15:00Z', reden: 'proef' };
  s = status(m, 'demo');
  assert.equal(s.niveau, 'alarm');
  assert.equal(codes(s)[0], 'noodstop');
});

test('geen verbinding, bewaker weg en Kuma neer zijn alarm', () => {
  const m = momentopname();
  assert.equal(status(m, 'kamer3', { verbinding: { ok: false, sinds: NU - 60_000 } }).zin, 'Geen verbinding met de verzamelaar sinds 13:17.');
  kamer(m, 'kamer3').bewaker.waarden.actief = false;
  assert.ok(codes(status(m, 'kamer3')).includes('bewaker_weg'));
  const m2 = momentopname();
  m2.bovenbalk.kuma.waarden.monitors.find((x) => x.kamer === 'kamer3').staat = 'neer';
  const s = status(m2, 'kamer3');
  assert.equal(s.niveau, 'alarm');
  assert.deepEqual(codes(s), ['kuma_neer']);
  assert.equal(status(m2, 'demo').punten.some((p) => p.code === 'kuma_neer'), false, 'alleen de kamer van de monitor');
});

test('een onbekende of verouderde bron kleurt de tegel oranje', () => {
  const m = momentopname();
  const k = kamer(m, 'kamer3');
  Object.assign(k.posities, { staat: 'onbekend', waarden: null, gemeten_op: null, melding: 'Bron reageert niet.' });
  let s = status(m, 'kamer3');
  assert.equal(s.niveau, 'let_op');
  assert.match(s.zin, /^Onbekend: posities/);
  // alleen door de tijd: 10 minuten later is alles te oud
  s = kamerStatus(kamer(momentopname(), 'kamer3'), { ...ctxVan(m), nu: NU + 600_000 });
  assert.ok(codes(s).includes('bron_verouderd'));
});

test('een weigering in de laatste beurt en een vastgelopen beurt', () => {
  const m = momentopname();
  const k = kamer(m, 'kamer3');
  const laatste = k.beurten.waarden.beurten.at(-1);
  laatste.aanvragen.push({ ...laatste.aanvragen[0], id: 'proef-nee', toegestaan: false, code: 'QUOTE_STALE', reden: 'Koers is 94 s oud; maximaal 30 s.', verzonden: false });
  const s = status(m, 'kamer3');
  assert.equal(s.niveau, 'let_op');
  assert.match(s.zin, /^Bewaker weigerde US500\.cash kooplimiet om 13:06: Koers is 94 s oud; maximaal 30 s\.$/);

  const m2 = momentopname();
  assert.equal(vastgelopen(lezer(kamer(m2, 'demo'), m2.bronnen, NU), NU), null, '18 minuten is binnen de 25');
  const later = NU + 10 * 60_000;
  assert.equal(Math.round(vastgelopen(lezer(kamer(m2, 'demo'), m2.bronnen, later), later).duur_s / 60), 28);
});

test('het model van de beurt naast het model uit de instellingen', () => {
  const m = momentopname();
  const k1 = modelAfwijking(lezer(kamer(m, 'kamer1'), m.bronnen, NU));
  assert.equal(k1.ingesteld.model, 'gpt-6-luna');
  assert.equal(k1.beurt.model, 'gpt-6.1-sol');
  assert.equal(k1.verwacht, true, 'de instelling is ná die beurt gewijzigd');
  assert.ok(!codes(status(m, 'kamer1')).includes('model_wijkt_af'));
  assert.equal(modelAfwijking(lezer(kamer(m, 'kamer3'), m.bronnen, NU)), null);
  // een beurt die ná de wijziging start en toch een ander model meldt, hoort niet
  const k3 = kamer(m, 'kamer3');
  k3.beurten.waarden.beurten.at(-1).model = 'gpt-6.1-sol';
  const a = modelAfwijking(lezer(k3, m.bronnen, NU));
  assert.equal(a.verwacht, false);
  assert.ok(codes(status(m, 'kamer3')).includes('model_wijkt_af'));
});

test('de tijdlijn: drie Nederlandse dagen van 24 uur, vandaag bovenaan', () => {
  const m = momentopname();
  const rijen = tijdlijn(lezer(kamer(m, 'kamer3'), m.bronnen, NU), NU, 3);
  assert.deepEqual(rijen.map((r) => r.label), ['vr 11 dec', 'do 10 dec', 'wo 9 dec']);
  assert.ok(rijen.every((r) => r.uren.length === 24));
  assert.equal(rijen[0].vandaag, true);
  const uur = (rij, u) => rij.uren.find((x) => x.uur === u);
  assert.equal(uur(rijen[0], 11).soort, 'geweigerd', 'de bewaker weigerde om 11:04');
  assert.equal(uur(rijen[0], 13).soort, 'klaar');
  assert.equal(uur(rijen[0], 13).nu, true);
  assert.equal(uur(rijen[0], 14).soort, 'toekomst');
  assert.equal(uur(rijen[0], 3).soort, 'overgeslagen');
  assert.equal(uur(rijen[0], 3).overslag.reden_code, 'MARKT_DICHT');
  assert.equal(uur(rijen[1], 20).soort, 'onvolledig');
  assert.deepEqual(uur(rijen[0], 9).stippen.map((s) => s.stip), ['geopend']);
  assert.deepEqual(uur(rijen[0], 13).stippen.map((s) => s.stip), ['limiet']);

  const demo = tijdlijn(lezer(kamer(m, 'demo'), m.bronnen, NU), NU, 3);
  assert.equal(uur(demo[0], 13).soort, 'loopt');
  assert.equal(uur(demo[0], 13).loopt, true);
  assert.equal(uur(demo[0], 12).soort, 'onvolledig');
  assert.equal(uur(demo[0], 10).soort, 'geen', 'geen beurt en geen reden: geen gegevens, geen gok');
  assert.equal(tijdlijn(lezer(kamer(m, 'demo'), m.bronnen, NU), NU, 1).length, 1);
});

test('soort van een uurblok en van een bolletje', () => {
  const nee = { staat: 'klaar', aanvragen: [{ toegestaan: false }] };
  assert.equal(blokSoort([{ staat: 'onvolledig', aanvragen: [] }, nee]), 'geweigerd');
  assert.equal(blokSoort([{ staat: 'onvolledig', aanvragen: [] }, { staat: 'klaar', aanvragen: [] }]), 'onvolledig');
  assert.equal(blokSoort([{ staat: 'klaar', aanvragen: [{ toegestaan: true }] }]), 'klaar');
  assert.equal(blokSoort([{ staat: 'loopt', aanvragen: [] }]), 'loopt');
  assert.equal(stipSoort({ soort: 'positie_geopend' }), 'geopend');
  assert.equal(stipSoort({ soort: 'limiet_geplaatst' }), 'limiet');
  assert.equal(stipSoort({ soort: 'positie_gesloten', resultaat_usd: 40.78 }), 'winst');
  assert.equal(stipSoort({ soort: 'positie_gesloten', resultaat_usd: -12 }), 'verlies');
  assert.equal(stipSoort({ soort: 'positie_gesloten', resultaat_usd: null }), 'gesloten');
  assert.equal(stipSoort({ soort: 'order_ingetrokken' }), 'ingetrokken');
});

test('signalen: de beginstand meldt niets, een nieuwe weigering of noodstop wel', () => {
  const m = momentopname();
  const ctx = { nu: NU, verbinding: { ok: true } };
  const begin = signalen(m, ctx);
  assert.equal(nieuweSignalen(new Set(begin.keys()), begin).length, 0);
  assert.ok(begin.has('kamer1:noodstop:2026-12-11T11:00:04Z'));
  assert.ok(begin.has('kamer1:bron:markt:verouderd'));

  const k3 = kamer(m, 'kamer3');
  const beurt = k3.beurten.waarden.beurten.at(-1);
  beurt.aanvragen.push({ ...beurt.aanvragen[0], id: 'proef-nee', toegestaan: false, code: 'DAILY_EQUITY_BRAKE', reden: 'Dagrem bereikt: −$300,00.' });
  k3.noodstop.waarden = { actief: true, sinds: '2026-12-11T12:18:00Z', reden: 'proef' };
  m.bovenbalk.kuma.waarden.monitors[6].staat = 'neer';
  const nieuw = nieuweSignalen(new Set(begin.keys()), signalen(m, ctx));
  assert.deepEqual(nieuw.map((s) => s.sleutel).sort(), ['kamer3:noodstop:2026-12-11T12:18:00Z', 'kamer3:weigering:proef-nee', `kuma:7:${m.bovenbalk.kuma.waarden.monitors[6].sinds}`].sort());
  assert.match(nieuw.find((s) => s.sleutel.includes('weigering')).tekst, /Dagrem bereikt/);
});

test('telefoon: de dringendste kamer eerst, met een samenvatting erboven', () => {
  const m = momentopname();
  const statussen = new Map(m.kamers.map((k) => [k.id, kamerStatus(k, ctxVan(m))]));
  assert.deepEqual(urgentie(m.kamers, statussen).map((k) => k.id), ['kamer1', 'demo', 'kamer3']);
  assert.deepEqual(samenvatting(statussen).map((s) => `${s.aantal} ${s.naam}`), ['1 alarm', '1 let op', '1 rustig']);
  assert.deepEqual(m.kamers.map((k) => k.id), ['kamer1', 'kamer3', 'demo'], 'de vaste volgorde verandert niet');
});

test('technische problemen van een beurt komen op het uurblok', () => {
  const m = momentopname();
  const uur = (rij, u) => rij.uren.find((x) => x.uur === u);
  const k3 = tijdlijn(lezer(kamer(m, 'kamer3'), m.bronnen, NU), NU, 3);
  assert.equal(uur(k3[0], 11).problemen.length, 1);
  assert.match(uur(k3[0], 11).problemen[0].foutmelding, /QUOTE_STALE/);
  assert.equal(uur(k3[0], 13).problemen.length, 0, 'de trader schreef "geen"');
  const demo = tijdlijn(lezer(kamer(m, 'demo'), m.bronnen, NU), NU, 3);
  assert.equal(uur(demo[0], 12).problemen.length, 1);
  assert.deepEqual(uur(demo[0], 12).problemen[0].uit, ['dagboek']);
  // null (de kop ontbreekt) is geen probleem en ook geen "geen": het blok krijgt geen markering
  const fout = kamer(m, 'demo').beurten.waarden.beurten.find((b) => b.eindstatus === 'ERROR');
  assert.equal(fout.technische_problemen, null);
  assert.equal(kamer(m, 'demo').live.waarden.technische_problemen, null, 'een lopende beurt heeft de kop nog niet geschreven');
});

test('de tijdlijn volgt de Nederlandse klok, ook als die verspringt', () => {
  const lees = () => ({ w: null, staat: 'onbekend' });
  const uren = (nu) => tijdlijn(lees, Date.parse(nu), 1)[0].uren.map((u) => u.uur);
  // wintertijd gaat in: het uur van 02:00 komt twee keer voor, de dag telt 25 uur
  assert.deepEqual(uren('2026-10-25T12:00:00Z').slice(0, 5), [0, 1, 2, 2, 3]);
  assert.equal(uren('2026-10-25T12:00:00Z').length, 25);
  // zomertijd gaat in: het uur van 02:00 bestaat niet, de dag telt 23 uur
  assert.deepEqual(uren('2027-03-28T12:00:00Z').slice(0, 4), [0, 1, 3, 4]);
  assert.equal(uren('2027-03-28T12:00:00Z').length, 23);
});
