#!/usr/bin/env node
// Schrijft de veldtabellen in CONTRACT.md opnieuw vanuit web/contract/cockpit-v1.schema.json.
// De kolom "Bron op de server" is van de beheerder: wat daar is ingevuld blijft staan.
//
//   node hulp/contract-doc.mjs            werkt CONTRACT.md bij
//   node hulp/contract-doc.mjs --controle  faalt als CONTRACT.md niet bij het schema past (voor de tests)

import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const WORTEL = join(dirname(fileURLToPath(import.meta.url)), '..');
const SCHEMA = join(WORTEL, 'web', 'contract', 'cockpit-v1.schema.json');
const DOC = join(WORTEL, 'CONTRACT.md');
const BEGIN = '<!-- velden:begin (gemaakt door hulp/contract-doc.mjs; alleen de laatste kolom met de hand invullen) -->';
const EIND = '<!-- velden:eind -->';
const KAMERBLOKKEN = ['instellingen', 'klok', 'noodstop', 'bewaker', 'rekening', 'markt', 'posities', 'beurten', 'handelingen', 'vermogensreeks', 'live', 'besluit', 'strategie'];
const BOVENBLOKKEN = ['kuma', 'tests', 'meldingen'];
const VORMEN = ['beurt', 'aanvraag', 'probleem', 'stap', 'besluit', 'kandidaat', 'belemmering', 'samenvatting'];

const TYPENAAM = { string: 'tekst', number: 'getal', integer: 'geheel getal', boolean: 'ja/nee', object: 'object', array: 'lijst' };

function ontleed(s) {
  // Geeft { kern, leeg } terug: het schema zonder de null-variant, en of leeg (null) mag.
  if (s.anyOf) {
    const rest = s.anyOf.filter((o) => o.type !== 'null');
    return { kern: { ...rest[0], description: s.description ?? rest[0].description }, leeg: rest.length < s.anyOf.length };
  }
  if (Array.isArray(s.type)) {
    const types = s.type.filter((t) => t !== 'null');
    return { kern: { ...s, type: types[0], enum: s.enum?.filter((e) => e !== null) }, leeg: types.length < s.type.length };
  }
  return { kern: s, leeg: false };
}

function typeTekst(kern, leeg) {
  let t;
  if (kern.$ref) {
    const naam = kern.$ref.split('/').pop();
    t = naam === 'tijd' ? 'tijdstip' : `→ ${naam.replace(/^blok_/, 'blok ')}`;
  } else if (kern.enum) t = `keuze: ${kern.enum.map((e) => `\`${e}\``).join(' · ')}`;
  else if (kern.type === 'array') {
    const item = ontleed(kern.items).kern;
    t = item.$ref ? `lijst van ${typeTekst(item, false)}` : item.type === 'object' ? 'lijst' : `lijst van ${TYPENAAM[item.type]}`;
  } else if (kern.type === 'object' && kern.additionalProperties && typeof kern.additionalProperties === 'object') {
    const item = ontleed(kern.additionalProperties).kern;
    t = `tabel op sleutel van ${item.$ref ? typeTekst(item, false) : TYPENAAM[item.type]}`;
  } else t = TYPENAAM[kern.type] ?? kern.type;
  return leeg ? `${t}, of leeg` : t;
}

/** Vlakke rijen [veld, type, betekenis] voor de eigenschappen van een object. */
function rijen(obj, voorvoegsel = '') {
  const uit = [];
  const verplicht = new Set(obj.required ?? []);
  for (const [naam, ruw] of Object.entries(obj.properties ?? {})) {
    const { kern, leeg } = ontleed(ruw);
    const veld = `${voorvoegsel}${naam}`;
    const optioneel = verplicht.has(naam) ? '' : ' *(alleen aanwezig als het van toepassing is)*';
    const betekenis = (kern.description ?? ruw.description ?? '').replace(/\|/g, '\\|') + optioneel;
    if (!kern.$ref && kern.type === 'object' && kern.properties) {
      uit.push([veld, leeg ? 'object, of leeg' : 'object', betekenis]);
      uit.push(...rijen(kern, `${veld}.`));
    } else if (!kern.$ref && kern.type === 'array' && !kern.items.$ref && ontleed(kern.items).kern.type === 'object') {
      uit.push([`${veld}[]`, typeTekst(kern, leeg), betekenis]);
      uit.push(...rijen(ontleed(kern.items).kern, `${veld}[].`));
    } else {
      uit.push([veld, typeTekst(kern, leeg), betekenis]);
    }
  }
  return uit;
}

function bestaandeBronnen(doc) {
  // Lees de met de hand ingevulde laatste kolom terug, per sectie en veld.
  const kaart = new Map();
  let sectie = '';
  for (const regel of doc.split('\n')) {
    const kop = regel.match(/^#{3,4} (.+)$/);
    if (kop) sectie = kop[1].trim();
    const rij = regel.match(/^\| `([^`]+)` \|.*\| ([^|]*) \|$/);
    if (rij && rij[2].trim()) kaart.set(`${sectie}|${rij[1]}`, rij[2].trim());
  }
  return kaart;
}

function tabel(sectie, lijst, bronnen, metBron = true) {
  const kop = metBron
    ? '| Veld | Type | Betekenis | Bron op de server |\n|---|---|---|---|'
    : '| Veld | Type | Betekenis |\n|---|---|---|';
  const regels = lijst.map(([veld, type, betekenis]) => (
    metBron ? `| \`${veld}\` | ${type} | ${betekenis} | ${bronnen.get(`${sectie}|${veld}`) ?? ''} |` : `| \`${veld}\` | ${type} | ${betekenis} |`
  ));
  return [kop, ...regels].join('\n');
}

function maak(schema, bronnen) {
  const d = schema.$defs;
  const uit = [];
  const sectie = (niveau, titel, intro, lijst, metBron = true) => {
    uit.push(`${'#'.repeat(niveau)} ${titel}`, '');
    if (intro) uit.push(intro, '');
    if (lijst) uit.push(tabel(titel, lijst, bronnen, metBron), '');
  };

  sectie(3, 'Momentopname', schema.description, rijen(schema), false);
  sectie(3, 'Bron', `${d.bron.description} Elke bron staat één keer in \`bronnen\`; blokken verwijzen ernaar met hun sleutel.`, rijen(d.bron), false);
  const kop = { ...d.blok_klok, properties: { ...d.blok_klok.properties } };
  kop.properties.waarden = { type: ['object', 'null'], description: 'De inhoud van het blok: zie de tabel van het blok zelf.' };
  sectie(3, 'Blok (de kop van elk blok)', 'Elk blok heeft dezelfde kop. Zo weet de voorkant bij elke waarde uit welke bron hij komt en hoe oud hij is.', rijen(kop), false);
  const k = { ...d.kamer, properties: Object.fromEntries(Object.entries(d.kamer.properties).filter(([, v]) => !v.$ref)) };
  sectie(3, 'Kamer', `${d.kamer.description} Naast deze velden heeft elke kamer de blokken: ${KAMERBLOKKEN.map((b) => `\`${b}\``).join(', ')}.`, rijen(k));

  uit.push('### Blokken per kamer', '');
  for (const naam of KAMERBLOKKEN) {
    const b = d[`blok_${naam}`];
    const intro = `${b.description}\n\n- **Verversing:** elke ${b['x-verversing-s']} s · **verouderd na:** ${b['x-max-leeftijd-s']} s (voorstel; de echte waarden staan in \`bronnen\`)\n- **Bronhint:** ${b['x-bronhint']}`;
    const w = ontleed(b.properties.waarden).kern;
    sectie(4, `${naam} — ${b.title}`, intro + (b['x-leeg-mag'] ? `\n- **Leeg:** \`waarden\` is leeg (null) als ${b.properties.waarden.description.split('Leeg (null) betekent: ')[1]}` : ''), rijen(w));
  }
  uit.push('### Blokken van de bovenbalk', '');
  for (const naam of BOVENBLOKKEN) {
    const b = d[`blok_${naam}`];
    const intro = `${b.description}\n\n- **Verversing:** elke ${b['x-verversing-s']} s · **verouderd na:** ${b['x-max-leeftijd-s']} s (voorstel)\n- **Bronhint:** ${b['x-bronhint']}`;
    sectie(4, `${naam} — ${b.title}`, intro, rijen(ontleed(b.properties.waarden).kern));
  }
  uit.push('### Gedeelde vormen', '', 'Deze vormen komen in meerdere blokken terug.', '');
  for (const naam of VORMEN) sectie(4, naam, d[naam].description ?? '', rijen(d[naam]));

  uit.push('### Beurtverslag en stroomberichten', '');
  sectie(4, 'beurtverslag', d.beurtverslag.description, rijen(d.beurtverslag), false);
  for (const naam of ['stroom_blok', 'stroom_vers', 'stroom_stap', 'stroom_hartslag']) sectie(4, naam, d[naam].description, rijen(d[naam]), false);
  return uit.join('\n').trimEnd();
}

const schema = JSON.parse(readFileSync(SCHEMA, 'utf8'));
const doc = readFileSync(DOC, 'utf8');
const van = doc.indexOf(BEGIN);
const tot = doc.indexOf(EIND);
if (van < 0 || tot < 0) {
  console.error('CONTRACT.md mist de markeringen voor de veldtabellen.');
  process.exit(2);
}
const nieuw = `${doc.slice(0, van)}${BEGIN}\n\n${maak(schema, bestaandeBronnen(doc.slice(van, tot)))}\n\n${doc.slice(tot)}`;
if (process.argv.includes('--controle')) {
  if (nieuw !== doc) {
    console.error('CONTRACT.md loopt niet gelijk met het schema. Draai: node hulp/contract-doc.mjs');
    process.exit(1);
  }
  console.log('CONTRACT.md loopt gelijk met het schema.');
} else {
  writeFileSync(DOC, nieuw);
  console.log('CONTRACT.md bijgewerkt.');
}
