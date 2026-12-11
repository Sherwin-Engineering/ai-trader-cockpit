// Live: de beurt stap voor stap. Per minuut elk gereedschap met precies wat het deed:
// welke markten en indicatoren, welke koppen en artikelen, welke zoekopdrachten, elke aanvraag met het antwoord van de bewaker.

import { el } from '../dom.js';
import { aanraakbaar } from '../herkomst.js';
import { beurtenVan } from '../afleiden.js';
import { aanvraagKaart, bronregel, leegte, oudLabel, problemenBlok } from '../delen.js';
import { besluitInhoud } from './besluit.js';
import { besluitNaam, dag, dagTijd, duur, eindstatusNaam, gereedschapNaam, leeftijd, tijd, tijdOfDag, tijdSec } from '../opmaak.js';

const meervoud = (n, een, meer) => `${n} ${n === 1 ? een : meer}`;
const NIEUWSGROEP = { primary: 'officiële bronnen', market: 'marktnieuws' };

/** Eén regel per ruwe stap: precies wat die ene aanroep deed. */
export function stapRegel(s) {
  const d = s.details ?? {};
  const delen = [];
  if (d.symbolen) delen.push([d.symbolen.join(', '), (d.periodes ?? []).join(', '), (d.indicatoren ?? []).join(', ')].filter(Boolean).join(' · '));
  if (d.koppen) delen.push(`${d.groep ? `${NIEUWSGROEP[d.groep] ?? d.groep}: ` : ''}${meervoud(d.koppen.length, 'kop', 'koppen')}`);
  if (d.zoekopdracht != null) delen.push(`zocht “${d.zoekopdracht}” → ${meervoud((d.resultaten ?? []).length, 'resultaat', 'resultaten')}`);
  if (d.artikel) delen.push(`las “${d.artikel.titel}”${d.artikel.bron ? ` (${d.artikel.bron})` : ''}`);
  if (d.kalender) delen.push(meervoud(d.kalender.length, 'kalenderpunt', 'kalenderpunten'));
  if (d.soort) delen.push(d.soort);
  if (d.besluit) delen.push(`besluit ${d.besluit.actie}`);
  if (d.aanvraag) delen.push(`${d.aanvraag.actie} ${d.aanvraag.symbool ?? ''} → ${d.aanvraag.toegestaan == null ? 'geen antwoord' : d.aanvraag.toegestaan ? 'toegestaan' : 'geweigerd'} ${d.aanvraag.code ?? ''}`.trim());
  if (d.tekst) delen.push(d.tekst);
  if (s.fout) delen.push(`fout: ${s.fout}`);
  return delen.join(' · ');
}

/** Groepeer de stappen per minuut en daarbinnen per gereedschap. */
export function groepeer(stappen) {
  const minuten = [];
  for (const s of [...stappen].sort((a, b) => a.nr - b.nr)) {
    const sleutel = s.tijd.slice(0, 16);
    let m = minuten.at(-1);
    if (!m || m.sleutel !== sleutel) minuten.push((m = { sleutel, tijd: s.tijd, groepen: [] }));
    let g = m.groepen.find((x) => x.gereedschap === s.gereedschap);
    if (!g) m.groepen.push((g = { gereedschap: s.gereedschap, stappen: [] }));
    g.stappen.push(s);
  }
  return minuten;
}

function lijstje(klasse, items) {
  return el('ul', { class: `stap-lijst ${klasse}` }, items);
}

/** Alles wat een groep stappen deed, samengevoegd per soort inhoud. Niets wordt weggelaten. */
function groepInhoud(g, ctx) {
  const uit = [];
  const combinaties = new Map();
  const zoek = [];
  const artikelen = [];
  const soorten = [];
  const teksten = [];
  for (const s of g.stappen) {
    const d = s.details ?? {};
    if (d.symbolen) {
      const sleutel = `${(d.periodes ?? []).join(', ')}|${(d.indicatoren ?? []).join(', ')}`;
      if (!combinaties.has(sleutel)) combinaties.set(sleutel, { periodes: d.periodes ?? [], indicatoren: d.indicatoren ?? [], symbolen: [] });
      for (const sym of d.symbolen) if (!combinaties.get(sleutel).symbolen.includes(sym)) combinaties.get(sleutel).symbolen.push(sym);
    }
    if (d.koppen) {
      uit.push(el('div', { class: 'stap-blok' },
        el('div', { class: 'stap-blokkop', tekst: `${d.groep ? `Nieuws · ${NIEUWSGROEP[d.groep] ?? d.groep}` : 'Nieuws'} · ${meervoud(d.koppen.length, 'kop', 'koppen')}` }),
        d.koppen.length ? lijstje('', d.koppen.map((k) => el('li', {}, el('span', { tekst: k.titel }), el('span', { class: 'zacht', tekst: ` · ${[k.bron, k.tijd ? tijdOfDag(k.tijd, ctx.nu) : null].filter(Boolean).join(' · ')}` })))) : null));
    }
    if (d.zoekopdracht != null) zoek.push(d);
    if (d.artikel) artikelen.push(d.artikel);
    if (d.kalender) {
      uit.push(el('div', { class: 'stap-blok' },
        el('div', { class: 'stap-blokkop', tekst: `Kalender · ${meervoud(d.kalender.length, 'punt', 'punten')}` }),
        lijstje('', [...d.kalender].sort((a, b) => Date.parse(a.tijd) - Date.parse(b.tijd)).map((k) => el('li', {},
          el('span', { class: 'stap-mono', tekst: tijdOfDag(k.tijd, ctx.nu) }), ' ', el('strong', { tekst: k.valuta ?? '' }), ' ', k.titel,
          k.belang ? el('span', { class: `belang belang-${k.belang}`, tekst: k.belang }) : null)))));
    }
    if (d.soort) soorten.push(d.soort);
    if (d.besluit) uit.push(el('div', { class: 'stap-blok stap-besluit' }, el('div', { class: 'stap-blokkop' }, 'Besluit: ', besluitNaam(d.besluit.actie), ' ', el('code', { tekst: d.besluit.actie ?? '' })), besluitInhoud(d.besluit)));
    if (d.aanvraag) uit.push(aanvraagKaart(d.aanvraag, ctx));
    if (d.tekst) teksten.push(d.tekst);
    if (s.fout) uit.push(el('p', { class: 'stap-fout', tekst: `Fout: ${s.fout}` }));
  }
  if (combinaties.size) {
    uit.unshift(el('div', { class: 'stap-blok' }, [...combinaties.values()].map((c) => el('div', { class: 'stap-combinatie' },
      el('div', {}, el('span', { class: 'zacht', tekst: `${meervoud(c.symbolen.length, 'markt', 'markten')}: ` }), c.symbolen.map((sym) => el('span', { class: 'chip', tekst: sym }))),
      c.periodes.length ? el('div', {}, el('span', { class: 'zacht', tekst: 'periodes: ' }), c.periodes.map((p) => el('span', { class: 'chip chip-licht', tekst: p }))) : null,
      c.indicatoren.length ? el('div', {}, el('span', { class: 'zacht', tekst: 'indicatoren: ' }), c.indicatoren.map((p) => el('span', { class: 'chip chip-licht', tekst: p }))) : null))));
  }
  if (zoek.length) {
    uit.push(el('div', { class: 'stap-blok' },
      el('div', { class: 'stap-blokkop', tekst: meervoud(zoek.length, 'zoekopdracht', 'zoekopdrachten') }),
      lijstje('', zoek.map((z) => el('li', {}, el('span', { tekst: `“${z.zoekopdracht}”` }),
        el('span', { class: 'zacht', tekst: ` → ${(z.resultaten ?? []).length ? meervoud(z.resultaten.length, 'resultaat', 'resultaten') : 'niets gevonden'}` }),
        (z.resultaten ?? []).length ? lijstje('stap-lijst-in', z.resultaten.map((r) => el('li', { tekst: r.titel }))) : null)))));
  }
  if (artikelen.length) {
    uit.push(el('div', { class: 'stap-blok' },
      el('div', { class: 'stap-blokkop', tekst: `${meervoud(artikelen.length, 'artikel', 'artikelen')} gelezen` }),
      lijstje('', artikelen.map((a) => el('li', {}, el('span', { tekst: a.titel }),
        el('span', { class: 'zacht', tekst: ` · ${[a.bron, a.gepubliceerd_op ? `gepubliceerd ${tijdOfDag(a.gepubliceerd_op, ctx.nu)}` : 'geen datum', a.volledig === true ? 'volledig gelezen' : a.volledig === false ? 'niet volledig' : null].filter(Boolean).join(' · ')}` }))))));
  }
  if (soorten.length) uit.push(el('p', { class: 'stap-tekst' }, soorten.map((s) => el('span', { class: 'chip chip-licht', tekst: s }))));
  for (const t of teksten) uit.push(el('p', { class: 'stap-tekst', tekst: t }));
  return uit;
}

function groepNode(g, ctx, sleutel) {
  const eerste = g.stappen[0];
  const laatste = g.stappen.at(-1);
  const bezig = g.stappen.some((s) => s.staat === 'bezig');
  const fout = g.stappen.some((s) => s.staat === 'fout');
  const einde = laatste.klaar_op ?? null;
  const spanne = `${tijdSec(eerste.tijd)}${einde && tijdSec(einde) !== tijdSec(eerste.tijd) ? `–${tijdSec(einde)}` : ''}`;
  const inhoud = groepInhoud(g, ctx);
  return el('div', { class: ['stapgroep', bezig && 'is-bezig', fout && 'is-fout'] },
    el('div', { class: 'stapgroep-kop' },
      el('span', { class: 'stap-mono', tekst: spanne }),
      el('strong', { tekst: gereedschapNaam(g.gereedschap) }),
      el('code', { class: 'zacht', tekst: g.gereedschap }),
      g.stappen.length > 1 ? el('span', { class: 'zacht', tekst: `${g.stappen.length}×` }) : null,
      bezig ? el('span', { class: 'stap-staat', tekst: 'bezig' }) : fout ? el('span', { class: 'stap-staat stap-staat-fout', tekst: 'fout' }) : null),
    inhoud.length ? el('div', { class: 'stapgroep-inhoud' }, inhoud) : null,
    g.stappen.length > 1 ? el('details', { 'data-sleutel': sleutel },
      el('summary', { tekst: `Alle ${g.stappen.length} stappen met tijd` }),
      el('ol', { class: 'ruwe-stappen' }, g.stappen.map((s) => el('li', {},
        el('span', { class: 'stap-mono', tekst: `${tijdSec(s.tijd)}${s.klaar_op ? `–${tijdSec(s.klaar_op)}` : ''}` }), ' ',
        el('span', { tekst: stapRegel(s) || (s.staat === 'bezig' ? 'bezig' : 'geen details in de bron') }))))) : null);
}

function stappenLijst(stappen, ctx, nieuwsteBoven) {
  if (!stappen.length) return leegte('Nog geen stappen in de bron.');
  const minuten = groepeer(stappen);
  if (nieuwsteBoven) { minuten.reverse(); for (const m of minuten) m.groepen.reverse(); }
  return el('div', { class: 'minuten' }, minuten.map((m) => el('section', { class: 'minuut' },
    el('h4', { class: 'minuut-kop', tekst: tijd(m.tijd) }),
    m.groepen.map((g) => groepNode(g, ctx, `${m.sleutel}/${g.gereedschap}`)))));
}

function samenvattingNode(s) {
  if (!s) return null;
  return el('div', { class: 'samenvatting' },
    el('h4', { tekst: 'Slotsom van de beurt' }),
    el('p', {}, el('strong', { tekst: eindstatusNaam(s.eindstatus) }), ' ', el('code', { tekst: s.eindstatus ?? '' }),
      s.besluit ? [' · besluit: ', besluitNaam(s.besluit), ' ', el('code', { tekst: s.besluit })] : null,
      s.duur_s != null ? ` · duur ${duur(s.duur_s)}` : ''),
    s.tekst ? el('p', { class: 'besluit-reden', tekst: s.tekst }) : el('p', { class: 'zacht', tekst: 'De beurt heeft geen slottekst vastgelegd.' }),
    Object.keys(s.tellingen ?? {}).length ? el('p', {}, Object.entries(s.tellingen).map(([naam, n]) => el('span', { class: 'chip chip-licht', tekst: `${gereedschapNaam(naam)} ${n}×` }))) : null);
}

function kiezer(ctx, beurten, liveId) {
  const keuze = el('select', {
    class: 'kiezer', 'aria-label': 'Welke beurt',
    op: { change: (e) => { ctx.ui.liveBeurt = e.target.value || null; ctx.herteken(); } },
  },
    el('option', { value: '', tekst: liveId ? 'Volg de lopende beurt' : 'Laatste beurt' }),
    [...beurten].reverse().slice(0, 36).map((b) => el('option', { value: b.id, tekst: `${dag(b.gestart_op ?? b.gepland_op)} ${tijd(b.gestart_op ?? b.gepland_op)} · ${b.staat === 'loopt' ? 'loopt' : b.staat === 'onvolledig' ? `onvolledig ${b.eindstatus ?? ''}` : besluitNaam(b.besluit)}` })));
  keuze.value = ctx.ui.liveBeurt ?? '';
  return keuze;
}

export function teken(ctx) {
  const live = ctx.lees('live');
  const beurten = beurtenVan(ctx.lees);
  const liveId = live.w?.beurt_id ?? null;
  const gekozen = ctx.ui.liveBeurt && ctx.ui.liveBeurt !== liveId ? ctx.ui.liveBeurt : null;
  const kop = el('div', { class: 'live-kop' }, kiezer(ctx, beurten, liveId), oudLabel(ctx, 'live'));

  // 1. De lopende beurt, rechtstreeks uit de live bron.
  if (!gekozen && live.w) {
    const lw = live.w;
    return el('div', { class: 'weergave-live' }, kop,
      el('p', { class: 'live-status' }, el('span', { class: 'puls', 'aria-hidden': 'true' }),
        el('strong', { tekst: 'Beurt loopt' }), ` · gestart ${tijdSec(lw.gestart_op)} · `, ctx.tik(() => `${leeftijd((ctx.klok() - Date.parse(lw.gestart_op)) / 1000)} bezig`),
        ` · ${meervoudStappen(lw.stappen.length)}`),
      el('p', { class: 'zacht live-model' }, 'Model volgens de beurt zelf: ',
        aanraakbaar(el('span', { class: 'w', tekst: `${lw.model ?? 'onbekend'}${lw.redeneerniveau ? ` · ${lw.redeneerniveau}` : ''}` }), { titel: 'Model van de lopende beurt', paden: [live.pad] })),
      problemenBlok(lw.technische_problemen, { loopt: true }),
      el('p', { class: 'zacht', tekst: 'Nieuwste minuut bovenaan.' }),
      stappenLijst(lw.stappen, ctx, true),
      bronregel(ctx, 'live'));
  }
  if (!gekozen && live.staat === 'onbekend') {
    return el('div', { class: 'weergave-live' }, kop, leegte('De live bron is onbekend: de cockpit kan niet zien of er een beurt loopt.'), bronregel(ctx, 'live'));
  }

  // 2. Een afgeronde beurt: het beurtverslag.
  const id = gekozen ?? beurten.findLast((b) => b.staat !== 'loopt')?.id ?? null;
  if (!id) return el('div', { class: 'weergave-live' }, kop, leegte('Er loopt geen beurt en er is nog geen beurt afgerond.'), bronregel(ctx, 'live', 'beurten'));
  const v = ctx.verslag(id);
  const beurt = beurten.find((b) => b.id === id) ?? v.verslag?.beurt ?? null;
  const beurtKop = beurt ? el('p', { class: 'live-status' },
    el('strong', { tekst: gekozen ? 'Beurt' : 'Er loopt nu geen beurt. Laatste beurt' }), ` · ${dagTijd(beurt.gestart_op ?? beurt.gepland_op)}`,
    beurt.geeindigd_op ? `–${tijd(beurt.geeindigd_op)}` : '', ' · ',
    beurt.staat === 'loopt' ? 'loopt' : beurt.staat === 'onvolledig' ? el('span', { class: 'is-letop' }, 'onvolledig ', el('code', { tekst: beurt.eindstatus ?? '' })) : el('span', {}, 'klaar ', el('code', { tekst: beurt.eindstatus ?? '' })),
    ' · model ', el('span', { class: 'heel', tekst: `${beurt.model ?? 'onbekend'}${beurt.redeneerniveau ? ` · ${beurt.redeneerniveau}` : ''}` })) : null;
  let lichaam;
  if (v.staat === 'laden') lichaam = leegte('Het beurtverslag wordt opgehaald…');
  else if (v.staat === 'geen') lichaam = leegte('Van deze beurt is geen logboek beschikbaar bij de verzamelaar.');
  else if (v.staat === 'fout') lichaam = leegte(`Het beurtverslag kon niet gelezen worden: ${v.melding}`);
  else {
    lichaam = [
      samenvattingNode(v.verslag.samenvatting),
      stappenLijst(v.verslag.stappen, ctx, false),
      el('p', { class: 'bronregel' }, 'Bron: ', aanraakbaar(el('span', { class: 'bronregel-stuk', tekst: 'beurtverslag' }), {
        titel: 'Beurtverslag', regels: [['Bron', ctx.bronNaam(v.verslag.bron)], ['Gemeten', dagTijd(v.verslag.gemeten_op)], ['Beurt', v.verslag.beurt.id]],
      })),
    ];
  }
  return el('div', { class: 'weergave-live' }, kop, beurtKop, beurt ? problemenBlok(beurt.technische_problemen, { loopt: beurt.staat === 'loopt' }) : null, lichaam);
}

function meervoudStappen(n) { return meervoud(n, 'stap', 'stappen'); }
