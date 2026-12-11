// Bouwstenen die alle weergaven delen. Elke waarde die hier gemaakt wordt, weet uit welk blok ze komt:
// aanraken toont de bron en de leeftijd; een blok zonder gegevens geeft "onbekend", nooit een gok.

import { el } from './dom.js';
import { aanraakbaar } from './herkomst.js';
import { STREEP, tijdOfDag, aanvraagKort, actieNaam, getal, prijs, usd } from './opmaak.js';
import { blokNaam } from './afleiden.js';

const paden = (ctx, namen) => namen.map((n) => (n.includes('/') ? n : `kamers/${ctx.kamer.id}/${n}`));

/**
 * Een waarde uit één blok. `fn` krijgt de waarden van het blok en geeft tekst (of een element) terug.
 * Geeft `fn` null (of alleen een streepje), dan staat er een streepje: de bron is gelezen maar kent die waarde niet.
 */
export function w(ctx, naam, titel, fn, opties = {}) {
  const l = ctx.lees(naam);
  const beschrijving = { titel, paden: [l.pad], tekst: opties.tekst, berekening: opties.berekening };
  if (l.staat === 'onbekend' || l.w == null) {
    return aanraakbaar(el(opties.tag ?? 'span', { class: ['w', 'w-onbekend', opties.class], tekst: opties.leeg ?? 'onbekend' }), beschrijving);
  }
  const inhoud = fn(l.w);
  const leeg = inhoud == null || inhoud === STREEP;
  if (leeg) beschrijving.tekst ??= 'De bron is gelezen, maar geeft voor deze waarde niets door.';
  return aanraakbaar(el(opties.tag ?? 'span', { class: ['w', l.staat === 'verouderd' && 'w-oud', leeg && 'w-leeg', opties.class] }, inhoud ?? STREEP), beschrijving);
}

/** Een waarde die de cockpit zelf uitrekent uit meerdere blokken. `tekst` is null als een bouwsteen ontbreekt. */
export function wa(ctx, namen, titel, tekst, berekening, opties = {}) {
  const lezingen = namen.map((n) => ctx.lees(n));
  const beschrijving = { titel, paden: paden(ctx, namen), berekening };
  if (tekst == null || lezingen.some((l) => l.staat === 'onbekend')) {
    return aanraakbaar(el('span', { class: ['w', 'w-onbekend', opties.class], tekst: 'onbekend' }), beschrijving);
  }
  return aanraakbaar(el('span', { class: ['w', lezingen.some((l) => l.staat === 'verouderd') && 'w-oud', opties.class] }, tekst), beschrijving);
}

/** Een klein label als een van de blokken verouderd of onbekend is; anders niets. */
export function oudLabel(ctx, ...namen) {
  const slecht = namen.map((n) => ctx.lees(n)).filter((l) => l.staat !== 'ok');
  if (!slecht.length) return null;
  const l = slecht[0];
  const tekst = l.staat === 'onbekend' ? `${blokNaam(l.naam)}: onbekend` : `${blokNaam(l.naam)}: verouderd sinds ${tijdOfDag(l.sinds, ctx.nu)}`;
  return aanraakbaar(el('span', { class: 'oud-label', tekst }), { titel: tekst, paden: slecht.map((x) => x.pad) });
}

/** Label boven, waarde eronder. */
export function veld(label, ...inhoud) {
  return el('div', { class: 'veld' }, el('div', { class: 'veld-label', tekst: label }), el('div', { class: 'veld-waarde' }, inhoud));
}

/** Label links, waarde rechts. */
export function rij(label, ...inhoud) {
  return el('div', { class: 'rij' }, el('span', { class: 'rij-label', tekst: label }), el('span', { class: 'rij-waarde' }, inhoud));
}

export function sectie(titel, ...kinderen) {
  return el('section', { class: 'sectie' }, titel ? el('h3', { class: 'sectie-titel' }, titel) : null, kinderen);
}

export function leegte(tekst) {
  return el('p', { class: 'leegte', tekst });
}

/** Een woord met uitleg bij aanraken (legenda, vaktermen). */
export function uitleg(node, titel, tekst) {
  return aanraakbaar(node, { titel, tekst });
}

export function lamp(kleur) {
  return el('span', { class: `lamp lamp-${kleur}`, 'aria-hidden': 'true' });
}

/** De bronregel onder een weergave: uit welke blokken dit scherm komt, elk aanraakbaar. */
export function bronregel(ctx, ...namen) {
  const stukken = namen.map((n) => {
    const l = ctx.lees(n);
    return aanraakbaar(el('span', { class: ['bronregel-stuk', l.staat !== 'ok' && 'is-letop'], tekst: blokNaam(n) + (l.staat === 'ok' ? '' : ` (${l.staat})`) }), { titel: `Bron: ${blokNaam(n)}`, paden: [l.pad] });
  });
  return el('p', { class: 'bronregel' }, 'Bron: ', stukken.flatMap((s, i) => (i ? [' · ', s] : [s])));
}

/** Een aanvraag aan de bewaker met het antwoord en de reden, zoals de bewaker ze zelf schrijft. */
export function aanvraagKaart(a, ctx) {
  const delen = [];
  if (a.omvang != null) delen.push(`omvang ${getal(a.omvang, Number.isInteger(a.omvang) ? 0 : 2)}`);
  if (a.instap != null) delen.push(`instap ${prijs(a.instap)}`);
  if (a.stop != null) delen.push(`stop ${prijs(a.stop)}`);
  if (a.doel != null) delen.push(`doel ${prijs(a.doel)}`);
  if (a.risico_usd != null) delen.push(`risico ${usd(a.risico_usd)}`);
  const oordeel = a.toegestaan == null ? 'geen antwoord' : a.toegestaan ? 'toegestaan' : 'geweigerd';
  return el('div', { class: ['aanvraag', a.toegestaan === false && 'is-geweigerd', a.toegestaan === true && 'is-toegestaan'] },
    el('div', { class: 'aanvraag-kop' },
      el('span', { class: 'aanvraag-tijd', tekst: tijdOfDag(a.tijd, ctx.nu) }),
      el('span', { class: 'aanvraag-wat' }, el('code', { tekst: a.actie }), ' ', aanvraagKort(a)),
      el('span', { class: 'aanvraag-oordeel', tekst: oordeel })),
    delen.length ? el('div', { class: 'aanvraag-details', tekst: delen.join(' · ') }) : null,
    el('div', { class: 'aanvraag-antwoord' },
      a.code ? el('code', { tekst: a.code }) : null,
      a.reden ? el('span', { tekst: a.reden }) : el('span', { class: 'w-leeg', tekst: 'De bewaker gaf geen reden.' })),
    a.toegestaan && a.verzonden === false ? el('div', { class: 'aanvraag-details', tekst: 'Niet naar de broker verzonden.' }) : null);
}

/**
 * De kop TECHNISCHE PROBLEMEN uit het dagboek en het verslag van de trader.
 * Een lijst = wat hij schreef; een lege lijst = hij schreef "geen"; null = de kop is er (nog) niet.
 */
export function problemenBlok(problemen, { loopt = false } = {}) {
  const kop = (extra) => el('h4', { class: 'problemen-kop' }, 'Technische problemen', extra ? el('span', { class: 'problemen-aantal', tekst: extra }) : null);
  if (problemen == null) {
    return el('div', { class: 'problemen problemen-onbekend' }, kop(loopt ? 'nog niet geschreven' : 'onbekend'),
      el('p', { tekst: loopt ? 'De trader schrijft deze kop aan het eind van de beurt in zijn dagboek en verslag.' : 'Het dagboek en het verslag van deze beurt bevatten de kop niet, of zijn niet geschreven. Dat is niet hetzelfde als "geen".' }));
  }
  if (!problemen.length) return el('div', { class: 'problemen problemen-geen' }, kop('geen'), el('p', { tekst: 'De trader meldt geen technische problemen in deze beurt.' }));
  return el('div', { class: 'problemen problemen-wel' }, kop(String(problemen.length)),
    el('ol', {}, problemen.map((p) => el('li', {},
      el('strong', { tekst: p.wat }),
      el('div', {}, el('span', { class: 'problemen-label', tekst: 'Foutmelding' }), p.foutmelding ?? 'niet genoteerd'),
      el('div', {}, el('span', { class: 'problemen-label', tekst: 'Gevolg' }), p.gevolg ?? 'niet genoteerd'),
      el('div', { class: 'problemen-uit', tekst: p.uit.length ? `Uit het ${p.uit.join(' en het ')} van de trader` : 'Bron niet vermeld' })))));
}

export { actieNaam };
