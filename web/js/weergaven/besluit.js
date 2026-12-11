// Laatste besluit: wat de trader besloot, waarom, welke kandidaten bleven of afvielen, en wat de bewaker antwoordde.

import { el } from '../dom.js';
import { beurtenVan } from '../afleiden.js';
import { aanvraagKaart, bronregel, leegte, oudLabel, sectie, w } from '../delen.js';
import { besluitNaam, gereedschapNaam, tijdOfDag } from '../opmaak.js';

/** Het besluit zelf; ook gebruikt in de weergave Live voor de stap 'record_decision'. */
export function besluitInhoud(b) {
  const blijft = (b.kandidaten ?? []).filter((k) => k.blijft);
  const valtAf = (b.kandidaten ?? []).filter((k) => !k.blijft);
  const lijst = (titel, kandidaten, klasse) => (kandidaten.length ? el('div', { class: 'kandidaten' },
    el('h4', { tekst: `${titel} (${kandidaten.length})` }),
    el('ul', {}, kandidaten.map((k) => el('li', { class: klasse }, el('strong', { tekst: k.symbool }), ' ', el('span', { tekst: k.reden ?? 'geen reden vastgelegd' }))))) : null);
  return [
    b.reden ? el('p', { class: 'besluit-reden', tekst: b.reden }) : null,
    b.horizon ? el('p', { class: 'besluit-horizon' }, el('span', { class: 'zacht', tekst: 'Horizon: ' }), b.horizon) : null,
    lijst('Blijft kandidaat', blijft, 'kandidaat-blijft'),
    lijst('Valt af', valtAf, 'kandidaat-af'),
    (b.belemmeringen ?? []).length ? el('div', { class: 'kandidaten' },
      el('h4', { tekst: `Belemmeringen (${b.belemmeringen.length})` }),
      el('ul', {}, b.belemmeringen.map((x) => el('li', { class: 'belemmering' },
        el('strong', { tekst: gereedschapNaam(x.gereedschap) }), x.doel ? ` · ${x.doel}` : '', el('br'),
        el('span', { tekst: x.fout ?? '' }), x.vervolg ? el('span', { class: 'zacht', tekst: ` Vervolg: ${x.vervolg}` }) : null)))) : null,
  ];
}

export function teken(ctx) {
  const l = ctx.lees('besluit');
  if (l.staat === 'onbekend') {
    return el('div', { class: 'weergave-besluit' }, oudLabel(ctx, 'besluit'), leegte('Het laatste besluit is onbekend: de bron geeft geen gegevens.'), bronregel(ctx, 'besluit'));
  }
  if (!l.w) {
    return el('div', { class: 'weergave-besluit' }, leegte('Er is nog geen besluit vastgelegd in de bron.'), bronregel(ctx, 'besluit'));
  }
  const b = l.w;
  const beurt = beurtenVan(ctx.lees).find((x) => x.id === b.beurt_id) ?? null;
  const loopt = ctx.lees('live').w;
  return el('div', { class: 'weergave-besluit' },
    oudLabel(ctx, 'besluit'),
    el('div', { class: 'besluit-kop' },
      w(ctx, 'besluit', 'Besluit', (x) => el('span', {}, besluitNaam(x.actie), ' ', el('code', { tekst: x.actie ?? '' })), { class: `besluit-actie besluit-${b.actie}` }),
      el('span', { class: 'zacht' }, 'vastgelegd ', w(ctx, 'besluit', 'Vastgelegd op', (x) => tijdOfDag(x.vastgelegd_op, ctx.nu)))),
    loopt && loopt.beurt_id !== b.beurt_id ? el('p', { class: 'noot', tekst: 'Dit is het besluit van de vorige beurt. Er loopt nu een nieuwe beurt; die heeft nog geen besluit vastgelegd.' }) : null,
    besluitInhoud(b),
    sectie('Aanvragen aan de bewaker in deze beurt',
      beurt == null ? leegte('De beurt van dit besluit staat niet (meer) in de lijst met beurten.')
        : beurt.aanvragen.length ? beurt.aanvragen.map((a) => aanvraagKaart(a, ctx)) : leegte('Geen aanvragen: de trader vroeg de bewaker niets.')),
    el('p', {}, el('button', { type: 'button', class: 'knop-tekst', tekst: 'Bekijk deze beurt stap voor stap', op: { click: () => ctx.naarLive(b.beurt_id) } })),
    bronregel(ctx, 'besluit', 'beurten'));
}
