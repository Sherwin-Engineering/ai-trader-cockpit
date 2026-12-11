// Overzicht: het instrumentpaneel. Geld bovenaan, de Challenge-lijn, de remmen en de lampjes.

import { el } from '../dom.js';
import { aanraakbaar } from '../herkomst.js';
import { beurtenVan, modelAfwijking, weigeringen } from '../afleiden.js';
import { lamp, oudLabel, sectie, w, wa } from '../delen.js';
import { besluitNaam, eindstatusNaam, leeftijd, over, tijd, tijdOfDag, usd, usdTeken, MIN } from '../opmaak.js';

/** De Challenge-lijn zoals Kompas: van de harde FTMO-grens links tot het doel rechts, met de stand van nu. */
function challengeLijn(ctx) {
  const c = ctx.cijfers;
  const b = ctx.lees('bewaker').w;
  if (c.totaal == null || c.doel == null || b == null) {
    return el('div', { class: 'lijn-leeg' }, wa(ctx, ['rekening', 'instellingen', 'bewaker'], 'Challenge-lijn', null, 'Resultaat totaal op de schaal van de zwaarste grens tot het doel.'));
  }
  const links = -Math.max(b.ftmo_totaal_usd ?? 0, b.totaalrem_usd ?? 0, -c.totaal);
  const rechts = Math.max(c.doel, c.totaal);
  const pct = (x) => `${(((x - links) / (rechts - links)) * 100).toFixed(2)}%`;
  const nu = Math.min(Math.max(c.totaal, links), rechts);
  const vulVan = Math.min(0, nu);
  const vulTot = Math.max(0, nu);
  const grens = [];
  if (b.ftmo_totaal_usd != null) grens.push(`FTMO ${usd(-b.ftmo_totaal_usd, 0)}`);
  if (b.totaalrem_usd != null) grens.push(`rem ${usd(-b.totaalrem_usd, 0)}`);
  const streep = (x, klasse) => el('span', { class: `lijn-streep ${klasse}`, stijl: { left: pct(x) } });
  return el('div', { class: 'lijn' },
    el('div', { class: 'lijn-baan' },
      el('span', { class: ['lijn-vulling', c.totaal < 0 && 'is-verlies'], stijl: { left: pct(vulVan), width: `calc(${pct(vulTot)} - ${pct(vulVan)})` } }),
      b.ftmo_totaal_usd != null ? streep(-b.ftmo_totaal_usd, 'lijn-ftmo') : null,
      b.totaalrem_usd != null ? streep(-b.totaalrem_usd, 'lijn-rem') : null,
      streep(0, 'lijn-start'),
      streep(c.doel, 'lijn-doel'),
      el('span', { class: 'lijn-nu', stijl: { left: pct(nu) } })),
    el('div', { class: 'lijn-labels' },
      aanraakbaar(el('span', { class: 'lijn-label lijn-label-links', tekst: grens.join(' · ') }), { titel: 'Grenzen', tekst: 'De totaalrem van de eigen bewaker en de harde grens van FTMO, gerekend vanaf het startsaldo.', paden: [ctx.lees('bewaker').pad] }),
      el('span', { class: 'lijn-label lijn-label-start', stijl: { left: pct(0) }, tekst: 'start' }),
      aanraakbaar(el('span', { class: 'lijn-label lijn-label-rechts', tekst: `doel +${usd(c.doel, 0)}` }), { titel: 'Doel van deze fase', paden: [ctx.lees('instellingen').pad] })));
}

function meter(ctx, titel, rem, verlies, ruimte, verbruik, namen, berekening) {
  const breedte = verbruik == null ? 0 : Math.min(1, verbruik);
  const fractie = ctx.lees('bewaker').w?.waarschuw_fractie ?? null;
  const klasse = ruimte != null && ruimte <= 0 ? 'is-geraakt' : fractie != null && verbruik != null && verbruik >= fractie ? 'is-bijna' : '';
  return el('div', { class: `meter ${klasse}` },
    el('div', { class: 'meter-kop' },
      el('span', { class: 'meter-titel' }, titel, ' ', w(ctx, 'bewaker', titel, () => (rem == null ? null : usd(-rem, 0)))),
      el('span', { class: 'meter-ruimte' }, 'ruimte ', wa(ctx, namen, `Ruimte tot de ${titel.toLowerCase()}`, ruimte == null ? null : usd(ruimte), berekening))),
    el('div', { class: 'meter-baan' }, el('span', { class: 'meter-vulling', stijl: { width: `${(breedte * 100).toFixed(1)}%` } }),
      fractie != null ? el('span', { class: 'meter-drempel', stijl: { left: `${fractie * 100}%` } }) : null));
}

function instrument(kleur, naam, ...inhoud) {
  return el('div', { class: 'instrument' }, lamp(kleur), el('div', {}, el('div', { class: 'instrument-naam', tekst: naam }), el('div', { class: 'instrument-waarde' }, inhoud)));
}

const kleurVan = (ctx, naam, fn) => {
  const l = ctx.lees(naam);
  if (l.staat === 'onbekend' || l.w == null) return 'onbekend';
  return fn(l.w);
};

function instrumenten(ctx) {
  const afwijking = modelAfwijking(ctx.lees);
  return el('div', { class: 'instrumenten' },
    instrument(kleurVan(ctx, 'klok', (k) => (k.aan ? 'ok' : 'letop')), 'Uurklok',
      w(ctx, 'klok', 'Uurklok', (k) => (k.aan ? 'aan' : 'uit')),
      ctx.lees('klok').w?.aan && ctx.lees('klok').w.volgende_beurt ? [' · volgende ', w(ctx, 'klok', 'Volgende beurt', (k) => tijd(k.volgende_beurt)), ' ', ctx.tik(() => `(${over(ctx.lees('klok').w.volgende_beurt, ctx.klok())})`)] : null),
    instrument(kleurVan(ctx, 'noodstop', (n) => (n.actief ? 'alarm' : 'ok')), 'Noodstop',
      w(ctx, 'noodstop', 'Noodstop', (n) => (n.actief ? `AAN${n.sinds ? ` sinds ${tijdOfDag(n.sinds, ctx.nu)}` : ''}` : 'uit'), { class: ctx.lees('noodstop').w?.actief ? 'is-alarm' : '' })),
    instrument(kleurVan(ctx, 'bewaker', (b) => (b.actief ? 'ok' : 'alarm')), 'Bewaker',
      w(ctx, 'bewaker', 'Bewaker', (b) => (b.actief ? 'actief' : 'niet actief')),
      ctx.lees('bewaker').w?.laatste_teken ? [' · teken ', ctx.tik(() => `${leeftijd((ctx.klok() - Date.parse(ctx.lees('bewaker').blok.waarden.laatste_teken)) / 1000)} geleden`)] : null),
    instrument(kleurVan(ctx, 'markt', (m) => (m.open ? 'ok' : 'uit')), 'Markt',
      w(ctx, 'markt', 'Markt', (m) => `${m.open ? 'open' : 'dicht'}${m.open_aantal != null && m.totaal_aantal != null ? ` · ${m.open_aantal} van ${m.totaal_aantal}` : ''}`),
      ctx.lees('markt').w?.volgende_wissel ? [' · ', w(ctx, 'markt', 'Volgende wissel van de markt', (m) => `${m.volgende_wissel_soort ?? 'wisselt'} ${tijdOfDag(m.volgende_wissel, ctx.nu)}`)] : null),
    instrument(kleurVan(ctx, 'bewaker', (b) => (b.doelslot_bereikt_op ? 'doel' : b.doelslot_aan ? 'ok' : 'letop')), 'Doelslot',
      w(ctx, 'bewaker', 'Doelslot', (b) => (b.doelslot_bereikt_op ? `bereikt ${tijdOfDag(b.doelslot_bereikt_op, ctx.nu)}` : b.doelslot_aan ? 'aan · nog niet bereikt' : 'uit'), { tekst: 'Het doelslot sluit alles zodra het doel van de fase is gehaald.' })),
    instrument(kleurVan(ctx, 'instellingen', (i) => (i.live ? 'ok' : 'uit')), 'Handel',
      w(ctx, 'instellingen', 'Live of proef', (i) => (i.live ? 'live' : 'live uit')), ' · bewaker ', w(ctx, 'instellingen', 'Bewaker-backend', (i) => i.bewaker_backend)),
    instrument(kleurVan(ctx, 'rekening', () => 'ok'), 'Handelsdagen',
      w(ctx, 'rekening', 'Handelsdagen', (r) => (r.handelsdagen == null ? null : String(r.handelsdagen))), ' van minimaal ', w(ctx, 'instellingen', 'Minimum handelsdagen', (i) => (i.min_handelsdagen == null ? null : String(i.min_handelsdagen)))),
    instrument(kleurVan(ctx, 'instellingen', () => (afwijking && !afwijking.verwacht ? 'letop' : 'ok')), 'Model',
      w(ctx, 'instellingen', 'Ingesteld model', (i) => `${i.model ?? '—'}${i.redeneerniveau ? ` · ${i.redeneerniveau}` : ''}`),
      afwijking ? el('div', { class: 'instrument-noot' }, wa(ctx, ['instellingen', 'beurten', 'live'], 'Model van de beurt wijkt af',
        `${ctx.lees('live').w ? 'lopende' : 'laatste'} beurt: ${afwijking.beurt.model}${afwijking.beurt.redeneerniveau ? ` · ${afwijking.beurt.redeneerniveau}` : ''}${afwijking.verwacht ? ' (instelling daarna gewijzigd)' : ''}`,
        'Het model uit de instellingen van de kamer vergeleken met het model dat de beurt zelf meldt.')) : null));
}

function laatsteBeurt(ctx) {
  const beurten = beurtenVan(ctx.lees);
  const b = beurten.at(-1);
  if (ctx.lees('beurten').staat === 'onbekend') return el('p', { class: 'laatste' }, 'Laatste beurt: ', w(ctx, 'beurten', 'Laatste beurt', () => null));
  if (!b) return el('p', { class: 'laatste' }, 'Laatste beurt: ', w(ctx, 'beurten', 'Laatste beurt', () => 'nog geen beurt in de bron'));
  const nee = weigeringen(b).length;
  const ja = b.aanvragen.filter((a) => a.toegestaan === true).length;
  const stukken = [tijdOfDag(b.gestart_op ?? b.gepland_op, ctx.nu)];
  stukken.push(b.staat === 'loopt' ? 'loopt nu' : b.staat === 'onvolledig' ? `onvolledig (${b.eindstatus ?? 'geen eindstatus'})` : eindstatusNaam(b.eindstatus));
  if (b.besluit) stukken.push(`besluit: ${besluitNaam(b.besluit)}`);
  if (b.aanvragen.length) stukken.push(`${ja} toegestaan${nee ? `, ${nee} geweigerd` : ''}`);
  const problemen = b.technische_problemen?.length ?? 0;
  if (problemen) stukken.push(`${problemen} ${problemen === 1 ? 'technisch probleem' : 'technische problemen'}`);
  return el('p', { class: 'laatste' }, 'Laatste beurt: ', w(ctx, 'beurten', 'Laatste beurt', () => stukken.join(' · ')), ' ',
    el('button', { type: 'button', class: 'knop-tekst', tekst: 'stappen', op: { click: () => ctx.naarLive(b.id) } }));
}

export function teken(ctx) {
  const c = ctx.cijfers;
  const klasse = (x) => (x == null ? '' : x > 0 ? 'is-winst' : x < 0 ? 'is-verlies' : '');
  const r = ctx.lees('rekening').w;
  return el('div', { class: 'weergave-overzicht' },
    el('div', { class: 'geld' },
      el('div', { class: 'geld-hoofd' },
        el('div', { class: 'veld-label' }, 'Vermogen ', oudLabel(ctx, 'rekening')),
        w(ctx, 'rekening', 'Vermogen', (x) => (x.vermogen == null ? null : usd(x.vermogen)), { class: 'geld-groot', tag: 'div' }),
        el('div', { class: 'geld-sub' }, 'saldo ', w(ctx, 'rekening', 'Saldo', (x) => (x.saldo == null ? null : usd(x.saldo))),
          ' · risico open ', w(ctx, 'rekening', 'Risico open', (x) => (x.risico_open_usd == null ? null : usd(x.risico_open_usd)), { tekst: 'Wat er verloren gaat als alle open posities en orders hun stop raken, volgens de bewaker.' }))),
      el('div', { class: 'geld-zij' },
        el('div', { class: 'veld-label', tekst: 'Totaal' }),
        wa(ctx, ['rekening', 'instellingen'], 'Resultaat totaal', c.totaal == null ? null : usdTeken(c.totaal), 'vermogen − startsaldo', { class: `geld-midden ${klasse(c.totaal)}` }),
        el('div', { class: 'geld-sub' }, 'nog ', wa(ctx, ['rekening', 'instellingen'], 'Nog tot het doel', c.nogTotDoel == null ? null : usd(Math.max(0, c.nogTotDoel)), 'doel − resultaat totaal'), ' tot doel')),
      el('div', { class: 'geld-zij' },
        el('div', { class: 'veld-label', tekst: 'Vandaag' }),
        wa(ctx, ['rekening'], 'Resultaat vandaag', c.vandaag == null ? null : usdTeken(c.vandaag), 'vermogen − vermogen bij de dagstart', { class: `geld-midden ${klasse(c.vandaag)}` }),
        el('div', { class: 'geld-sub' }, 'dagstart ', w(ctx, 'rekening', 'Vermogen bij de dagstart', (x) => (x.dagstart_vermogen == null ? null : usd(x.dagstart_vermogen))),
          r && r.dagstart_staat && r.dagstart_staat !== 'bevestigd' ? [' ', w(ctx, 'rekening', 'Staat van de dagbasis', (x) => `(${x.dagstart_staat})`, { class: 'is-letop' })] : null))),
    challengeLijn(ctx),
    el('div', { class: 'meters' },
      meter(ctx, 'Dagrem', c.dagrem, c.vandaag, c.ruimteDag, c.verbruikDag, ['rekening', 'bewaker'], 'dagrem + resultaat vandaag'),
      meter(ctx, 'Totaalrem', c.totaalrem, c.totaal, c.ruimteTotaal, c.verbruikTotaal, ['rekening', 'instellingen', 'bewaker'], 'totaalrem + resultaat totaal')),
    el('p', { class: 'grenzen' }, 'Risico per trade ', w(ctx, 'bewaker', 'Risico per trade', (b) => (b.risico_per_trade_usd == null ? null : usd(b.risico_per_trade_usd, 0))),
      ' · FTMO dag ', w(ctx, 'bewaker', 'FTMO-grens per dag', (b) => (b.ftmo_dag_usd == null ? null : `${MIN}${usd(b.ftmo_dag_usd, 0)}`)),
      ' · FTMO totaal ', w(ctx, 'bewaker', 'FTMO-grens totaal', (b) => (b.ftmo_totaal_usd == null ? null : `${MIN}${usd(b.ftmo_totaal_usd, 0)}`))),
    instrumenten(ctx),
    laatsteBeurt(ctx),
    ctx.status.punten.length > 1 ? sectie('Aandachtspunten', el('ul', { class: 'punten' }, ctx.status.punten.map((p) => el('li', { class: `punt punt-${p.niveau}` },
      aanraakbaar(el('span', { tekst: p.tekst }), { titel: 'Aandachtspunt', paden: p.blokken.map((n) => `kamers/${ctx.kamer.id}/${n}`), berekening: 'De cockpit leidt dit af uit de genoemde bronnen.' }))))) : null);
}
