// Contracttests: alles wat de voorkant te zien krijgt moet door het schema komen.
// De verzamelaar krijgt straks dezelfde controles op zijn eigen uitvoer.
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { controleer, controleerBericht, controleerMomentopname, versiePast } from '../web/js/contract.js';
import { maakNaspeler } from '../web/js/naspelen.js';
import { WORTEL, bestanden, json, kloon, momentopname, schema, stroom } from './hulp.mjs';

test('de voorbeeld-momentopname voldoet aan het contract', () => {
  assert.deepEqual(controleerMomentopname(momentopname(), schema), []);
});

test('elk bericht in de voorbeeldstroom voldoet aan het contract', () => {
  for (const b of stroom()) assert.deepEqual(controleerBericht(b.soort, b.data, schema), [], `bericht ${b.soort} na ${b.na_s} s`);
});

test('elk beurtverslag voldoet aan het contract', () => {
  const lijst = bestanden(join('web', 'voorbeeld', 'beurten'));
  assert.ok(lijst.length >= 4);
  for (const pad of lijst) assert.deepEqual(controleer(json(pad), schema.$defs.beurtverslag, schema), [], pad);
});

test('wat de naspeler uitzendt voldoet aan het contract, ook na tien minuten', () => {
  const n = maakNaspeler(momentopname(), stroom());
  const soorten = new Set();
  for (const b of n.vooruit(600)) {
    soorten.add(b.soort);
    assert.deepEqual(controleerBericht(b.soort, b.data, schema), [], `bericht ${b.soort}`);
  }
  assert.deepEqual([...soorten].sort(), ['blok', 'hartslag', 'stap', 'vers']);
  assert.deepEqual(controleerMomentopname(n.momentopname(), schema), []);
});

test('CONTRACT.md loopt gelijk met het schema', () => {
  execFileSync(process.execPath, [join(WORTEL, 'hulp', 'contract-doc.mjs'), '--controle'], { stdio: 'pipe' });
});

test('web/voorbeeld is wat de generator nu maakt', () => {
  const map = mkdtempSync(join(tmpdir(), 'cockpit-voorbeeld-'));
  try {
    execFileSync(process.execPath, [join(WORTEL, 'hulp', 'maak-voorbeeld.mjs')], { env: { ...process.env, VOORBEELD_UIT: map }, stdio: 'pipe' });
    for (const naam of ['snapshot.json', 'stroom.json']) {
      assert.equal(readFileSync(join(map, naam), 'utf8'), readFileSync(join(WORTEL, 'web', 'voorbeeld', naam), 'utf8'), `${naam}: draai "npm run voorbeeld"`);
    }
  } finally {
    rmSync(map, { recursive: true, force: true });
  }
});

test('de controle vangt wat buiten het contract valt', async (t) => {
  const fout = (naam, verander, verwacht) => t.test(naam, () => {
    const m = kloon(momentopname());
    verander(m);
    const fouten = controleerMomentopname(m, schema);
    assert.ok(fouten.length > 0, 'had een afwijking moeten geven');
    assert.match(fouten.join('\n'), verwacht);
  });
  await fout('een veld ontbreekt', (m) => { delete m.kamers[0].rekening.waarden.vermogen; }, /vermogen/);
  await fout('een verkeerd type', (m) => { m.kamers[0].rekening.waarden.vermogen = '10000'; }, /vermogen/);
  await fout('een onbekend veld', (m) => { m.kamers[0].rekening.waarden.wachtwoord = 'x'; }, /wachtwoord/);
  await fout('een volledig rekeningnummer', (m) => { m.kamers[0].rekening.waarden.masker = '1520034052'; }, /masker/);
  await fout('een tijd zonder Z', (m) => { m.server_tijd = '2026-12-11T13:18:20+01:00'; }, /server_tijd/);
  await fout('een blok zonder bekende bron', (m) => { m.kamers[0].klok.bron = 'bestaat.niet'; }, /staat niet in bronnen/);
  await fout('onbekend maar toch waarden', (m) => { m.kamers[0].klok.staat = 'onbekend'; m.kamers[0].klok.melding = 'x'; }, /toch waarden/);
  await fout('verouderd zonder melding', (m) => { m.kamers[1].markt.staat = 'verouderd'; }, /melding/);
  await fout('twee kamers met dezelfde id', (m) => { m.kamers[1].id = m.kamers[0].id; }, /twee keer/);
  await fout('een onbekende staat van een beurt', (m) => { m.kamers[2].beurten.waarden.beurten[0].staat = 'half'; }, /staat/);
});

test('een onbekend blok mag leeg zijn, live en besluit mogen leeg zijn zonder beurt', () => {
  const m = kloon(momentopname());
  Object.assign(m.kamers[0].rekening, { staat: 'onbekend', waarden: null, gemeten_op: null, melding: 'Bestand niet gevonden.' });
  Object.assign(m.kamers[1].live, { waarden: null });
  assert.deepEqual(controleerMomentopname(m, schema), []);
});

test('een stroombericht buiten het contract wordt herkend', () => {
  assert.ok(controleerBericht('blok', { pad: 'kamers/demo/onzin', blok: {} }, schema).length > 0);
  assert.ok(controleerBericht('vers', { metingen: [{ pad: 'kamers/demo/klok', gemeten_op: 'gisteren', gelezen_op: 'nu' }] }, schema).length > 0);
  assert.ok(controleerBericht('raar', {}, schema).length > 0);
  const m = momentopname();
  const blok = kloon(m.kamers[2].rekening);
  blok.waarden.saldo = 'veel';
  assert.ok(controleerBericht('blok', { pad: 'kamers/demo/rekening', blok }, schema).length > 0);
});

test('alleen de eigen hoofdversie van het contract wordt geaccepteerd', () => {
  assert.equal(versiePast('1.0.0'), true);
  assert.equal(versiePast('1.4.2'), true);
  assert.equal(versiePast('2.0.0'), false);
  assert.equal(versiePast(undefined), false);
  assert.equal(schema['x-contract-versie'].split('.')[0], '1');
  assert.equal(momentopname().contract, schema['x-contract-versie']);
});
