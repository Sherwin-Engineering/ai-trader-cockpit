// De voorbeeldserver bedient dezelfde adressen als de latere verzamelaar: alleen GET, alleen 127.0.0.1.
import test from 'node:test';
import assert from 'node:assert/strict';
import { controleer, controleerBericht } from '../web/js/contract.js';
import { maakServer } from '../hulp/voorbeeldserver.mjs';
import { schema } from './hulp.mjs';

async function metServer(fn) {
  const server = maakServer();
  await new Promise((klaar) => server.listen(0, '127.0.0.1', klaar));
  const basis = `http://127.0.0.1:${server.address().port}`;
  try { await fn(basis, server); } finally { server.closeAllConnections(); await new Promise((klaar) => server.close(klaar)); }
}

test('de voorkant en de momentopname', () => metServer(async (basis, server) => {
  assert.equal(server.address().address, '127.0.0.1');
  const pagina = await fetch(`${basis}/`);
  assert.equal(pagina.status, 200);
  assert.match(pagina.headers.get('content-type'), /text\/html/);
  assert.equal(pagina.headers.get('cache-control'), 'no-store');
  assert.match(pagina.headers.get('content-security-policy'), /default-src 'self'/);
  const m = await (await fetch(`${basis}/api/v1/snapshot`)).json();
  assert.deepEqual(controleerBericht('snapshot', m, schema), []);
  assert.equal(m.voorbeeld, true);
}));

test('alleen kijken: alles behalve GET wordt geweigerd', () => metServer(async (basis) => {
  for (const method of ['POST', 'PUT', 'PATCH', 'DELETE']) {
    for (const pad of ['/api/v1/snapshot', '/api/v1/kamers/demo/beurten/x', '/index.html']) {
      const antwoord = await fetch(basis + pad, { method });
      assert.equal(antwoord.status, 405, `${method} ${pad}`);
    }
  }
}));

test('niets buiten de map web wordt bediend', () => metServer(async (basis) => {
  for (const pad of ['/..%2fpackage.json', '/%2e%2e/package.json', '/js/../../package.json', '/voorbeeld/../../CONTRACT.md', '/api/v1/onbekend', '/bestaat-niet.html']) {
    assert.equal((await fetch(basis + pad)).status, 404, pad);
  }
}));

test('een beurtverslag, en 404 als het er niet is', () => metServer(async (basis) => {
  const goed = await fetch(`${basis}/api/v1/kamers/demo/beurten/hourly-20261211T110002Z`);
  assert.equal(goed.status, 200);
  assert.deepEqual(controleer(await goed.json(), schema.$defs.beurtverslag, schema), []);
  assert.equal((await fetch(`${basis}/api/v1/kamers/demo/beurten/hourly-bestaat-niet`)).status, 404);
  assert.equal((await fetch(`${basis}/api/v1/kamers/demo/beurten/..%2f..%2fsnapshot`)).status, 404);
}));

test('de stroom begint met de momentopname en houdt zich aan het contract', () => metServer(async (basis) => {
  const stop = new AbortController();
  const antwoord = await fetch(`${basis}/api/v1/stream`, { signal: stop.signal });
  assert.match(antwoord.headers.get('content-type'), /text\/event-stream/);
  const lezer = antwoord.body.pipeThrough(new TextDecoderStream()).getReader();
  let tekst = '';
  const berichten = [];
  const eind = Date.now() + 7000;
  while (Date.now() < eind && !berichten.some((b) => b.soort === 'vers' || b.soort === 'blok')) {
    const { value, done } = await lezer.read();
    if (done) break;
    tekst += value;
    let i;
    while ((i = tekst.indexOf('\n\n')) >= 0) {
      const stuk = tekst.slice(0, i);
      tekst = tekst.slice(i + 2);
      const soort = stuk.match(/^event: (.+)$/m)?.[1];
      const data = stuk.match(/^data: (.+)$/m)?.[1];
      if (soort && data) berichten.push({ soort, data: JSON.parse(data), id: stuk.match(/^id: (\d+)$/m)?.[1] });
    }
  }
  stop.abort();
  assert.equal(berichten[0].soort, 'snapshot');
  assert.ok(berichten.length >= 2, 'na de momentopname volgen berichten');
  for (const b of berichten) assert.deepEqual(controleerBericht(b.soort, b.data, schema), [], b.soort);
  assert.deepEqual(berichten.map((b) => Number(b.id)), berichten.map((_, i) => i + 1), 'oplopend id');
}));
