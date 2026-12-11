// Tijdlijn: 3 × 24 uur. Een uurblok is de beurt van dat uur, de bolletjes zijn de handelingen.

import { el } from '../dom.js';
import { aanraakbaar } from '../herkomst.js';
import { tijdlijn } from '../afleiden.js';
import { aanvraagKaart, bronregel, leegte, oudLabel, problemenBlok, sectie, uitleg } from '../delen.js';
import { besluitNaam, duur, eindstatusNaam, richtingNaam, tijd, tijdSec, usdTeken, getal } from '../opmaak.js';

export const BLOK_UITLEG = {
  overgeslagen: ['Overgeslagen', 'Er is dit uur geen beurt gestart: de klok stond uit of de markt was dicht. De reden staat erbij als je het blok aanraakt.'],
  klaar: ['Beurt klaar', 'De beurt is netjes afgerond. Of er gehandeld is, zie je aan de bolletjes eronder.'],
  onvolledig: ['Beurt onvolledig', 'De beurt is afgebroken of eindigde met een fout. Er is geen volledig besluit vastgelegd.'],
  geweigerd: ['Bewaker weigerde', 'De trader vroeg iets aan en de bewaker zei nee. Raak het blok aan voor de aanvraag en de reden van de bewaker.'],
  loopt: ['Loopt nu', 'Een blauwe rand: in dit uur is nu een beurt bezig.'],
  geen: ['Geen gegevens', 'Over dit uur staat niets in de bron: geen beurt en ook geen reden waarom hij is overgeslagen.'],
  toekomst: ['Nog niet geweest', 'Dit uur moet nog komen.'],
};
export const PROBLEEM_UITLEG = ['Technisch probleem', 'Een donker hoekje: de trader meldt in zijn dagboek of verslag van deze beurt een technisch probleem. Raak het blok aan voor wat er faalde, de foutmelding en het gevolg.'];
export const STIP_UITLEG = {
  geopend: ['Positie geopend', 'Zwart bolletje: er is een positie geopend.'],
  limiet: ['Limietorder geplaatst', 'Groen open rondje: er is een limietorder geplaatst die nog op zijn prijs wacht.'],
  winst: ['Gesloten met winst', 'Lichtgroen: een positie is gesloten met winst.'],
  verlies: ['Gesloten met verlies', 'Lichtrood: een positie is gesloten met verlies.'],
  ingetrokken: ['Order ingetrokken', 'Lichtgrijs: een wachtende order is ingetrokken of vervallen zonder dat hij is uitgevoerd.'],
  gesloten: ['Gesloten', 'Een positie is gesloten; het resultaat staat niet in de bron.'],
  anders: ['Handeling', 'Een handeling van een soort die de cockpit niet kent.'],
};

const HANDELING = { positie_geopend: 'Positie geopend', limiet_geplaatst: 'Limietorder geplaatst', positie_gesloten: 'Positie gesloten', order_ingetrokken: 'Order ingetrokken' };

/** Eén dag als rij van uurblokken met bolletjes. `kies(uur)` wordt aangeroepen bij aanraken. */
export function uurRij(rij, { gekozen = null, kies, compact = false } = {}) {
  // Zomer- en wintertijd: een dag van 23 uur laat het ontbrekende uur open, een dag van 25 uur krijgt een vakje erbij.
  const dubbelUur = new Set(rij.uren.map((u) => u.uur)).size !== rij.uren.length;
  return el('div', { class: ['uren', compact && 'uren-compact'], role: 'list', stijl: dubbelUur ? { 'grid-template-columns': `repeat(${rij.uren.length}, minmax(0, 1fr))` } : null }, rij.uren.map((u) => {
    const zichtbaar = u.stippen.slice(0, 3);
    const titel = `${String(u.uur).padStart(2, '0')}:00 · ${BLOK_UITLEG[u.soort][0]}${u.loopt && u.soort !== 'loopt' ? ' · loopt nu' : ''}${u.problemen.length ? ` · ${u.problemen.length} ${u.problemen.length === 1 ? 'technisch probleem' : 'technische problemen'}` : ''}${u.stippen.length ? ` · ${u.stippen.length} ${u.stippen.length === 1 ? 'handeling' : 'handelingen'}` : ''}`;
    return el('button', {
      type: 'button', role: 'listitem', class: ['uur', gekozen === u.u && 'is-gekozen'], title: titel, 'aria-label': titel,
      stijl: dubbelUur ? null : { 'grid-column': String(u.uur + 1) },
      op: { click: () => kies?.(u) },
    },
      el('span', { class: ['uurblok', `uurblok-${u.soort}`, u.loopt && 'uurblok-nu', u.nu && 'is-dit-uur', u.problemen.length && 'heeft-probleem'] }),
      el('span', { class: 'stippen' }, zichtbaar.map((s) => el('span', { class: `stip stip-${s.stip}` })), u.stippen.length > 3 ? el('span', { class: 'stip-meer', tekst: `+${u.stippen.length - 3}` }) : null));
  }));
}

export function uurAs() {
  return el('div', { class: 'uuras', 'aria-hidden': 'true' }, Array.from({ length: 24 }, (_, i) => el('span', { tekst: i % 3 === 0 ? String(i).padStart(2, '0') : '' })));
}

function uurDetail(u, rij, ctx) {
  const kop = `${rij.label} ${String(u.uur).padStart(2, '0')}:00`;
  const delen = [];
  if (u.soort === 'toekomst') delen.push(leegte('Dit uur moet nog komen.'));
  else if (u.soort === 'geen') delen.push(leegte('Over dit uur staat niets in de bron: geen beurt en geen reden waarom hij is overgeslagen.'));
  else if (u.overslag) {
    delen.push(el('p', { class: 'detail-regel' }, 'Overgeslagen. ', el('code', { tekst: u.overslag.reden_code ?? '' }), ' ', u.overslag.reden ?? ''));
  }
  for (const b of u.beurten) {
    const einde = b.geeindigd_op ? `–${tijdSec(b.geeindigd_op)}` : '';
    const lengte = b.gestart_op && b.geeindigd_op ? ` (${duur((Date.parse(b.geeindigd_op) - Date.parse(b.gestart_op)) / 1000)})` : '';
    delen.push(el('div', { class: 'detail-beurt' },
      el('p', { class: 'detail-regel' },
        el('strong', { tekst: `Beurt ${b.gestart_op ? tijdSec(b.gestart_op) : tijd(b.gepland_op)}${einde}` }), lengte, ' · ',
        b.staat === 'loopt' ? 'loopt nu' : el('span', {}, b.staat === 'onvolledig' ? 'onvolledig ' : 'klaar ', el('code', { tekst: b.eindstatus ?? '' })),
        b.besluit ? [' · besluit: ', besluitNaam(b.besluit), ' ', el('code', { tekst: b.besluit })] : null),
      el('p', { class: 'detail-regel detail-zacht', tekst: `Model volgens het beurtverslag: ${b.model ?? 'onbekend'}${b.redeneerniveau ? ` · ${b.redeneerniveau}` : ''}` }),
      b.aanvragen.length ? b.aanvragen.map((a) => aanvraagKaart(a, ctx)) : el('p', { class: 'detail-regel detail-zacht', tekst: 'Geen aanvragen aan de bewaker.' }),
      problemenBlok(b.technische_problemen, { loopt: b.staat === 'loopt' }),
      el('button', { type: 'button', class: 'knop-tekst', tekst: 'Bekijk deze beurt stap voor stap', op: { click: () => ctx.naarLive(b.id) } })));
  }
  if (u.stippen.length) {
    delen.push(el('ul', { class: 'detail-lijst' }, u.stippen.map((s) => el('li', {},
      el('span', { class: `stip stip-${s.stip}` }), ' ',
      el('span', { tekst: `${tijd(s.tijd)} · ${HANDELING[s.soort] ?? s.soort} · ${s.symbool}${s.richting ? ` ${richtingNaam(s.richting)}` : ''}${s.omvang != null ? ` ${getal(s.omvang, Number.isInteger(s.omvang) ? 0 : 2)}` : ''}` }),
      s.resultaat_usd != null ? el('strong', { class: s.resultaat_usd >= 0 ? 'is-winst' : 'is-verlies', tekst: ` ${usdTeken(s.resultaat_usd)}` }) : null,
      s.toelichting ? el('span', { class: 'detail-zacht', tekst: ` · ${s.toelichting}` }) : null))));
  }
  return el('div', { class: 'uur-detail' }, el('h4', { tekst: kop }), delen);
}

export function legenda() {
  const blok = (soort) => uitleg(el('span', { class: 'legenda-stuk' }, el('span', { class: ['uurblok', `uurblok-${soort === 'loopt' ? 'klaar' : soort}`, soort === 'loopt' && 'uurblok-nu'] }), BLOK_UITLEG[soort][0]), ...BLOK_UITLEG[soort]);
  const stip = (soort) => uitleg(el('span', { class: 'legenda-stuk' }, el('span', { class: `stip stip-${soort}` }), STIP_UITLEG[soort][0]), ...STIP_UITLEG[soort]);
  return el('div', { class: 'legenda' },
    el('div', { class: 'legenda-rij' }, el('span', { class: 'legenda-kop', tekst: 'Uurblok = de beurt' }), ['overgeslagen', 'klaar', 'onvolledig', 'geweigerd', 'loopt', 'geen'].map(blok),
      uitleg(el('span', { class: 'legenda-stuk' }, el('span', { class: 'uurblok uurblok-klaar heeft-probleem' }), PROBLEEM_UITLEG[0]), ...PROBLEEM_UITLEG)),
    el('div', { class: 'legenda-rij' }, el('span', { class: 'legenda-kop', tekst: 'Bolletje = een handeling' }), ['geopend', 'limiet', 'winst', 'verlies', 'ingetrokken'].map(stip)));
}

export function teken(ctx) {
  const rijen = tijdlijn(ctx.lees, ctx.nu, 3);
  const alle = rijen.flatMap((r) => r.uren.map((u) => ({ u, r })));
  const gekozen = alle.find((x) => x.u.u === ctx.ui.uur) ?? null;
  const kies = (u) => { ctx.ui.uur = ctx.ui.uur === u.u ? null : u.u; ctx.herteken(); };
  return el('div', { class: 'weergave-tijdlijn' },
    oudLabel(ctx, 'beurten', 'handelingen'),
    sectie(null,
      el('div', { class: 'dagrij dagrij-as' }, el('span', { class: 'dag-label' }), uurAs()),
      rijen.map((r) => el('div', { class: 'dagrij' },
        el('span', { class: ['dag-label', r.vandaag && 'is-vandaag'], tekst: r.label }),
        uurRij(r, { gekozen: ctx.ui.uur, kies })))),
    gekozen ? uurDetail(gekozen.u, gekozen.r, ctx) : el('p', { class: 'leegte', tekst: 'Raak een uur aan voor de beurt, de aanvragen aan de bewaker en de reden van de bewaker.' }),
    legenda(),
    bronregel(ctx, 'beurten', 'handelingen'));
}

export { aanraakbaar };
