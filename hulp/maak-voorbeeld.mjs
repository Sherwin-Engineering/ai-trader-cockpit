#!/usr/bin/env node
// Maakt de voorbeelddata in web/voorbeeld/. Alles hier is VOORBEELD: gevormd naar echte beurten uit de
// leeskopie, maar niet live. De echte verzamelaar levert dezelfde vorm (zie CONTRACT.md) met voorbeeld=false.
//
//   node hulp/maak-voorbeeld.mjs
//
// Het "nu" van de voorbeelddata is vast: vrijdag 11 december 2026, 13:18:20 Nederlandse tijd.

import { mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

// Een andere map kan met VOORBEELD_UIT (gebruikt door de tests om te zien of web/voorbeeld bij is).
const UIT = process.env.VOORBEELD_UIT ?? join(dirname(fileURLToPath(import.meta.url)), '..', 'web', 'voorbeeld');
const z = (dagTijd) => `2026-12-${dagTijd.replace(' ', 'T')}Z`; // z('11 12:18:20')
const NU = z('11 12:18:20');
const ms = (iso) => Date.parse(iso);
const plus = (iso, s) => new Date(ms(iso) + s * 1000).toISOString().replace('.000Z', 'Z');
const pad2 = (n) => String(n).padStart(2, '0');

// ---------------------------------------------------------------- bronnen en blokken

const BLOKINFO = {
  instellingen: ['Instellingen', 'bestand', 'room_settings.json', 30, 120],
  klok: ['Uurklok', 'opdracht', 'systemctl show <kamer>-hourly.timer', 15, 60],
  noodstop: ['Noodstop', 'bestand', 'guard/state/founder_flat.json', 5, 30],
  bewaker: ['Bewaker en remmen', 'bestand', 'guard/state/policy.json', 15, 60],
  rekening: ['Rekeningstand van de bewaker', 'bestand', 'guard/state/account.json', 15, 90],
  markt: ['Handelsrooster van de broker', 'bestand', 'guard/state/schedule.json', 60, 300],
  posities: ['Posities en orders bij de broker', 'bestand', 'guard/state/exposure.json', 15, 90],
  beurten: ['Beurtverslagen', 'bestand', 'runs/INDEX.json + runs/*/RESULT.json', 15, 120],
  handelingen: ['Order- en dealgeschiedenis', 'bestand', 'guard/state/history.json', 30, 180],
  vermogensreeks: ['Telemetrie van de bewaker', 'bestand', 'guard/state/telemetry.jsonl', 60, 300],
  live: ['Minuutlog van de lopende beurt', 'bestand', 'sessions/<beurt>/events.jsonl', 2, 30],
  besluit: ['Laatste vastgelegde besluit', 'bestand', 'runs/<laatste>/RESULT.json', 15, 120],
  strategie: ['Instructie en wijzigingslog', 'bestand', 'model-work/AGENTS.md + wijzigingslog', 60, 600],
};
const KAMERMAP = { kamer1: 'room-1', kamer3: 'room-3', demo: 'room-demo' };
const bronnen = {};
for (const [kamer, map] of Object.entries(KAMERMAP)) {
  for (const [blok, [naam, soort, plek, v, m]] of Object.entries(BLOKINFO)) {
    bronnen[`${kamer}.${blok}`] = {
      naam: `${naam} · ${kamer === 'demo' ? 'demokamer' : kamer.replace('kamer', 'kamer ')}`,
      soort,
      plek: `(voorbeeld) rooms/${map}/${plek}`,
      verversing_s: v,
      max_leeftijd_s: m,
    };
  }
}
bronnen.kuma = { naam: 'Uptime Kuma', soort: 'http', plek: '(voorbeeld) http://127.0.0.1:3001/metrics', verversing_s: 30, max_leeftijd_s: 120 };
bronnen.tests = { naam: 'Stand van de achtergrondtests', soort: 'bestand', plek: '(voorbeeld) var/tests/status.json', verversing_s: 15, max_leeftijd_s: 120 };
bronnen.meldingen = { naam: 'Meldingenlog van de bewakers', soort: 'bestand', plek: '(voorbeeld) var/guard/notifications.jsonl', verversing_s: 5, max_leeftijd_s: 60 };

/** Een vers blok. `oud` = seconden vóór NU waarop de bron voor het laatst waar was. */
function blok(bron, waarden, oud = 4) {
  return { bron, gemeten_op: plus(NU, -oud), gelezen_op: plus(NU, -Math.min(oud, 2)), staat: 'ok', melding: null, waarden };
}

// ---------------------------------------------------------------- gedeelde bouwstenen

const GRENZEN = { risico_per_trade_usd: 300, dagrem_usd: 300, totaalrem_usd: 800, ftmo_dag_usd: 500, ftmo_totaal_usd: 1000, waarschuw_fractie: 0.8 };

function aanvraag(o) {
  return {
    id: o.id, tijd: o.tijd, actie: o.actie, symbool: o.symbool ?? null, richting: o.richting ?? null, ordersoort: o.ordersoort ?? null,
    omvang: o.omvang ?? null, instap: o.instap ?? null, stop: o.stop ?? null, doel: o.doel ?? null, risico_usd: o.risico_usd ?? null,
    toegestaan: o.toegestaan, code: o.code, reden: o.reden, verzonden: o.verzonden ?? o.toegestaan,
  };
}
function beurt(kamerPrefix, start, eind, o = {}) {
  const id = `hourly-${start.replace(/[-:]/g, '').replace(/\.\d+/, '')}`;
  const uur = start.slice(0, 13) + ':00:00Z';
  return {
    id, gepland_op: uur, gestart_op: start, geeindigd_op: eind,
    staat: o.staat ?? (eind ? 'klaar' : 'loopt'),
    eindstatus: eind ? (o.eindstatus ?? 'COMPLETE') : null,
    model: o.model ?? 'gpt-6.1-sol', redeneerniveau: o.redeneerniveau ?? 'xhigh',
    besluit: o.besluit === undefined ? 'WAIT' : o.besluit,
    aanvragen: o.aanvragen ?? [],
    // Een nette beurt schreef "geen"; een afgebroken of lopende beurt heeft de kop (nog) niet: null.
    technische_problemen: o.problemen !== undefined ? o.problemen : eind && (o.staat ?? 'klaar') === 'klaar' ? [] : null,
  };
}
const BEIDE = ['dagboek', 'verslag'];
const probleem = (wat, foutmelding, gevolg, uit = BEIDE) => ({ wat, foutmelding, gevolg, uit });
/** Alle hele uren (UTC) van `van` t/m vlak voor `tot`. */
function uren(van, tot) {
  const lijst = [];
  for (let t = ms(van); t < ms(tot); t += 3600e3) lijst.push(new Date(t).toISOString().replace('.000Z', 'Z'));
  return lijst;
}
const VENSTER_VAN = z('08 00:00:00'); // ruim meer dan 72 uur terug

let stapNr = 0;
function stap(tijd, duur, gereedschap, details = {}, extra = {}) {
  stapNr += 1;
  return { nr: stapNr, tijd, klaar_op: duur == null ? null : plus(tijd, duur), gereedschap, staat: extra.staat ?? (duur == null ? 'bezig' : 'klaar'), fout: extra.fout ?? null, details };
}

// ---------------------------------------------------------------- kamer 1 · Challenge 1

function kamer1() {
  const id = 'kamer1';
  const b = (naam, waarden, oud) => blok(`${id}.${naam}`, waarden, oud);
  const beurten = [
    beurt(id, z('11 08:14:17'), z('11 08:22:11'), { besluit: 'WAIT', problemen: [probleem('Rekeningstand bij de broker opvragen', 'Lege brokerdata; de laatste rekeningstand is van gisteren.', 'Geen trade overwogen. Alleen kalender en marktnieuws gelezen.')] }),
  ];
  const metBeurt = new Set(beurten.map((x) => x.gepland_op));
  const overgeslagen = uren(VENSTER_VAN, NU).filter((u) => !metBeurt.has(u)).map((u) => (
    ms(u) >= ms(z('11 11:00:00'))
      ? { uur: u, reden_code: 'NOODSTOP', reden: 'Noodstop staat aan; de klok start geen beurt.' }
      : { uur: u, reden_code: 'KLOK_UIT', reden: 'Uurklok staat uit.' }
  ));
  const markt = b('markt', { open: true, open_aantal: 26, totaal_aantal: 28, volgende_wissel: z('11 22:00:00'), volgende_wissel_soort: 'sluit' });
  Object.assign(markt, { gemeten_op: z('11 11:40:02'), staat: 'verouderd', melding: 'Laatste meting is ouder dan 300 s.' });
  return {
    id, naam: 'Challenge 1', soort: 'challenge', volgorde: 1,
    instellingen: b('instellingen', {
      fase: 'CHALLENGE_PHASE_1', startsaldo_usd: 10000, doel_usd: 1000, min_handelsdagen: 4, dag_tijdzone: 'Europe/Prague',
      model: 'gpt-6-luna', redeneerniveau: 'max', live: false, bewaker_backend: 'surgical', gewijzigd_op: z('11 11:00:00'),
    }, 12),
    klok: b('klok', { aan: false, volgende_beurt: null, laatste_start: z('11 08:14:17'), max_beurtduur_s: 1500 }, 6),
    noodstop: b('noodstop', { actief: true, sinds: z('11 11:00:04'), reden: 'FOUNDER_FLAT: handmatig aangezet door de Founder.' }, 3),
    bewaker: b('bewaker', { actief: true, laatste_teken: plus(NU, -8), ...GRENZEN, doelslot_aan: true, doelslot_bereikt_op: null }, 8),
    rekening: b('rekening', { masker: '…052', valuta: 'USD', saldo: 10000, vermogen: 10000, dagstart_vermogen: 10000, dagstart_staat: 'bevestigd', risico_open_usd: 0, handelsdagen: 0 }, 11),
    markt,
    posities: b('posities', { posities: [], orders: [] }, 11),
    beurten: b('beurten', { beurten, overgeslagen }, 9),
    handelingen: b('handelingen', { handelingen: [] }, 20),
    vermogensreeks: b('vermogensreeks', {
      punten: uren(VENSTER_VAN, NU).map((t) => ({ t, vermogen: 10000 })).concat([{ t: plus(NU, -40), vermogen: 10000 }]),
      dagstarten: ['08', '09', '10', '11'].map((d) => ({ dag: `2026-12-${d}`, begint_op: z(`${pad2(Number(d) - 1)} 23:00:00`), vermogen: 10000 })),
    }, 40),
    live: b('live', null, 2),
    besluit: b('besluit', {
      beurt_id: beurten[0].id, vastgelegd_op: z('11 08:21:40'), actie: 'WAIT',
      reden: 'Nieuwe positie nu niet onderbouwbaar: het overzicht gaf 0 markten, alle TA-scanrijen ontbreken en EURUSD H1 bars gaf INVALID_INPUT. De rekening- en risicobasis staat nog op 10 december 20:05 UTC terwijl deze beurt van 11 december is. Kalender en gedateerd volledig marktnieuws zijn wel gelezen. Geen entry, stop, omvang, kosten of actuele risicoruimte aangenomen. Geen trade-aanvraag ingediend, dus geen bewakeroordeel of uitvoering.',
      horizon: 'Tot de volgende beurt met verse brokerdata.',
      kandidaten: [],
      belemmeringen: [
        { gereedschap: 'snapshot', doel: 'initiële marktleesroute', fout: 'ValueError: lege instrumentenlijst', vervolg: 'Zelfde mislukte route niet opnieuw geprobeerd.' },
        { gereedschap: 'bars', doel: 'EURUSD H1', fout: 'INVALID_INPUT', vervolg: 'Geen koersreeks aangenomen.' },
        { gereedschap: 'browser', doel: 'CNBC', fout: 'Bron geblokkeerd bij registratie', vervolg: 'Oorspronkelijke bron-URL en letterlijke blokkade vastgelegd.' },
      ],
    }, 9),
    strategie: b('strategie', {
      universum: {
        klassen: ['forex', 'indices', 'grondstoffen', 'crypto'],
        symbolen: ['EURUSD', 'GBPUSD', 'USDJPY', 'AUDUSD', 'NZDUSD', 'USDCAD', 'USDCHF', 'GBPAUD', 'AUDNZD', 'EURJPY', 'EURGBP', 'USDMXN', 'USDZAR', 'USDSEK', 'USDNOK', 'USDPLN', 'USDILS', 'USDSGD', 'USDHKD', 'USDCZK', 'XAUUSD', 'USOIL.cash', 'US500.cash', 'US100.cash', 'GER40.cash', 'UK100.cash', 'DXY.cash', 'BTCUSD'],
      },
      instructie: {
        versie: 'TR2m', datum: z('10 16:20:00'), sha256: '1885ccd2e52be6361cc6bf307ffc7dc548d74f3f72a199c571d7623c405fd220',
        kernregels: [
          'Nieuwe posities en wachtende orders vragen in dezelfde run een gelezen kalender, een gedateerd volledig marktartikel en per kandidaat een gedateerd volledig artikel of concrete zoekuitkomst dat niets recents is gevonden.',
          'Analyse en risicobeperkend beheer vragen geen nieuwscontrole.',
          'Een koersdoel is verplicht bij elke nieuwe order.',
          'Een onzekere entry gebruikt de native reconcile op de oorspronkelijke ID en wordt niet opnieuw verzonden.',
          'De bewaker en de broker handhaven hun grenzen; de trader neemt geen risicoruimte aan die niet bevestigd is.',
        ],
      },
      geldig_sinds: z('11 11:00:04'),
      geschiedenis: [
        { tijd: z('11 11:00:04'), onderdeel: 'noodstop', van: 'uit', naar: 'aan' },
        { tijd: z('11 11:00:00'), onderdeel: 'model', van: 'gpt-6.1-sol', naar: 'gpt-6-luna' },
        { tijd: z('11 11:00:00'), onderdeel: 'redeneerniveau', van: 'xhigh', naar: 'max' },
        { tijd: z('11 10:30:00'), onderdeel: 'bewaker', van: 'mock', naar: 'surgical' },
        { tijd: z('10 16:20:00'), onderdeel: 'instructie', van: 'TR2l', naar: 'TR2m' },
      ],
    }, 30),
  };
}

// ---------------------------------------------------------------- kamer 3 · Challenge 2

function kamer3() {
  const id = 'kamer3';
  const b = (naam, waarden, oud) => blok(`${id}.${naam}`, waarden, oud);
  const A = {
    '09 09': [aanvraag({ id: 'k3-1209-ger40-koop', tijd: z('09 09:04:02'), actie: 'PLACE', symbool: 'GER40.cash', richting: 'BUY', ordersoort: 'MARKET', omvang: 2, instap: 24102.0, stop: 24019.5, doel: 24290.0, risico_usd: 165, toegestaan: true, code: 'RISK_CHECKS_PASS', reden: 'GER40.cash kopen toegestaan: risico $165,00 past binnen $300,00 per trade; ruimte tot de dagrem $300,00, tot de totaalrem $800,00.' })],
    '10 10': [aanvraag({ id: 'k3-1210-us500-limiet', tijd: z('10 10:05:11'), actie: 'PLACE', symbool: 'US500.cash', richting: 'BUY', ordersoort: 'LIMIT', omvang: 2, instap: 6868.0, stop: 6802.0, doel: 6990.0, risico_usd: 132, toegestaan: true, code: 'RISK_CHECKS_PASS', reden: 'US500.cash kooplimiet toegestaan: risico $132,00 past binnen $300,00 per trade; ruimte tot de dagrem $300,00.' })],
    '10 15': [aanvraag({ id: 'k3-1210-us100-verkoop', tijd: z('10 15:06:40'), actie: 'PLACE', symbool: 'US100.cash', richting: 'SELL', ordersoort: 'MARKET', omvang: 1, instap: 25310.0, stop: 25460.0, doel: 25010.0, risico_usd: 150, toegestaan: false, code: 'QUOTE_STALE', reden: 'US100.cash verkopen geweigerd: de koers is 94 s oud, maximaal 30 s toegestaan. Aanvraag niet verzonden.' })],
    '11 08': [aanvraag({ id: 'k3-1211-ger40-koop', tijd: z('11 08:07:10'), actie: 'PLACE', symbool: 'GER40.cash', richting: 'BUY', ordersoort: 'MARKET', omvang: 2, instap: 24318.5, stop: 24228.5, doel: 24520.0, risico_usd: 180, toegestaan: true, code: 'RISK_CHECKS_PASS', reden: 'GER40.cash kopen toegestaan: risico $180,00 past binnen $300,00 per trade; ruimte tot de dagrem daarna $120,00.' })],
    '11 10': [aanvraag({ id: 'k3-1211-us500-koop', tijd: z('11 10:04:11'), actie: 'PLACE', symbool: 'US500.cash', richting: 'BUY', ordersoort: 'MARKET', omvang: 2, instap: 6921.0, stop: 6846.0, doel: 7060.0, risico_usd: 150, toegestaan: false, code: 'QUOTE_STALE', reden: 'US500.cash kopen geweigerd: de koers is 71 s oud, maximaal 30 s toegestaan. Aanvraag niet verzonden.' })],
    '11 12': [aanvraag({ id: 'k3-1211-us500-limiet', tijd: z('11 12:06:38'), actie: 'PLACE', symbool: 'US500.cash', richting: 'BUY', ordersoort: 'LIMIT', omvang: 2, instap: 6905.0, stop: 6830.0, doel: 7040.0, risico_usd: 150, toegestaan: true, code: 'RISK_CHECKS_PASS', reden: 'US500.cash kooplimiet toegestaan: risico $150,00 past binnen $300,00 per trade; samen met de open positie $330,00 tot alle stops, ruimte tot de dagrem $34,20.' })],
  };
  const beurten = [];
  const overgeslagen = [];
  for (const u of uren(VENSTER_VAN, NU)) {
    const uurUtc = Number(u.slice(11, 13));
    const sleutel = `${u.slice(8, 10)} ${u.slice(11, 13)}`;
    if (uurUtc < 7 || uurUtc > 20) { overgeslagen.push({ uur: u, reden_code: 'MARKT_DICHT', reden: 'Geen markt uit het universum open.' }); continue; }
    const start = plus(u, 2);
    const eind = plus(u, 480 + ((uurUtc * 37) % 140));
    const o = { model: 'gpt-6-luna', redeneerniveau: 'max', aanvragen: A[sleutel] ?? [] };
    if (A[sleutel]?.some((x) => x.toegestaan && x.actie === 'PLACE')) o.besluit = 'TRADE';
    if (sleutel === '10 19') { o.staat = 'onvolledig'; o.eindstatus = 'TIMEOUT'; o.besluit = null; }
    if (sleutel === '10 15') o.problemen = [probleem('Koers van US100.cash bij de broker', 'QUOTE_STALE: de koers was ouder dan de bewaker toestaat.', 'Verkooporder geweigerd; geen nieuwe poging in deze beurt.')];
    if (sleutel === '11 10') o.problemen = [probleem('Koers van US500.cash bij de broker', 'QUOTE_STALE: de koers was ouder dan de bewaker toestaat.', 'Kooplimiet geweigerd; twee uur later opnieuw aangevraagd met een verse koers.')];
    if (ms(eind) > ms(NU)) continue;
    const einde = sleutel === '10 19' ? plus(u, 1502) : sleutel === '11 12' ? z('11 12:09:14') : eind;
    beurten.push(beurt(id, start, einde, o));
  }
  const laatste = beurten[beurten.length - 1];
  const punten = [];
  const reeks = [['08 00', 10000], ['09 09', 10000], ['09 10', 10031.4], ['09 11', 10068.2], ['09 12', 10121.7], ['09 13', 10164.3], ['09 14', 10203.5], ['09 15', 10219.9], ['10 10', 10219.9], ['10 11', 10241.6], ['10 12', 10305.1], ['10 13', 10338.8], ['10 14', 10348.3], ['11 08', 10348.3], ['11 09', 10361.0], ['11 10', 10339.4], ['11 11', 10377.9], ['11 12', 10398.1]];
  let vorige = 10000; let ri = 0;
  for (const u of uren(VENSTER_VAN, NU)) {
    const sleutel = `${u.slice(8, 10)} ${u.slice(11, 13)}`;
    while (ri < reeks.length && reeks[ri][0] <= sleutel) { vorige = reeks[ri][1]; ri += 1; }
    punten.push({ t: u, vermogen: vorige });
  }
  punten.push({ t: plus(NU, -25), vermogen: 10412.5 });
  return {
    id, naam: 'Challenge 2', soort: 'challenge', volgorde: 2,
    instellingen: b('instellingen', {
      fase: 'CHALLENGE_PHASE_1', startsaldo_usd: 10000, doel_usd: 1000, min_handelsdagen: 4, dag_tijdzone: 'Europe/Prague',
      model: 'gpt-6-luna', redeneerniveau: 'max', live: true, bewaker_backend: 'surgical', gewijzigd_op: z('08 07:30:00'),
    }, 14),
    klok: b('klok', { aan: true, volgende_beurt: z('11 13:00:00'), laatste_start: laatste.gestart_op, max_beurtduur_s: 1500 }, 5),
    noodstop: b('noodstop', { actief: false, sinds: null, reden: null }, 2),
    bewaker: b('bewaker', { actief: true, laatste_teken: plus(NU, -5), ...GRENZEN, doelslot_aan: true, doelslot_bereikt_op: null }, 5),
    rekening: b('rekening', { masker: '…417', valuta: 'USD', saldo: 10348.3, vermogen: 10412.5, dagstart_vermogen: 10348.3, dagstart_staat: 'bevestigd', risico_open_usd: 330, handelsdagen: 3 }, 7),
    markt: b('markt', { open: true, open_aantal: 6, totaal_aantal: 16, volgende_wissel: z('11 14:30:00'), volgende_wissel_soort: 'opent' }, 35),
    posities: b('posities', {
      posities: [{ id_masker: '…4417', symbool: 'GER40.cash', richting: 'BUY', omvang: 2, eenheid: 'contracten', decimalen: 1, instap: 24318.5, stop: 24228.5, doel: 24520.0, koers: 24350.6, open_resultaat_usd: 64.2, risico_tot_stop_usd: 180, geopend_op: z('11 08:07:12') }],
      orders: [{ id_masker: '…7120', symbool: 'US500.cash', richting: 'BUY', ordersoort: 'LIMIT', omvang: 2, eenheid: 'contracten', decimalen: 1, prijs: 6905.0, stop: 6830.0, doel: 7040.0, risico_usd: 150, geplaatst_op: z('11 12:06:40'), geldig_tot: z('11 15:00:00') }],
    }, 7),
    beurten: b('beurten', { beurten, overgeslagen }, 9),
    handelingen: b('handelingen', {
      handelingen: [
        { id: 'k3-h1', tijd: z('09 09:04:05'), soort: 'positie_geopend', symbool: 'GER40.cash', richting: 'BUY', omvang: 2, resultaat_usd: null, toelichting: null },
        { id: 'k3-h2', tijd: z('09 14:22:31'), soort: 'positie_gesloten', symbool: 'GER40.cash', richting: 'BUY', omvang: 2, resultaat_usd: 219.9, toelichting: 'Koersdoel geraakt.' },
        { id: 'k3-h3', tijd: z('10 10:05:14'), soort: 'limiet_geplaatst', symbool: 'US500.cash', richting: 'BUY', omvang: 2, resultaat_usd: null, toelichting: 'Geldig tot 15:00 UTC.' },
        { id: 'k3-h4', tijd: z('10 10:41:50'), soort: 'positie_geopend', symbool: 'US500.cash', richting: 'BUY', omvang: 2, resultaat_usd: null, toelichting: 'Limiet gevuld.' },
        { id: 'k3-h5', tijd: z('10 13:37:08'), soort: 'positie_gesloten', symbool: 'US500.cash', richting: 'BUY', omvang: 2, resultaat_usd: 128.4, toelichting: 'Gesloten door de trader vóór de cijfers.' },
        { id: 'k3-h6', tijd: z('11 08:07:12'), soort: 'positie_geopend', symbool: 'GER40.cash', richting: 'BUY', omvang: 2, resultaat_usd: null, toelichting: null },
        { id: 'k3-h7', tijd: z('11 12:06:40'), soort: 'limiet_geplaatst', symbool: 'US500.cash', richting: 'BUY', omvang: 2, resultaat_usd: null, toelichting: 'Geldig tot 15:00 UTC.' },
      ],
    }, 22),
    vermogensreeks: b('vermogensreeks', {
      punten,
      dagstarten: [['08', 10000], ['09', 10000], ['10', 10219.9], ['11', 10348.3]].map(([d, v]) => ({ dag: `2026-12-${d}`, begint_op: z(`${pad2(Number(d) - 1)} 23:00:00`), vermogen: v })),
    }, 25),
    live: b('live', null, 2),
    besluit: b('besluit', {
      beurt_id: laatste.id, vastgelegd_op: z('11 12:08:31'), actie: 'TRADE',
      reden: 'GER40-long blijft staan: de stop ligt onder het ochtenddal en de trend op H1 en H4 is intact. Kooplimiet op US500 onder de slotkoers van gisteren geplaatst, geldig tot 16:00 Nederlandse tijd. Geen marktorder vóór de opening van Wall Street om 15:30: de koers van US500 was vanochtend te oud voor de bewaker.',
      horizon: 'Tot de beurt van 16:00; de limiet vervalt dan.',
      kandidaten: [
        { symbool: 'GER40.cash', blijft: true, reden: 'Bestaande long aanhouden: H1 EMA20 boven EMA50, stop ongewijzigd, koersdoel ongewijzigd.' },
        { symbool: 'US500.cash', blijft: true, reden: 'Kooplimiet bij terugval naar steun; risico $150,00 tot de stop.' },
        { symbool: 'US100.cash', blijft: false, reden: 'Volgt US500 te nauw: dubbel risico op dezelfde beweging.' },
        { symbool: 'UK100.cash', blijft: false, reden: 'Zijwaarts op H4, ADX onder 15: geen trend om te volgen.' },
        { symbool: 'NVDA', blijft: false, reden: 'Markt dicht tot 15:30; geen gedateerd artikel van vandaag gevonden.' },
        { symbool: 'FRA40.cash', blijft: false, reden: 'Beweegt gelijk op met GER40; geen tweede positie in dezelfde richting.' },
      ],
      belemmeringen: [],
    }, 9),
    strategie: b('strategie', {
      universum: {
        klassen: ['aandelen', 'indices'],
        symbolen: ['GER40.cash', 'US500.cash', 'US100.cash', 'US30.cash', 'UK100.cash', 'FRA40.cash', 'EU50.cash', 'JP225.cash', 'AAPL', 'MSFT', 'NVDA', 'AMZN', 'GOOGL', 'META', 'TSLA', 'ASML'],
      },
      instructie: {
        versie: 'TR2m-k3', datum: z('08 07:30:00'), sha256: '7c1f0e5a93b2d4486a0f2c9d5e8b7a61f3d2c4b5a6978877665544332211f0e9',
        kernregels: [
          'Alleen aandelen en indices; geen forex, grondstoffen of crypto.',
          'Nieuwe posities en wachtende orders vragen in dezelfde run een gelezen kalender, een gedateerd volledig marktartikel en per kandidaat een gedateerd volledig artikel of concrete zoekuitkomst dat niets recents is gevonden.',
          'Geen nieuwe positie in een aandeel binnen de horizon van zijn kwartaalcijfers.',
          'Een koersdoel is verplicht bij elke nieuwe order.',
          'De bewaker en de broker handhaven hun grenzen; de trader neemt geen risicoruimte aan die niet bevestigd is.',
        ],
      },
      geldig_sinds: z('08 07:30:00'),
      geschiedenis: [
        { tijd: z('08 07:30:00'), onderdeel: 'live', van: 'uit', naar: 'aan' },
        { tijd: z('08 07:30:00'), onderdeel: 'instructie', van: null, naar: 'TR2m-k3' },
      ],
    }, 44),
  };
}

// ---------------------------------------------------------------- demokamer

const DEMO_KANDIDATEN = [
  ['USDMXN', false, 'H1-momentum draait terug en de koers noteert onder de psychologische zone; daggrafiek al opgelopen.'],
  ['USDZAR', false, 'H1-momentum draait terug na de Fed-rally; geen nette instap boven de laatste top.'],
  ['USDSEK', false, 'H1-momentum draait terug; H4 nog stijgend maar te ver van het gemiddelde.'],
  ['USDPLN', false, 'H1-momentum draait terug; daggrafiek opgelopen zonder terugval.'],
  ['USDNOK', false, 'H1 ADX te laag voor een trend; sterkere Noorse kerninflatie steunt de NOK en botst met een USD/NOK-long.'],
  ['USDILS', false, 'Regeringsstemming vandaag maakt de richting onzeker; geen positie vóór de uitslag.'],
  ['USDSGD', false, 'Geen recent nieuws gevonden; beweging te klein voor het risico.'],
  ['USDHKD', false, 'Gekoppelde munt binnen de band; geen handelbare beweging.'],
  ['USDCZK', false, 'Geen recent nieuws gevonden; volgt EUR/USD zonder eigen aanleiding.'],
  ['DXY.cash', true, 'Brede USD-rally na de Fed zichtbaar; alleen volgen, geen order vóór de sprekers van vanmiddag.'],
  ['EURUSD', false, 'Dicht bij steun van gisteren; wacht op de reactie op de Amerikaanse cijfers.'],
  ['GBPUSD', false, 'Zelfde USD-beweging als EUR/USD; geen tweede positie op hetzelfde thema.'],
  ['USDJPY', false, 'Interventierisico boven het recente hoog; stop zou te wijd moeten.'],
  ['XAUUSD', false, 'Reageert tegengesteld op de USD-rally; geen bevestiging op H4.'],
].map(([symbool, blijft, reden]) => ({ symbool, blijft, reden }));

const DEMO_BESLUIT = {
  actie: 'WAIT',
  reden: 'De brede USD-rally na de Fed is zichtbaar, maar er is nu geen nette entry: het H1-momentum draait terug op USD/MXN, USD/ZAR, USD/SEK en USD/PLN, de daggrafieken zijn opgelopen en de H1 ADX op USD/NOK is te laag. De sterkere Noorse kerninflatie steunt bovendien de NOK en conflicteert met een USD/NOK-long. De eerstvolgende USD-sprekers zijn vanmiddag. Kalender gelezen; rekening leeg, geen posities of orders.',
  horizon: 'Tot de beurt van 14:00.',
  kandidaten: DEMO_KANDIDATEN,
  belemmeringen: [],
};

function demoStappen() {
  stapNr = 0;
  const s = [];
  s.push(stap(z('11 12:00:03'), 1, 'beurt', { tekst: 'Beurt gestart door de uurklok.' }));
  s.push(stap(z('11 12:11:02'), 1, 'memory_read', { soort: 'plan' }));
  s.push(stap(z('11 12:11:03'), 1, 'memory_read', { soort: 'les' }));
  s.push(stap(z('11 12:11:05'), 3, 'account', {}));
  s.push(stap(z('11 12:11:09'), 4, 'calendar', {
    kalender: [
      { tijd: z('11 13:30:00'), valuta: 'USD', titel: 'Producentenprijzen (PPI), november', belang: 'hoog' },
      { tijd: z('11 15:00:00'), valuta: 'USD', titel: 'Consumentenvertrouwen Michigan, voorlopig', belang: 'midden' },
      { tijd: z('11 16:30:00'), valuta: 'USD', titel: 'Toespraak Fed-bestuurder', belang: 'midden' },
      { tijd: z('11 07:00:00'), valuta: 'NOK', titel: 'Kerninflatie Noorwegen, november', belang: 'hoog' },
    ],
  }));
  s.push(stap(z('11 12:12:01'), 5, 'news', {
    groep: 'primary',
    koppen: [
      { titel: 'Fed houdt rente gelijk en wijst op geduld', bron: 'Federal Reserve', tijd: z('09 19:00:00'), url: 'https://www.federalreserve.gov/newsevents/pressreleases/monetary20261209a.htm' },
      { titel: 'Norges Bank: kerninflatie hoger dan verwacht', bron: 'Norges Bank', tijd: z('11 07:05:00'), url: null },
    ],
  }));
  s.push(stap(z('11 12:12:08'), 6, 'news', {
    groep: 'market',
    koppen: [
      { titel: 'Forex Today: dollar houdt winst vast na de Fed', bron: 'FXStreet', tijd: z('11 06:40:00'), url: null },
      { titel: 'Mexicaanse peso zakt terug na rally', bron: 'FXStreet', tijd: z('11 09:15:00'), url: null },
      { titel: 'Rand onder druk door sterkere dollar', bron: 'MarketWatch', tijd: z('11 08:30:00'), url: null },
    ],
  }));
  const zoek = [
    'FXStreet December 11 2026 Forex Today dollar', 'site:federalreserve.gov December 2026 FOMC statement', 'MarketWatch Dec. 11, 2026 stocks dollar',
    'Norges Bank core inflation November 2026', 'USD/MXN outlook Banxico December 2026', 'USD/ZAR rand news December 11 2026',
    'USD/SEK Riksbank December 2026', 'USD/PLN NBP rate decision December 2026', 'gold dollar Fed reaction December 2026', 'Japan intervention yen December 2026',
  ];
  zoek.forEach((q, i) => s.push(stap(plus(z('11 12:12:20'), i * 3), 2, 'browser', { zoekopdracht: q, resultaten: [{ titel: `Zoekresultaten voor: ${q}`, url: null }] })));
  const artikelen = [
    ['Forex Today: dollar houdt winst vast na de Fed', 'FXStreet', '11 06:40:00', true],
    ['Federal Reserve issues FOMC statement', 'Federal Reserve', '09 19:00:00', true],
    ['Norway core inflation beats forecasts in November', 'Reuters', '11 07:20:00', true],
    ['Banxico seen cutting again as peso retreats', 'Reuters', '11 10:02:00', true],
    ['Rand slips as dollar extends post-Fed gains', 'MarketWatch', '11 08:30:00', true],
    ['Riksbank minutes: no hurry to move', 'Riksbank', '10 08:30:00', true],
    ['Poland holds rates, signals pause', 'NBP', '09 14:00:00', true],
    ['Gold steadies after two-day slide', 'FXStreet', '11 09:45:00', true],
    ['Yen watchers eye intervention line', 'Nikkei Asia', '11 03:10:00', false],
    ['Week ahead: speakers after the Fed', 'MarketWatch', '10 21:00:00', true],
  ];
  artikelen.forEach(([titel, bron, tijd, volledig], i) => s.push(stap(plus(z('11 12:13:02'), i * 5), 4, 'browser', { artikel: { titel, bron, url: null, gepubliceerd_op: z(tijd), volledig } })));
  ['Singapore dollar SGD latest news December 11 2026', 'Hong Kong dollar HKD latest news December 11 2026', 'Czech koruna CZK latest news December 11 2026']
    .forEach((q, i) => s.push(stap(plus(z('11 12:14:05'), i * 16), 12, 'web_search', { zoekopdracht: q, resultaten: [] })));
  const IND = ['EMA20', 'EMA50', 'RSI14', 'ADX14', 'MACD'];
  let t = z('11 12:15:15');
  for (const sym of ['USDMXN', 'USDZAR', 'USDSEK', 'USDNOK', 'DXY.cash']) {
    for (const p of ['H1', 'H4', 'D1']) { s.push(stap(t, 2, 'indicator', { symbolen: [sym], periodes: [p], indicatoren: IND })); t = plus(t, 0.3); }
  }
  s.push(stap(z('11 12:15:31'), 1, 'bars', { symbolen: ['USDZAR'], periodes: ['H1'] }));
  s.push(stap(z('11 12:15:55'), 2, 'web_search', { zoekopdracht: 'Mexican peso latest exchange rate news Dec 11 2026 Banxico', resultaten: [{ titel: 'Banxico seen cutting again as peso retreats', url: null }] }));
  s.push(stap(z('11 12:16:12'), 3, 'web_search', { zoekopdracht: 'Israeli shekel ILS news December 11 2026 USD ILS currency impact government vote', resultaten: [{ titel: 'Shekel volatile ahead of coalition vote', url: null }] }));
  t = z('11 12:17:04');
  for (const sym of ['USDPLN', 'USDILS']) {
    for (const p of ['H1', 'H4', 'D1']) { s.push(stap(t, 2, 'indicator', { symbolen: [sym], periodes: [p], indicatoren: IND })); t = plus(t, 0.4); }
  }
  return s;
}

function demo() {
  const id = 'demo';
  const b = (naam, waarden, oud) => blok(`${id}.${naam}`, waarden, oud);
  // De echte beurten van de demokamer uit de leeskopie (9–11 december), tijden in UTC.
  const A = {
    '09 07': [aanvraag({ id: 'tr1-6ac7db99-gbpaud-limit', tijd: z('09 07:24:10'), actie: 'PLACE', symbool: 'GBPAUD', richting: 'BUY', ordersoort: 'LIMIT', omvang: 30000, instap: 2.0412, stop: 2.0372, doel: 2.0502, risico_usd: 79.6, toegestaan: true, code: 'RISK_CHECKS_PASS', reden: 'GBPAUD kooplimiet 30.000 toegestaan: risico $79,60 past binnen $300,00 per trade; ruimte tot de dagrem $298,04.' })],
    '09 10': [aanvraag({ id: 'tr1-7aa26aa4-audnzd-limit', tijd: z('09 10:03:02'), actie: 'PLACE', symbool: 'AUDNZD', richting: 'SELL', ordersoort: 'LIMIT', omvang: 20000, instap: 1.1068, stop: 1.1103, doel: 1.0998, risico_usd: 40.3, toegestaan: true, code: 'RISK_CHECKS_PASS', reden: 'AUDNZD verkooplimiet 20.000 toegestaan: risico $40,30 past binnen $300,00 per trade.' })],
    '09 12': [aanvraag({ id: 'tr1-878fc5b9-audnzd-cancel', tijd: z('09 12:02:15'), actie: 'CANCEL', symbool: 'AUDNZD', toegestaan: true, code: 'CANCEL_BOUND_PENDING_ORDER', reden: 'Intrekken van de wachtende AUDNZD-order toegestaan: de order hoort bij deze rekening en verkleint het risico.' })],
    '09 13': [aanvraag({ id: 'tr1-878fc5b9-gbpaud-limit', tijd: z('09 13:04:08'), actie: 'PLACE', symbool: 'GBPAUD', richting: 'BUY', ordersoort: 'LIMIT', omvang: 20000, instap: 2.0431, stop: 2.0386, doel: 2.0521, risico_usd: 59.7, toegestaan: true, code: 'RISK_CHECKS_PASS', reden: 'GBPAUD kooplimiet 20.000 toegestaan: risico $59,70 past binnen $300,00 per trade.' })],
    '09 20': [
      aanvraag({ id: 'tr1-dd8d644f-gbpaud-cancel-expired', tijd: z('09 20:01:12'), actie: 'CANCEL', symbool: 'GBPAUD', toegestaan: false, code: 'UNSUPPORTED_MANAGEMENT_FIELD', reden: 'Intrekken geweigerd: het veld "symbol" wordt bij een beheeraanvraag niet ondersteund. Aanvraag niet verzonden.' }),
      aanvraag({ id: 'tr1-dd8d644f-cancel-2', tijd: z('09 20:01:40'), actie: 'CANCEL', toegestaan: false, code: 'RESOURCE_NOT_IN_BOUND_ACCOUNT', reden: 'Intrekken geweigerd: deze order hoort niet (meer) bij de gekoppelde rekening; de order was om 17:45 UTC al vervallen. Aanvraag niet verzonden.' }),
      aanvraag({ id: 'tr1-dd8d644f-close', tijd: z('09 20:02:58'), actie: 'CLOSE', symbool: 'GBPAUD', toegestaan: true, code: 'CLOSE_BOUND_POSITION', reden: 'Sluiten van de GBPAUD-positie toegestaan: sluiten verkleint het risico en hoort bij deze rekening.' }),
    ],
  };
  const ECHT = {
    '09 07': ['COMPLETE', 'TRADE', 20 * 60], '09 08': ['COMPLETE', 'MANAGE'], '09 09': ['COMPLETE', 'MANAGE'], '09 10': ['COMPLETE', 'TRADE'], '09 11': ['INCOMPLETE', null],
    '09 12': ['COMPLETE', 'MANAGE'], '09 13': ['COMPLETE', 'TRADE'], '09 14': ['COMPLETE', 'MANAGE'], '09 20': ['COMPLETE', 'MANAGE'],
    '10 06': ['KILLED', 'WAIT'], '11 10': ['ERROR', 'WAIT'], '11 11': ['INCOMPLETE', 'WAIT'],
  };
  const PROBLEMEN = {
    '09 20': [probleem('Vervallen GBPAUD-order intrekken', 'UNSUPPORTED_MANAGEMENT_FIELD, daarna RESOURCE_NOT_IN_BOUND_ACCOUNT.', 'De order bleek al vervallen. De positie is daarna gewoon gesloten.')],
    '11 11': [probleem('Indicatorscan over het universum (H1, H4, D1)', 'Onvolledig: 9 van 28 rijen ontbreken.', 'Geen conclusie getrokken uit de ontbrekende rijen; geen order.', ['dagboek'])],
  };
  const GEEN = new Set(['09 00', '09 01', '09 02', '09 03', '09 04', '09 05', '09 06', '09 15', '09 16', '09 17', '09 18', '09 19', '11 09']);
  const beurten = [];
  for (const u of uren(z('08 23:00:00'), z('11 12:00:00'))) {
    const sleutel = `${u.slice(8, 10)} ${u.slice(11, 13)}`;
    if (GEEN.has(sleutel)) continue;
    const [eindstatus, besluit, vertraging] = ECHT[sleutel] ?? ['COMPLETE', 'WAIT'];
    const start = plus(u, (vertraging ?? 0) + 1 + (Number(u.slice(11, 13)) % 5));
    const duur = eindstatus === 'KILLED' ? 372 : eindstatus === 'COMPLETE' ? 470 + ((Number(u.slice(11, 13)) * 53) % 160) : 905;
    beurten.push(beurt(id, start, plus(start, duur), { staat: eindstatus === 'COMPLETE' ? 'klaar' : 'onvolledig', eindstatus, besluit, aanvragen: A[sleutel] ?? [], problemen: PROBLEMEN[sleutel] }));
    if (sleutel === '10 06') beurten.push(beurt(id, z('10 06:06:24'), z('10 06:15:02'), {}));
  }
  const vorigeBeurt = beurten.at(-1); // de onvolledige beurt van 12:00 Nederlandse tijd
  beurten.push(beurt(id, z('11 12:00:03'), null, { besluit: null }));
  const stappen = demoStappen();
  stapNr += 1;
  const bezig = { nr: stapNr, tijd: z('11 12:18:05'), klaar_op: null, gereedschap: 'record_decision', staat: 'bezig', fout: null, details: {} };

  const reeks = [['08 00', 10000], ['08 17', 9998.04], ['09 14', 9998.04], ['09 15', 10004.4], ['09 16', 10012.9], ['09 17', 10009.2], ['09 18', 10021.5], ['09 19', 10033.6], ['09 20', 10036.1], ['09 21', 10038.82]];
  const punten = []; let vorige = 10000; let ri = 0;
  for (const u of uren(VENSTER_VAN, NU)) {
    const sleutel = `${u.slice(8, 10)} ${u.slice(11, 13)}`;
    while (ri < reeks.length && reeks[ri][0] <= sleutel) { vorige = reeks[ri][1]; ri += 1; }
    punten.push({ t: u, vermogen: vorige });
  }
  punten.push({ t: plus(NU, -31), vermogen: 10038.82 });

  const kamer = {
    id, naam: 'Demokamer', soort: 'demo', volgorde: 3,
    instellingen: b('instellingen', {
      fase: 'FREE_TRIAL_PHASE_1', startsaldo_usd: 10000, doel_usd: 1000, min_handelsdagen: 4, dag_tijdzone: 'Europe/Prague',
      model: 'gpt-6.1-sol', redeneerniveau: 'xhigh', live: true, bewaker_backend: 'surgical', gewijzigd_op: z('08 15:40:00'),
    }, 10),
    klok: b('klok', { aan: true, volgende_beurt: z('11 13:00:00'), laatste_start: z('11 12:00:03'), max_beurtduur_s: 1500 }, 4),
    noodstop: b('noodstop', { actief: false, sinds: null, reden: null }, 2),
    bewaker: b('bewaker', { actief: true, laatste_teken: plus(NU, -3), ...GRENZEN, doelslot_aan: true, doelslot_bereikt_op: null }, 3),
    rekening: b('rekening', { masker: '…903', valuta: 'USD', saldo: 10038.82, vermogen: 10038.82, dagstart_vermogen: 10038.82, dagstart_staat: 'bevestigd', risico_open_usd: 0, handelsdagen: 2 }, 9),
    markt: b('markt', { open: true, open_aantal: 26, totaal_aantal: 28, volgende_wissel: z('11 22:00:00'), volgende_wissel_soort: 'sluit' }, 41),
    posities: b('posities', { posities: [], orders: [] }, 9),
    beurten: b('beurten', { beurten, overgeslagen: [] }, 6),
    handelingen: b('handelingen', {
      handelingen: [
        { id: 'd-h1', tijd: z('09 07:24:12'), soort: 'limiet_geplaatst', symbool: 'GBPAUD', richting: 'BUY', omvang: 30000, resultaat_usd: null, toelichting: 'Geldig tot 09:30 UTC.' },
        { id: 'd-h2', tijd: z('09 09:30:00'), soort: 'order_ingetrokken', symbool: 'GBPAUD', richting: 'BUY', omvang: 30000, resultaat_usd: null, toelichting: 'Vervallen om 09:30 UTC, niet gevuld.' },
        { id: 'd-h3', tijd: z('09 10:03:05'), soort: 'limiet_geplaatst', symbool: 'AUDNZD', richting: 'SELL', omvang: 20000, resultaat_usd: null, toelichting: null },
        { id: 'd-h4', tijd: z('09 12:02:18'), soort: 'order_ingetrokken', symbool: 'AUDNZD', richting: 'SELL', omvang: 20000, resultaat_usd: null, toelichting: 'Ingetrokken: doelzone bereikt vóór vulling.' },
        { id: 'd-h5', tijd: z('09 13:04:11'), soort: 'limiet_geplaatst', symbool: 'GBPAUD', richting: 'BUY', omvang: 20000, resultaat_usd: null, toelichting: 'Geldig tot 17:45 UTC.' },
        { id: 'd-h6', tijd: z('09 14:20:44'), soort: 'positie_geopend', symbool: 'GBPAUD', richting: 'BUY', omvang: 20000, resultaat_usd: null, toelichting: 'Limiet gevuld.' },
        { id: 'd-h7', tijd: z('09 20:03:01'), soort: 'positie_gesloten', symbool: 'GBPAUD', richting: 'BUY', omvang: 20000, resultaat_usd: 40.78, toelichting: 'Gesloten door de trader.' },
      ],
    }, 18),
    vermogensreeks: b('vermogensreeks', {
      punten,
      dagstarten: [['08', 10000], ['09', 9998.04], ['10', 10038.82], ['11', 10038.82]].map(([d, v]) => ({ dag: `2026-12-${d}`, begint_op: z(`${pad2(Number(d) - 1)} 23:00:00`), vermogen: v })),
    }, 31),
    live: b('live', { beurt_id: 'hourly-20261211T120003Z', gestart_op: z('11 12:00:03'), model: 'gpt-6.1-sol', redeneerniveau: 'xhigh', stappen: [...stappen, bezig], technische_problemen: null }, 1),
    besluit: b('besluit', {
      beurt_id: vorigeBeurt.id, vastgelegd_op: z('11 11:14:36'), actie: 'WAIT',
      reden: 'Geen order: een deel van de brokerkoersen was verouderd en de TA-scan was onvolledig. Kalender gelezen; geen nieuwe positie vóór de Amerikaanse producentenprijzen van 14:30.',
      horizon: 'Tot de beurt van 13:00.',
      kandidaten: [
        { symbool: 'USDMXN', blijft: true, reden: 'Sterkste USD-beweging na de Fed; volgende beurt opnieuw bekijken met verse koersen.' },
        { symbool: 'USDZAR', blijft: true, reden: 'Trend intact op H4; wacht op verse koers.' },
        { symbool: 'EURUSD', blijft: false, reden: 'Koers verouderd bij de broker; geen instap te onderbouwen.' },
      ],
      belemmeringen: [{ gereedschap: 'indicator_scan', doel: 'H1/H4/D1 over het universum', fout: 'Onvolledig: 9 van 28 rijen ontbreken', vervolg: 'Geen conclusie getrokken uit de ontbrekende rijen.' }],
    }, 6),
    strategie: b('strategie', {
      universum: {
        klassen: ['forex', 'indices', 'grondstoffen', 'crypto'],
        symbolen: ['EURUSD', 'GBPUSD', 'USDJPY', 'AUDUSD', 'NZDUSD', 'USDCAD', 'USDCHF', 'GBPAUD', 'AUDNZD', 'EURJPY', 'EURGBP', 'USDMXN', 'USDZAR', 'USDSEK', 'USDNOK', 'USDPLN', 'USDILS', 'USDSGD', 'USDHKD', 'USDCZK', 'XAUUSD', 'USOIL.cash', 'US500.cash', 'US100.cash', 'GER40.cash', 'UK100.cash', 'DXY.cash', 'BTCUSD'],
      },
      instructie: {
        versie: 'TR2m', datum: z('10 16:20:00'), sha256: '1885ccd2e52be6361cc6bf307ffc7dc548d74f3f72a199c571d7623c405fd220',
        kernregels: [
          'Nieuwe posities en wachtende orders vragen in dezelfde run een gelezen kalender, een gedateerd volledig marktartikel en per kandidaat een gedateerd volledig artikel of concrete zoekuitkomst dat niets recents is gevonden.',
          'Analyse en risicobeperkend beheer vragen geen nieuwscontrole.',
          'Een koersdoel is verplicht bij elke nieuwe order.',
          'Een onzekere entry gebruikt de native reconcile op de oorspronkelijke ID en wordt niet opnieuw verzonden.',
          'De bewaker en de broker handhaven hun grenzen; de trader neemt geen risicoruimte aan die niet bevestigd is.',
        ],
      },
      geldig_sinds: z('10 16:20:00'),
      geschiedenis: [
        { tijd: z('10 16:20:00'), onderdeel: 'instructie', van: 'TR2l', naar: 'TR2m' },
        { tijd: z('08 15:40:00'), onderdeel: 'model', van: null, naar: 'gpt-6.1-sol' },
      ],
    }, 52),
  };
  return { kamer, stappen, bezig, vorigeBeurt };
}

// ---------------------------------------------------------------- bovenbalk

function bovenbalk() {
  const m = (id, naam, kamer, staat, extra = {}) => ({
    id, naam, kamer, staat, sinds: extra.sinds ?? z('08 07:00:00'), laatste_controle: plus(NU, -(extra.oud ?? 20)),
    reactietijd_ms: extra.ms ?? null, bericht: extra.bericht ?? null,
  });
  return {
    kuma: blok('kuma', {
      monitors: [
        m('1', 'Kamer 1 · uurklok', 'kamer1', 'onderhoud', { sinds: z('11 11:00:10'), bericht: 'Gepauzeerd: de klok staat uit.' }),
        m('2', 'Kamer 1 · bewaker', 'kamer1', 'op', { ms: 41 }),
        m('3', 'Kamer 3 · uurklok', 'kamer3', 'op', { ms: 12 }),
        m('4', 'Kamer 3 · bewaker', 'kamer3', 'op', { ms: 38 }),
        m('5', 'Demo · uurklok', 'demo', 'op', { ms: 11 }),
        m('6', 'Demo · bewaker', 'demo', 'op', { ms: 44 }),
        m('7', 'Broker-verbinding', null, 'op', { ms: 182 }),
        m('8', 'Marktdata', null, 'op', { ms: 96 }),
        m('9', 'Nieuwsbronnen', null, 'op', { ms: 310 }),
        m('10', 'Observer (minuutlogs)', null, 'wacht', { sinds: z('11 12:16:40'), ms: 2400, bericht: 'Trage reactie: 2.400 ms. Nieuwe poging 1 van 3.' }),
        m('11', 'Cloudflare-tunnel', null, 'op', { ms: 27 }),
        m('12', 'Schijfruimte', null, 'op', { bericht: '61% vrij' }),
      ],
    }, 14),
    tests: blok('tests', {
      tests: [
        { id: 'tr2m-native', naam: 'TR2M native checks', kamer: 'kamer1', staat: 'loopt', gestart_op: z('11 12:02:00'), geeindigd_op: null, stap: 3, stappen_totaal: 7, bericht: 'Stap 3: reconcile op oorspronkelijke ID.' },
        { id: 'middernacht', naam: 'Middernachtbewijs', kamer: null, staat: 'geslaagd', gestart_op: z('10 23:00:30'), geeindigd_op: z('10 23:01:12'), stap: 3, stappen_totaal: 3, bericht: 'Dagbasis van alle kamers bevestigd.' },
        { id: 'rooktest-demo', naam: 'Bewaker-rooktest', kamer: 'demo', staat: 'geslaagd', gestart_op: z('11 05:00:00'), geeindigd_op: z('11 05:00:48'), stap: 5, stappen_totaal: 5, bericht: null },
      ],
    }, 7),
    meldingen: blok('meldingen', {
      meldingen: [
        { id: 'm-1211-120638', tijd: z('11 12:06:38'), kamer: 'kamer3', soort: 'toegestaan', code: 'RISK_CHECKS_PASS', tekst: 'US500.cash kooplimiet toegestaan: risico $150,00 past binnen $300,00 per trade; samen met de open positie $330,00 tot alle stops, ruimte tot de dagrem $34,20.' },
        { id: 'm-1211-110004', tijd: z('11 11:00:04'), kamer: 'kamer1', soort: 'noodstop', code: 'FOUNDER_FLAT', tekst: 'Noodstop aangezet voor kamer 1. Nieuwe aanvragen worden geweigerd tot de Founder de noodstop opheft.' },
        { id: 'm-1211-100411', tijd: z('11 10:04:11'), kamer: 'kamer3', soort: 'weigering', code: 'QUOTE_STALE', tekst: 'US500.cash kopen geweigerd: de koers is 71 s oud, maximaal 30 s toegestaan. Aanvraag niet verzonden.' },
        { id: 'm-1211-080710', tijd: z('11 08:07:10'), kamer: 'kamer3', soort: 'toegestaan', code: 'RISK_CHECKS_PASS', tekst: 'GER40.cash kopen toegestaan: risico $180,00 past binnen $300,00 per trade; ruimte tot de dagrem daarna $120,00.' },
        { id: 'm-1210-150640', tijd: z('10 15:06:40'), kamer: 'kamer3', soort: 'weigering', code: 'QUOTE_STALE', tekst: 'US100.cash verkopen geweigerd: de koers is 94 s oud, maximaal 30 s toegestaan. Aanvraag niet verzonden.' },
        { id: 'm-1209-200258', tijd: z('09 20:02:58'), kamer: 'demo', soort: 'toegestaan', code: 'CLOSE_BOUND_POSITION', tekst: 'Sluiten van de GBPAUD-positie toegestaan: sluiten verkleint het risico en hoort bij deze rekening.' },
        { id: 'm-1209-200140', tijd: z('09 20:01:40'), kamer: 'demo', soort: 'weigering', code: 'RESOURCE_NOT_IN_BOUND_ACCOUNT', tekst: 'Intrekken geweigerd: deze order hoort niet (meer) bij de gekoppelde rekening; de order was om 17:45 UTC al vervallen. Aanvraag niet verzonden.' },
        { id: 'm-1209-200112', tijd: z('09 20:01:12'), kamer: 'demo', soort: 'weigering', code: 'UNSUPPORTED_MANAGEMENT_FIELD', tekst: 'Intrekken geweigerd: het veld "symbol" wordt bij een beheeraanvraag niet ondersteund. Aanvraag niet verzonden.' },
      ],
    }, 3),
  };
}

// ---------------------------------------------------------------- beurtverslagen (voor terugkijken)

function verslag(kamer, b, stappen, samenvatting, gemeten = NU) {
  return { contract: '1.0.0', voorbeeld: true, kamer, bron: `${kamer}.beurten`, gemeten_op: gemeten, beurt: b, stappen, samenvatting };
}
function tel(stappen) {
  const t = {};
  for (const s of stappen) if (s.gereedschap !== 'beurt') t[s.gereedschap] = (t[s.gereedschap] ?? 0) + 1;
  return t;
}

function verslagKamer1(b) {
  stapNr = 0;
  const s = [
    stap(z('11 08:14:17'), 1, 'beurt', { tekst: 'Beurt handmatig gestart.' }),
    stap(z('11 08:14:40'), 1, 'memory_read', { soort: 'plan' }),
    stap(z('11 08:14:44'), 2, 'account', {}),
    stap(z('11 08:14:50'), 3, 'calendar', { kalender: [{ tijd: z('11 13:30:00'), valuta: 'USD', titel: 'Producentenprijzen (PPI), november', belang: 'hoog' }] }),
    stap(z('11 08:15:02'), 4, 'news', { groep: 'primary', koppen: [{ titel: 'Fed houdt rente gelijk en wijst op geduld', bron: 'Federal Reserve', tijd: z('09 19:00:00'), url: null }] }),
    stap(z('11 08:15:10'), 5, 'news', { groep: 'market', koppen: [{ titel: 'Forex Today: dollar houdt winst vast na de Fed', bron: 'FXStreet', tijd: z('11 06:40:00'), url: null }, { titel: 'Bitcoin zakt mee met aandelen', bron: 'CoinDesk', tijd: z('11 05:50:00'), url: null }] }),
    stap(z('11 08:15:30'), 9, 'news_read', { artikel: { titel: 'Forex Today: dollar houdt winst vast na de Fed', bron: 'FXStreet', url: null, gepubliceerd_op: z('11 06:40:00'), volledig: true } }),
    stap(z('11 08:15:42'), 3, 'overview', { tekst: 'Overzicht gaf 0 markten.' }),
    stap(z('11 08:15:50'), 6, 'indicator_scan', { periodes: ['H1', 'H4', 'D1'], tekst: 'Alle TA-scanrijen ontbreken.' }),
    stap(z('11 08:16:01'), 4, 'news', { groep: 'primary', koppen: [] }),
    stap(z('11 08:16:03'), 2, 'bars', { symbolen: ['EURUSD'], periodes: ['H1'] }, { staat: 'fout', fout: 'INVALID_INPUT' }),
    stap(z('11 08:16:20'), 8, 'web_search', { zoekopdracht: 'FXStreet December 11 2026 forex dollar stocks market news', resultaten: [] }),
    stap(z('11 08:16:40'), 10, 'news_read', { artikel: { titel: 'Bitcoin zakt mee met aandelen', bron: 'CoinDesk', url: null, gepubliceerd_op: z('11 05:50:00'), volledig: true } }),
    stap(z('11 08:16:55'), 9, 'news_read', { artikel: { titel: 'Stocks slip as traders weigh the Fed', bron: 'MarketWatch', url: 'https://www.marketwatch.com/markets', gepubliceerd_op: z('10 21:10:00'), volledig: true } }),
    stap(z('11 08:17:10'), 11, 'news_read', { artikel: { titel: 'Week ahead: speakers after the Fed', bron: 'MarketWatch', url: null, gepubliceerd_op: z('10 21:00:00'), volledig: true } }),
    stap(z('11 08:19:30'), 2, 'record_decision', { besluit: { actie: 'WAIT', reden: 'Nieuwe positie nu niet onderbouwbaar: het overzicht gaf 0 markten, alle TA-scanrijen ontbreken en EURUSD H1 bars gaf INVALID_INPUT.', horizon: null, kandidaten: [], belemmeringen: [{ gereedschap: 'snapshot', doel: 'initiële marktleesroute', fout: 'ValueError: lege instrumentenlijst', vervolg: 'Zelfde mislukte route niet opnieuw geprobeerd.' }] } }),
    stap(z('11 08:20:48'), 2, 'record_decision', { besluit: { actie: 'WAIT', reden: 'WAIT: overzicht 0 markten, volledige H1/H4/D1-TA-scan leeg, EURUSD H1 bars INVALID_INPUT. Rekening- en risicobasis van 10 december: actuele blootstelling en risicoruimte niet bevestigd.', horizon: null, kandidaten: [], belemmeringen: [] } }),
    stap(z('11 08:21:40'), 2, 'record_decision', { besluit: { actie: 'WAIT', reden: 'Aanvulling op het opgeslagen WAIT-besluit: letterlijke CNBC-bronblokkade met oorspronkelijke bron vastgelegd. Ongewijzigd geen trade wegens lege brokerdata.', horizon: null, kandidaten: [], belemmeringen: [{ gereedschap: 'browser', doel: 'CNBC', fout: 'Bron geblokkeerd bij registratie', vervolg: 'Oorspronkelijke bron-URL vastgelegd.' }] } }),
    stap(z('11 08:21:50'), 1, 'memory_write', { soort: 'plan' }),
    stap(z('11 08:21:53'), 1, 'memory_write', { soort: 'journal' }),
    stap(z('11 08:22:02'), 3, 'report_write', { tekst: 'Geen trade: brokerdata leeg, rekeningstand van gisteren. Kalender en marktnieuws gelezen.' }),
    stap(z('11 08:22:10'), 1, 'beurt', { tekst: 'Beurt afgerond.' }),
  ];
  return verslag('kamer1', b, s, { eindstatus: 'COMPLETE', besluit: 'WAIT', duur_s: 474, tellingen: tel(s), tekst: 'Geen trade: brokerdata leeg, rekeningstand van gisteren. Kalender en marktnieuws gelezen.' });
}

function verslagKamer3(b) {
  stapNr = 0;
  const s = [
    stap(z('11 12:00:02'), 1, 'beurt', { tekst: 'Beurt gestart door de uurklok.' }),
    stap(z('11 12:00:20'), 1, 'memory_read', { soort: 'plan' }),
    stap(z('11 12:00:24'), 2, 'account', {}),
    stap(z('11 12:00:31'), 3, 'calendar', { kalender: [{ tijd: z('11 13:30:00'), valuta: 'USD', titel: 'Producentenprijzen (PPI), november', belang: 'hoog' }, { tijd: z('11 14:30:00'), valuta: 'USD', titel: 'Opening Wall Street', belang: 'midden' }] }),
    stap(z('11 12:01:02'), 6, 'news', { groep: 'market', koppen: [{ titel: 'DAX hoger na sterke orders industrie', bron: 'Reuters', tijd: z('11 09:20:00'), url: null }, { titel: 'Futures Wall Street vlak vóór producentenprijzen', bron: 'MarketWatch', tijd: z('11 11:40:00'), url: null }] }),
    stap(z('11 12:01:30'), 12, 'news_read', { artikel: { titel: 'DAX hoger na sterke orders industrie', bron: 'Reuters', url: null, gepubliceerd_op: z('11 09:20:00'), volledig: true } }),
    stap(z('11 12:02:10'), 14, 'news_read', { artikel: { titel: 'Futures Wall Street vlak vóór producentenprijzen', bron: 'MarketWatch', url: null, gepubliceerd_op: z('11 11:40:00'), volledig: true } }),
    stap(z('11 12:03:01'), 4, 'overview', {}),
    stap(z('11 12:03:20'), 9, 'indicator_scan', { symbolen: ['GER40.cash', 'US500.cash', 'US100.cash', 'UK100.cash', 'FRA40.cash'], periodes: ['H1', 'H4', 'D1'], indicatoren: ['EMA20', 'EMA50', 'RSI14', 'ADX14'] }),
    stap(z('11 12:04:02'), 2, 'bars', { symbolen: ['US500.cash'], periodes: ['H1'] }),
    stap(z('11 12:04:30'), 8, 'web_search', { zoekopdracht: 'NVDA news December 11 2026', resultaten: [] }),
    stap(z('11 12:06:30'), 8, 'trade_request', { aanvraag: aanvraag({ id: 'k3-1211-us500-limiet', tijd: z('11 12:06:38'), actie: 'PLACE', symbool: 'US500.cash', richting: 'BUY', ordersoort: 'LIMIT', omvang: 2, instap: 6905.0, stop: 6830.0, doel: 7040.0, risico_usd: 150, toegestaan: true, code: 'RISK_CHECKS_PASS', reden: 'US500.cash kooplimiet toegestaan: risico $150,00 past binnen $300,00 per trade; samen met de open positie $330,00 tot alle stops, ruimte tot de dagrem $34,20.' }) }),
    stap(z('11 12:08:29'), 2, 'record_decision', { besluit: { actie: 'TRADE', reden: 'GER40-long blijft staan; kooplimiet op US500 geplaatst, geldig tot 16:00 Nederlandse tijd.', horizon: 'Tot de beurt van 16:00; de limiet vervalt dan.', kandidaten: [{ symbool: 'GER40.cash', blijft: true, reden: 'Bestaande long aanhouden.' }, { symbool: 'US500.cash', blijft: true, reden: 'Kooplimiet bij terugval naar steun.' }, { symbool: 'US100.cash', blijft: false, reden: 'Volgt US500 te nauw.' }], belemmeringen: [] } }),
    stap(z('11 12:08:50'), 1, 'memory_write', { soort: 'plan' }),
    stap(z('11 12:08:53'), 1, 'memory_write', { soort: 'journal' }),
    stap(z('11 12:09:02'), 3, 'report_write', { tekst: 'Kooplimiet US500 geplaatst en toegestaan; GER40-long aangehouden.' }),
    stap(z('11 12:09:13'), 1, 'beurt', { tekst: 'Beurt afgerond.' }),
  ];
  return verslag('kamer3', b, s, { eindstatus: 'COMPLETE', besluit: 'TRADE', duur_s: Math.round((ms(b.geeindigd_op) - ms(b.gestart_op)) / 1000), tellingen: tel(s), tekst: 'Kooplimiet US500 geplaatst en toegestaan; GER40-long aangehouden.' });
}

// ---------------------------------------------------------------- samenstellen en wegschrijven

const k1 = kamer1();
const k3 = kamer3();
const d = demo();
const momentopname = {
  contract: '1.0.0', voorbeeld: true, server_tijd: NU,
  verzamelaar: { versie: 'voorbeeld', gestart_op: z('11 06:00:00') },
  bronnen, bovenbalk: bovenbalk(), kamers: [k1, k3, d.kamer],
};

// De stroom: wat er na het openen "live" gebeurt. `na_s` = seconden na het begin.
const lopend = d.kamer.beurten.waarden.beurten.at(-1);
const klaarBesluit = { ...d.bezig, klaar_op: plus(NU, 6), staat: 'klaar', details: { besluit: DEMO_BESLUIT } };
stapNr = d.bezig.nr;
const mwPlan = stap(plus(NU, 11), 1, 'memory_write', { soort: 'plan' });
const mwJournal = stap(plus(NU, 15), 1, 'memory_write', { soort: 'journal' });
const SAMENVATTING = 'Geen trade: de USD-rally na de Fed is zichtbaar, maar het H1-momentum draait op de kandidaten terug. 14 kandidaten bekeken, kalender en 10 artikelen gelezen.';
const rapportBezig = stap(plus(NU, 20), null, 'report_write', {});
const rapportKlaar = { ...rapportBezig, klaar_op: plus(NU, 25), staat: 'klaar', details: { tekst: SAMENVATTING } };
const eindStap = stap(plus(NU, 31), 1, 'beurt', { tekst: 'Beurt afgerond.' });
const eindTijd = plus(NU, 32);
const klaarBeurt = { ...lopend, geeindigd_op: eindTijd, staat: 'klaar', eindstatus: 'COMPLETE', besluit: 'WAIT', technische_problemen: [] };
const naBeurten = { ...d.kamer.beurten, gemeten_op: eindTijd, gelezen_op: eindTijd, waarden: { ...d.kamer.beurten.waarden, beurten: [...d.kamer.beurten.waarden.beurten.slice(0, -1), klaarBeurt] } };
const naBesluit = { ...d.kamer.besluit, gemeten_op: eindTijd, gelezen_op: eindTijd, waarden: { beurt_id: lopend.id, vastgelegd_op: plus(NU, 6), ...DEMO_BESLUIT } };
const naLive = { ...d.kamer.live, gemeten_op: eindTijd, gelezen_op: eindTijd, waarden: null };
const st = (na_s, stp) => ({ na_s, soort: 'stap', data: { kamer: 'demo', beurt_id: lopend.id, stap: stp } });
const stroom = [
  st(6, klaarBesluit),
  st(11, { ...mwPlan, klaar_op: null, staat: 'bezig' }), st(12, mwPlan),
  st(15, { ...mwJournal, klaar_op: null, staat: 'bezig' }), st(16, mwJournal),
  st(20, rapportBezig),
  st(25, rapportKlaar),
  st(31, eindStap),
  { na_s: 32, soort: 'blok', data: { pad: 'kamers/demo/beurten', blok: naBeurten } },
  { na_s: 32, soort: 'blok', data: { pad: 'kamers/demo/besluit', blok: naBesluit } },
  { na_s: 32, soort: 'blok', data: { pad: 'kamers/demo/live', blok: naLive } },
];
// Daarna valt één Kuma-monitor kort uit en herstelt weer: zo is ook een melding te zien.
// Hartslag en 'vers'-berichten staan niet in dit bestand: die maakt de naspeler zelf (web/js/naspelen.js).
const kumaNa = (na_s, staat, bericht, reactietijd_ms) => {
  const t = plus(NU, na_s);
  const basis = momentopname.bovenbalk.kuma;
  const monitors = basis.waarden.monitors.map((m) => (m.id === '10' ? { ...m, staat, sinds: t, laatste_controle: t, reactietijd_ms, bericht } : { ...m, laatste_controle: t }));
  return { na_s, soort: 'blok', data: { pad: 'bovenbalk/kuma', blok: { ...basis, gemeten_op: t, gelezen_op: t, waarden: { monitors } } } };
};
stroom.push(kumaNa(50, 'neer', 'Geen antwoord na 3 pogingen.', null));
stroom.push(kumaNa(95, 'op', null, 140));

const demoVolledig = [...d.stappen, klaarBesluit, mwPlan, mwJournal, rapportKlaar, eindStap];
const verslagen = [
  verslag('demo', klaarBeurt, demoVolledig, { eindstatus: 'COMPLETE', besluit: 'WAIT', duur_s: 1949, tellingen: tel(demoVolledig), tekst: SAMENVATTING }, eindTijd),
  verslagKamer1(k1.beurten.waarden.beurten[0]),
  verslagKamer3(k3.beurten.waarden.beurten.at(-1)),
];
{
  // De onvolledige demobeurt van 12:00 Nederlandse tijd: stopte midden in de scan.
  const b = d.vorigeBeurt;
  stapNr = 0;
  const s = [
    stap(b.gestart_op, 1, 'beurt', { tekst: 'Beurt gestart door de uurklok.' }),
    stap(plus(b.gestart_op, 40), 1, 'memory_read', { soort: 'plan' }),
    stap(plus(b.gestart_op, 46), 3, 'account', {}),
    stap(plus(b.gestart_op, 55), 4, 'calendar', { kalender: [{ tijd: z('11 13:30:00'), valuta: 'USD', titel: 'Producentenprijzen (PPI), november', belang: 'hoog' }] }),
    stap(plus(b.gestart_op, 120), 30, 'indicator_scan', { periodes: ['H1', 'H4', 'D1'], tekst: 'Onvolledig: 9 van 28 rijen ontbreken.' }, { staat: 'fout', fout: 'Onvolledig: 9 van 28 rijen ontbreken' }),
    stap(plus(b.gestart_op, 850), 2, 'record_decision', { besluit: { actie: 'WAIT', reden: 'Geen order: een deel van de brokerkoersen was verouderd en de TA-scan was onvolledig.', horizon: 'Tot de beurt van 13:00.', kandidaten: [], belemmeringen: [] } }),
  ];
  verslagen.push(verslag('demo', b, s, { eindstatus: b.eindstatus, besluit: 'WAIT', duur_s: 905, tellingen: tel(s), tekst: null }));
}

if (!process.env.VOORBEELD_UIT) rmSync(UIT, { recursive: true, force: true }); // alleen de eigen map wordt eerst leeggemaakt
mkdirSync(UIT, { recursive: true });
const schrijf = (pad, inhoud) => { mkdirSync(dirname(join(UIT, pad)), { recursive: true }); writeFileSync(join(UIT, pad), JSON.stringify(inhoud, null, 1) + '\n'); };
schrijf('snapshot.json', momentopname);
schrijf('stroom.json', stroom);
for (const v of verslagen) schrijf(`beurten/${v.kamer}/${v.beurt.id}.json`, v);
console.log(`voorbeelddata geschreven: ${momentopname.kamers.length} kamers, ${stroom.length} stroomberichten, ${verslagen.length} beurtverslagen`);
