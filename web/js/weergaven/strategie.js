// Strategie: waarmee deze kamer handelt. Alles uit de echte instellingen van de kamer en de bewaker, niets ingetypt.

import { el } from '../dom.js';
import { aanraakbaar } from '../herkomst.js';
import { modelAfwijking } from '../afleiden.js';
import { bronregel, leegte, oudLabel, rij, sectie, w, wa } from '../delen.js';
import { dagTijd, faseNaam, klasseNaam, tijdOfDag, usd, MIN } from '../opmaak.js';

const ONDERDEEL = { model: 'Model', redeneerniveau: 'Redeneerniveau', bewaker: 'Bewaker', instructie: 'Instructie', noodstop: 'Noodstop', fase: 'Fase', universum: 'Universum', klok: 'Uurklok', live: 'Live' };
const bedrag = (x) => (x == null ? null : usd(x, 0));
const grens = (x) => (x == null ? null : `${MIN}${usd(x, 0)}`);

export function teken(ctx) {
  const s = ctx.lees('strategie');
  const afwijking = modelAfwijking(ctx.lees);
  const delen = [oudLabel(ctx, 'instellingen', 'bewaker', 'strategie')];

  delen.push(sectie('Model',
    rij('Model', w(ctx, 'instellingen', 'Ingesteld model', (i) => i.model)),
    rij('Redeneerniveau', w(ctx, 'instellingen', 'Ingesteld redeneerniveau', (i) => i.redeneerniveau)),
    rij('Instellingen gewijzigd', w(ctx, 'instellingen', 'Laatste wijziging van de instellingen', (i) => (i.gewijzigd_op ? dagTijd(i.gewijzigd_op) : null))),
    afwijking ? el('p', { class: ['noot', !afwijking.verwacht && 'noot-letop'] },
      wa(ctx, ['instellingen', 'beurten', 'live'], 'Model van de beurt wijkt af',
        `De ${ctx.lees('live').w ? 'lopende' : 'laatste'} beurt (${tijdOfDag(afwijking.beurt.gestart_op, ctx.nu)}) meldt zelf ${afwijking.beurt.model}${afwijking.beurt.redeneerniveau ? ` · ${afwijking.beurt.redeneerniveau}` : ''}.`,
        'Het model uit de instellingen vergeleken met het model dat de beurt zelf meldt.'),
      afwijking.verwacht ? ' De instellingen zijn daarna gewijzigd; het nieuwe model geldt vanaf de volgende beurt.' : ' De beurt startte ná de laatste wijziging van de instellingen: dit hoort niet.') : null));

  delen.push(sectie('Fase en doel',
    rij('Fase', w(ctx, 'instellingen', 'Fase', (i) => el('span', {}, faseNaam(i.fase), ' ', el('code', { tekst: i.fase ?? '' })))),
    rij('Startsaldo', w(ctx, 'instellingen', 'Startsaldo', (i) => bedrag(i.startsaldo_usd))),
    rij('Doel', w(ctx, 'instellingen', 'Doel van de fase', (i) => (i.doel_usd == null ? null : `+${usd(i.doel_usd, 0)}`))),
    rij('Minimum handelsdagen', w(ctx, 'instellingen', 'Minimum handelsdagen', (i) => (i.min_handelsdagen == null ? null : String(i.min_handelsdagen)))),
    rij('Dag begint volgens', w(ctx, 'instellingen', 'Tijdzone van de handelsdag', (i) => i.dag_tijdzone)),
    rij('Handel', w(ctx, 'instellingen', 'Live of proef', (i) => (i.live ? 'live: orders gaan naar de broker' : 'live uit: er gaan geen orders naar de broker'))),
    rij('Bewaker', w(ctx, 'instellingen', 'Bewaker-backend', (i) => i.bewaker_backend))));

  delen.push(sectie('Risico en remmen',
    rij('Risico per trade', w(ctx, 'bewaker', 'Risico per trade', (b) => bedrag(b.risico_per_trade_usd))),
    rij('Dagrem', w(ctx, 'bewaker', 'Dagrem', (b) => grens(b.dagrem_usd))),
    rij('Totaalrem', w(ctx, 'bewaker', 'Totaalrem', (b) => grens(b.totaalrem_usd))),
    rij('FTMO per dag', w(ctx, 'bewaker', 'FTMO-grens per dag', (b) => grens(b.ftmo_dag_usd))),
    rij('FTMO totaal', w(ctx, 'bewaker', 'FTMO-grens totaal', (b) => grens(b.ftmo_totaal_usd))),
    rij('Waarschuwing vanaf', w(ctx, 'bewaker', 'Drempel voor "rem bijna geraakt"', (b) => (b.waarschuw_fractie == null ? null : `${Math.round(b.waarschuw_fractie * 100)}% van een rem`))),
    rij('Doelslot', w(ctx, 'bewaker', 'Doelslot', (b) => (b.doelslot_aan ? 'aan: sluit alles bij het doel' : 'uit')))));

  if (s.staat === 'onbekend' || !s.w) {
    delen.push(sectie('Universum en instructie', leegte('Onbekend: de bron voor het universum en de instructie geeft geen gegevens.')));
  } else {
    const u = s.w.universum;
    const ins = s.w.instructie;
    delen.push(sectie('Universum',
      rij('Klassen', w(ctx, 'strategie', 'Klassen in het universum', () => (u.klassen.length ? u.klassen.map(klasseNaam).join(', ') : null))),
      el('details', { 'data-sleutel': 'universum' },
        el('summary', {}, aanraakbaar(el('span', { tekst: `${u.symbolen.length} markten` }), { titel: 'Markten in het universum', paden: [s.pad] })),
        el('p', { class: 'chips' }, u.symbolen.map((sym) => el('span', { class: 'chip', tekst: sym }))))));
    delen.push(sectie('Instructie',
      rij('Versie', w(ctx, 'strategie', 'Versie van de instructie', () => ins.versie)),
      rij('Datum', w(ctx, 'strategie', 'Datum van de instructie', () => (ins.datum ? dagTijd(ins.datum) : null))),
      rij('Vingerafdruk', aanraakbaar(el('code', { class: 'w', tekst: ins.sha256 ? `${ins.sha256.slice(0, 12)}…` : '—' }), { titel: 'Vingerafdruk van de instructie (sha256)', regels: [['Volledig', ins.sha256 ?? 'onbekend']], paden: [s.pad] })),
      ins.kernregels.length ? el('ol', { class: 'kernregels' }, ins.kernregels.map((r) => el('li', { tekst: r }))) : leegte('De bron geeft geen kernregels.')));
    delen.push(sectie('Sinds wanneer',
      rij('Deze strategie geldt sinds', w(ctx, 'strategie', 'Geldig sinds', () => (s.w.geldig_sinds ? dagTijd(s.w.geldig_sinds) : null))),
      s.w.geschiedenis.length ? el('ul', { class: 'geschiedenis' }, [...s.w.geschiedenis].sort((a, b) => Date.parse(b.tijd) - Date.parse(a.tijd)).map((g) => el('li', {},
        el('span', { class: 'stap-mono', tekst: dagTijd(g.tijd) }), ' ',
        el('strong', { tekst: ONDERDEEL[g.onderdeel] ?? g.onderdeel }), ' ',
        el('span', { tekst: `${g.van ?? '—'} → ${g.naar ?? '—'}` })))) : leegte('Geen wijzigingen in de bron.')));
  }
  delen.push(bronregel(ctx, 'instellingen', 'bewaker', 'strategie'));
  return el('div', { class: 'weergave-strategie' }, delen);
}
