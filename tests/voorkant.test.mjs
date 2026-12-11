// Vaste regels voor de voorkant: niets van buiten, tekst nooit als HTML, alleen lezen, geen geheimen in de repo.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { WORTEL, bestanden, momentopname, stroom } from './hulp.mjs';

const lees = (pad) => readFileSync(join(WORTEL, pad), 'utf8');
const bron = bestanden('web').filter((p) => /\.(html|css|js)$/.test(p));

test('de voorkant haalt niets van buiten', () => {
  assert.ok(bron.length > 15);
  for (const pad of bron) {
    const adressen = (lees(pad).match(/\b(?:https?:)?\/\/[a-z0-9.-]+\.[a-z]{2,}[^\s"'`)]*/gi) ?? []).filter((a) => !a.startsWith('http://www.w3.org/'));
    assert.deepEqual(adressen, [], `${pad} verwijst naar buiten`);
  }
  const html = lees('web/index.html');
  for (const m of html.matchAll(/(?:src|href)="([^"]+)"/g)) assert.ok(!/^([a-z]+:)?\/\//i.test(m[1]) && !m[1].startsWith('/'), `${m[1]} moet een eigen, relatief bestand zijn`);
});

test('tekst gaat nooit als HTML het scherm op', () => {
  for (const pad of bron.filter((p) => p.endsWith('.js'))) {
    assert.doesNotMatch(lees(pad), /innerHTML|outerHTML|insertAdjacentHTML|document\.write|\beval\(|new Function\(/, pad);
  }
});

test('alleen kijken: de voorkant stuurt nooit iets terug', () => {
  for (const pad of bron.filter((p) => p.endsWith('.js'))) {
    const tekst = lees(pad);
    assert.doesNotMatch(tekst, /method\s*:|XMLHttpRequest|sendBeacon|WebSocket|\.submit\(/, pad);
  }
  assert.doesNotMatch(lees('web/index.html'), /<form|<input/i);
});

test('de pagina staat standaard op live en valt niet stil terug op voorbeelddata', () => {
  assert.match(lees('web/index.html'), /<meta name="cockpit-bron" content="live">/);
  const b = lees('web/js/bron.js');
  assert.match(b, /meta === 'voorbeeld' \|\| new URLSearchParams\(location\.search\)\.has\('voorbeeld'\) \? 'voorbeeld' : 'live'/);
  assert.equal((b.match(/voorbeeld\/snapshot\.json/g) ?? []).length, 1, 'voorbeelddata wordt op precies één plek geladen');
});

test('rekeningnummers en tickets zijn overal gemaskeerd', () => {
  const m = momentopname();
  const zoek = (x, pad = '') => {
    if (Array.isArray(x)) return x.forEach((y, i) => zoek(y, `${pad}[${i}]`));
    if (x && typeof x === 'object') {
      for (const [k, v] of Object.entries(x)) {
        if (k === 'masker') assert.match(v, /^…\d{3}$/, `${pad}.${k}`);
        if (k === 'id_masker') assert.match(v, /^…\d{3,4}$/, `${pad}.${k}`);
        zoek(v, `${pad}.${k}`);
      }
    }
  };
  zoek(m);
  zoek(stroom());
  assert.doesNotMatch(JSON.stringify([m, stroom()]), /\b\d{8,}\b/, 'geen lange nummers (rekening, ticket) in de voorbeelddata');
});

test('geen geheimen in de repo', () => {
  const alles = [...bestanden('web'), ...bestanden('hulp'), ...bestanden('tests'), 'CONTRACT.md', 'README.md', 'package.json'].filter((p) => !p.endsWith('.woff2'));
  for (const pad of alles) {
    if (pad.endsWith('voorkant.test.mjs')) continue;
    assert.doesNotMatch(lees(pad), /(api[_-]?key|secret|password|passwd|wachtwoord|bearer|authorization)\s*[:=]\s*["'][^"']{8,}/i, pad);
    assert.doesNotMatch(lees(pad), /-----BEGIN [A-Z ]*PRIVATE KEY-----/, pad);
  }
});
