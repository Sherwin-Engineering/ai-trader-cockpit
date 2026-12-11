// Posities en orders: instap, stop en doel, rechtstreeks uit de live bron van de broker.

import { el } from '../dom.js';
import { aanraakbaar } from '../herkomst.js';
import { bronregel, leegte, oudLabel, sectie, veld } from '../delen.js';
import { STIP_UITLEG } from './tijdlijn.js';
import { stipSoort } from '../afleiden.js';
import { getal, ordersoortNaam, prijs, richtingNaam, tijdOfDag, usd, usdTeken } from '../opmaak.js';

const HANDELING = { positie_geopend: 'Positie geopend', limiet_geplaatst: 'Limietorder geplaatst', positie_gesloten: 'Positie gesloten', order_ingetrokken: 'Order ingetrokken' };
const omvang = (x) => `${getal(x.omvang, Number.isInteger(x.omvang) ? 0 : 2)}${x.eenheid ? ` ${x.eenheid}` : ''}`;

/** De prijsladder: stop, instap, koers en doel op één lijn, in de juiste onderlinge afstand. */
function ladder(punten, decimalen) {
  const bekend = punten.filter((p) => p.v != null);
  if (bekend.length < 2) return null;
  const lo = Math.min(...bekend.map((p) => p.v));
  const hi = Math.max(...bekend.map((p) => p.v));
  if (hi === lo) return null;
  const pct = (v) => `${(((v - lo) / (hi - lo)) * 100).toFixed(2)}%`;
  return el('div', { class: 'ladder', 'aria-hidden': 'true' },
    el('div', { class: 'ladder-baan' }, bekend.map((p) => el('span', { class: `ladder-punt ladder-${p.soort}`, stijl: { left: pct(p.v) }, title: `${p.naam} ${prijs(p.v, decimalen)}` }))));
}

function positie(p, ctx, pad) {
  const h = (titel) => ({ titel, paden: [pad] });
  const klasse = p.open_resultaat_usd == null ? '' : p.open_resultaat_usd >= 0 ? 'is-winst' : 'is-verlies';
  return el('article', { class: 'positie' },
    el('header', { class: 'positie-kop' },
      el('div', {}, el('strong', { tekst: p.symbool }), ' ', el('span', { class: `richting richting-${p.richting}`, tekst: richtingNaam(p.richting) }), ' ', el('span', { class: 'zacht', tekst: omvang(p) })),
      aanraakbaar(el('strong', { class: `w positie-resultaat ${klasse}`, tekst: p.open_resultaat_usd == null ? 'onbekend' : usdTeken(p.open_resultaat_usd) }), h('Open resultaat'))),
    ladder([{ soort: 'stop', naam: 'stop', v: p.stop }, { soort: 'instap', naam: 'instap', v: p.instap }, { soort: 'koers', naam: 'koers', v: p.koers }, { soort: 'doel', naam: 'doel', v: p.doel }], p.decimalen),
    el('div', { class: 'positie-velden' },
      veld('Instap', aanraakbaar(el('span', { class: 'w', tekst: prijs(p.instap, p.decimalen) }), h('Instap'))),
      veld('Stop', aanraakbaar(el('span', { class: ['w', p.stop == null && 'is-alarm'], tekst: p.stop == null ? 'geen stop' : prijs(p.stop, p.decimalen) }), h('Stop'))),
      veld('Doel', aanraakbaar(el('span', { class: 'w', tekst: p.doel == null ? 'geen doel' : prijs(p.doel, p.decimalen) }), h('Doel'))),
      veld('Koers nu', aanraakbaar(el('span', { class: 'w', tekst: prijs(p.koers, p.decimalen) }), h('Koers nu'))),
      veld('Risico tot stop', aanraakbaar(el('span', { class: 'w', tekst: p.risico_tot_stop_usd == null ? 'onbekend' : usd(p.risico_tot_stop_usd) }), h('Risico tot de stop')))),
    el('footer', { class: 'positie-voet', tekst: `Geopend ${tijdOfDag(p.geopend_op, ctx.nu)} · ticket ${p.id_masker ?? 'onbekend'}` }));
}

function order(o, ctx, pad) {
  const h = (titel) => ({ titel, paden: [pad] });
  return el('article', { class: 'positie positie-order' },
    el('header', { class: 'positie-kop' },
      el('div', {}, el('strong', { tekst: o.symbool }), ' ', el('span', { class: `richting richting-${o.richting}`, tekst: `${richtingNaam(o.richting)}${ordersoortNaam(o.ordersoort) === 'markt' ? '' : ` · ${ordersoortNaam(o.ordersoort)}`}` }), ' ', el('span', { class: 'zacht', tekst: omvang(o) })),
      el('span', { class: 'zacht', tekst: 'wacht op prijs' })),
    ladder([{ soort: 'stop', naam: 'stop', v: o.stop }, { soort: 'instap', naam: 'orderprijs', v: o.prijs }, { soort: 'doel', naam: 'doel', v: o.doel }], o.decimalen),
    el('div', { class: 'positie-velden' },
      veld('Orderprijs', aanraakbaar(el('span', { class: 'w', tekst: prijs(o.prijs, o.decimalen) }), h('Orderprijs'))),
      veld('Stop', aanraakbaar(el('span', { class: ['w', o.stop == null && 'is-alarm'], tekst: o.stop == null ? 'geen stop' : prijs(o.stop, o.decimalen) }), h('Stop'))),
      veld('Doel', aanraakbaar(el('span', { class: 'w', tekst: o.doel == null ? 'geen doel' : prijs(o.doel, o.decimalen) }), h('Doel'))),
      veld('Risico', aanraakbaar(el('span', { class: 'w', tekst: o.risico_usd == null ? 'onbekend' : usd(o.risico_usd) }), h('Risico van de order'))),
      veld('Geldig tot', aanraakbaar(el('span', { class: 'w', tekst: o.geldig_tot ? tijdOfDag(o.geldig_tot, ctx.nu) : 'tot intrekken' }), h('Geldig tot')))),
    el('footer', { class: 'positie-voet', tekst: `Geplaatst ${tijdOfDag(o.geplaatst_op, ctx.nu)} · ticket ${o.id_masker ?? 'onbekend'}` }));
}

export function teken(ctx) {
  const l = ctx.lees('posities');
  const hand = ctx.lees('handelingen');
  const delen = [oudLabel(ctx, 'posities')];
  if (l.staat === 'onbekend' || !l.w) {
    delen.push(leegte('Posities en orders zijn onbekend: de live bron van de broker geeft geen gegevens. De cockpit toont dan niets in plaats van een oude stand.'));
  } else {
    delen.push(sectie(`Open posities (${l.w.posities.length})`, l.w.posities.length ? l.w.posities.map((p) => positie(p, ctx, l.pad)) : leegte('Geen open posities.')));
    delen.push(sectie(`Wachtende orders (${l.w.orders.length})`, l.w.orders.length ? l.w.orders.map((o) => order(o, ctx, l.pad)) : leegte('Geen wachtende orders.')));
    if (l.w.posities.length || l.w.orders.length) delen.push(el('div', { class: 'ladder-legenda' },
      ['stop', 'instap', 'koers', 'doel'].map((s) => el('span', {}, el('span', { class: `ladder-punt ladder-${s}` }), s === 'instap' ? 'instap of orderprijs' : s === 'koers' ? 'koers nu' : s))));
  }
  const lijst = hand.w ? [...hand.w.handelingen].sort((a, b) => Date.parse(b.tijd) - Date.parse(a.tijd)).slice(0, 12) : null;
  delen.push(sectie(['Laatste handelingen ', oudLabel(ctx, 'handelingen')],
    lijst == null ? leegte('De handelingen zijn onbekend: de bron geeft geen gegevens.')
      : lijst.length ? el('ul', { class: 'detail-lijst' }, lijst.map((s) => el('li', {},
        aanraakbaar(el('span', { class: `stip stip-${stipSoort(s)}` }), { titel: STIP_UITLEG[stipSoort(s)][0], tekst: STIP_UITLEG[stipSoort(s)][1] }), ' ',
        el('span', { tekst: `${tijdOfDag(s.tijd, ctx.nu)} · ${HANDELING[s.soort] ?? s.soort} · ${s.symbool}${s.richting ? ` ${richtingNaam(s.richting)}` : ''}` }),
        s.resultaat_usd != null ? el('strong', { class: s.resultaat_usd >= 0 ? 'is-winst' : 'is-verlies', tekst: ` ${usdTeken(s.resultaat_usd)}` }) : null,
        s.toelichting ? el('span', { class: 'zacht', tekst: ` · ${s.toelichting}` }) : null)))
        : leegte('Nog geen handelingen in de bron.')));
  delen.push(bronregel(ctx, 'posities', 'handelingen'));
  return el('div', { class: 'weergave-posities' }, delen);
}
