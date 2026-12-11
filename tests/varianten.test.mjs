// De voorkant moet elke inhoud aankunnen die het contract toestaat: bronnen weg, verouderd, lege waarden, lege lijsten.
// Hier: de afleidingen (statuszin, bedragen, tijdlijn, signalen). De weergaven zelf: node hulp/kliktest.mjs (in een browser).
import test from 'node:test';
import assert from 'node:assert/strict';
import { controleerMomentopname } from '../web/js/contract.js';
import { cijfers, handtekening, kamerStatus, samenvatting, signalen, tijdlijn, urgentie } from '../web/js/afleiden.js';
import { LEK, maakVarianten } from '../hulp/varianten.mjs';
import { ctxVan, momentopname, schema } from './hulp.mjs';

const varianten = maakVarianten(momentopname(), schema);
const schoon = (tekst, waar) => {
  assert.equal(typeof tekst, 'string', `${waar}: geen tekst`);
  assert.ok(tekst.length > 0, `${waar}: lege tekst`);
  assert.doesNotMatch(tekst, LEK, `${waar}: "${tekst}"`);
};

test('elke variant voldoet aan het contract', () => {
  assert.ok(varianten.size >= 50, `te weinig varianten: ${varianten.size}`);
  for (const [naam, m] of varianten) assert.deepEqual(controleerMomentopname(m, schema), [], naam);
});

test('bij elke variant geven de afleidingen een nette uitkomst en nooit een gok', () => {
  for (const [naam, m] of varianten) {
    const ctx = ctxVan(m);
    const statussen = new Map();
    for (const kamer of m.kamers) {
      const waar = `${naam} · ${kamer.id}`;
      const s = kamerStatus(kamer, ctx);
      statussen.set(kamer.id, s);
      schoon(s.zin, `${waar} statuszin`);
      for (const p of s.punten) schoon(p.tekst, `${waar} aandachtspunt ${p.code}`);
      for (const [sleutel, getal] of Object.entries(cijfers(s.lees))) {
        if (typeof getal === 'number') assert.ok(Number.isFinite(getal), `${waar} bedrag ${sleutel} is ${getal}`);
      }
      const rijen = tijdlijn(s.lees, ctx.nu, 3);
      assert.equal(rijen.length, 3, `${waar} tijdlijn`);
      for (const rij of rijen) assert.equal(rij.uren.length, 24, `${waar} tijdlijn ${rij.datum}`);
      assert.equal(typeof handtekening(kamer, ctx), 'string');
    }
    assert.equal(urgentie(m.kamers, statussen).length, m.kamers.length, naam);
    for (const deel of samenvatting(statussen)) schoon(deel.naam, `${naam} samenvatting`);
    for (const [sleutel, signaal] of signalen(m, ctx)) {
      schoon(signaal.titel, `${naam} signaal ${sleutel} titel`);
      schoon(signaal.tekst, `${naam} signaal ${sleutel}`);
    }
  }
});

test('zonder gegevens is de statuszin "onbekend", geen "rustig"', () => {
  const m = varianten.get('alles-onbekend');
  for (const kamer of m.kamers) {
    const s = kamerStatus(kamer, ctxVan(m));
    assert.equal(s.niveau, 'let_op', kamer.id);
    assert.match(s.zin, /^Onbekend: /, kamer.id);
    for (const [sleutel, getal] of Object.entries(cijfers(s.lees))) assert.ok(getal == null || getal === false, `${kamer.id} ${sleutel} = ${getal}`);
  }
});
