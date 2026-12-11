#!/usr/bin/env node
// Kliktest: zet de voorkant in een echte browser, voedt hem met elke variant van de momentopname (zie varianten.mjs)
// en klikt alles aan: de zeven weergaven, de uren van de tijdlijn, de keuzes van de grafiek, de beurtkiezer,
// de bronwolkjes en de bovenbalk. Meldt elke paginafout en elke lege waarde die als code op het scherm lekt.
//
// Optioneel en alleen voor ontwikkelen: vraagt Playwright met Chromium op deze machine. Hoort niet bij `npm test`
// en niet op de server. Er gaat niets naar buiten: de test bedient zichzelf op 127.0.0.1.
//
//   node hulp/kliktest.mjs                              alle varianten van de voorbeelddata
//   node hulp/kliktest.mjs mengsel                      alleen varianten waarvan de naam hierop past
//   node hulp/kliktest.mjs --momentopname pad.json      varianten van een eigen (opgenomen) momentopname

import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { maakServer } from './voorbeeldserver.mjs';
import { LEK, maakVarianten } from './varianten.mjs';
import { controleerMomentopname } from '../web/js/contract.js';

const WEB = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'web');
const json = (pad) => JSON.parse(fs.readFileSync(pad, 'utf8'));
const TABS = ['Overzicht', 'Tijdlijn', 'Grafiek', 'Posities', 'Besluit', 'Live', 'Strategie'];

let chromium;
try { ({ chromium } = createRequire(import.meta.url)('playwright')); } catch {
  console.log('Kliktest overgeslagen: Playwright staat niet op deze machine.');
  process.exit(0);
}

const args = process.argv.slice(2);
const eigen = args.includes('--momentopname') ? args.splice(args.indexOf('--momentopname'), 2)[1] : null;
const filter = args[0] ? new RegExp(args[0]) : null;
const schema = json(path.join(WEB, 'contract', 'cockpit-v1.schema.json'));
const varianten = maakVarianten(json(eigen ?? path.join(WEB, 'voorbeeld', 'snapshot.json')), schema);

const server = maakServer();
await new Promise((klaar) => server.listen(0, '127.0.0.1', klaar));
const adres = `http://127.0.0.1:${server.address().port}/?voorbeeld`;
const browser = await chromium.launch();
let slecht = 0;

for (const [naam, m] of varianten) {
  if (filter && !filter.test(naam)) continue;
  const bevindingen = new Map();
  const afwijkingen = controleerMomentopname(m, schema);
  if (afwijkingen.length) bevindingen.set(`wijkt af van het contract: ${afwijkingen[0]}`, 'contract');
  const pagina = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
  pagina.on('pageerror', (e) => bevindingen.set(`paginafout: ${e.message} ${(e.stack ?? '').split('\n')[1]?.trim() ?? ''}`, 'script'));
  pagina.on('console', (c) => { if (c.type() === 'error' && !/404/.test(c.text())) bevindingen.set(`console: ${c.text()}`, 'script'); });
  await pagina.route('**/voorbeeld/snapshot.json', (r) => r.fulfill({ contentType: 'application/json', body: JSON.stringify(m) }));
  await pagina.route('**/voorbeeld/stroom.json', (r) => r.fulfill({ contentType: 'application/json', body: '[]' }));

  const kijk = async (waar) => {
    const tekst = await pagina.evaluate(() => document.body.innerText);
    for (const lek of tekst.matchAll(new RegExp(LEK, 'g'))) {
      bevindingen.set(`tekst: …${tekst.slice(Math.max(0, lek.index - 45), lek.index + 30).replace(/\s+/g, ' ')}…`, waar);
    }
  };
  const klikAlle = async (kiezer, hoogstens = 60, stap = 1) => {
    const aantal = Math.min(await pagina.locator(kiezer).count(), hoogstens * stap);
    for (let i = 0; i < aantal; i += stap) await pagina.locator(kiezer).nth(i).click({ timeout: 800, force: true }).catch(() => {});
  };

  await pagina.goto(adres, { waitUntil: 'load' });
  await pagina.waitForSelector('.tegel', { timeout: 2500 }).catch(() => {});
  await pagina.waitForTimeout(250);
  await kijk('start');
  for (const tab of TABS) {
    await klikAlle(`.tab:text-is("${tab}")`);
    await pagina.waitForTimeout(120);
    await kijk(tab);
    if (tab === 'Tijdlijn') { await klikAlle('.weergave-tijdlijn .uren > *', 40, 3); await kijk('Tijdlijn, uur'); }
    if (tab === 'Grafiek') { await klikAlle('.keuze button', 12); await kijk('Grafiek, keuze'); }
    if (tab === 'Live') {
      for (let s = 0; s < await pagina.locator('.tegel select').count(); s++) {
        const kiezer = pagina.locator('.tegel select').nth(s);
        for (let o = 1; o < Math.min(await kiezer.locator('option').count(), 5); o++) {
          await kiezer.selectOption({ index: o }).catch(() => {});
          await pagina.waitForTimeout(150);
          await kijk('Live, beurt');
        }
      }
    }
  }
  await klikAlle('.tegel .raak', 30, 2);
  await kijk('bronwolk');
  for (let i = 0; i < await pagina.locator('.balkknop').count(); i++) {
    await pagina.locator('.balkknop').nth(i).click({ timeout: 800 }).catch(() => {});
    await pagina.waitForTimeout(80);
    await kijk('bovenbalk');
  }
  await pagina.waitForTimeout(1200); // één tik van de klok
  await kijk('na een tik');

  const tegels = await pagina.locator('.tegel').count();
  if (tegels !== m.kamers.length) bevindingen.set(`${tegels} tegels voor ${m.kamers.length} kamers`, 'start');
  if (bevindingen.size) {
    slecht++;
    console.log(`✗ ${naam}`);
    for (const [wat, waar] of [...bevindingen].slice(0, 12)) console.log(`    [${waar}] ${wat}`);
  } else console.log(`✓ ${naam}`);
  await pagina.close();
}

await browser.close();
server.close();
server.closeAllConnections?.();
console.log(slecht ? `\n${slecht} varianten met bevindingen.` : '\nAlle varianten schoon: geen paginafouten, geen gelekte lege waarden.');
process.exit(slecht ? 1 : 0);
