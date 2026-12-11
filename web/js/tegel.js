// Eén kamer als tegel: kop met de statuszin, tabs, de gekozen weergave en de vaste uurstrook van vandaag.
// Rustig is grijs; bij actie of een probleem krijgt de tegel een gekleurde rand.

import { el, leeg } from './dom.js';
import { aanraakbaar } from './herkomst.js';
import { kamerStatus, NIVEAU_NAAM, tijdlijn } from './afleiden.js';
import { faseNaam, kamerLabel } from './opmaak.js';
import { w } from './delen.js';
import { uurRij, uurAs } from './weergaven/tijdlijn.js';
import * as overzicht from './weergaven/overzicht.js';
import * as tijdlijnWeergave from './weergaven/tijdlijn.js';
import * as grafiek from './weergaven/grafiek.js';
import * as posities from './weergaven/posities.js';
import * as besluit from './weergaven/besluit.js';
import * as live from './weergaven/live.js';
import * as strategie from './weergaven/strategie.js';

export const WEERGAVEN = [
  ['overzicht', 'Overzicht', overzicht],
  ['tijdlijn', 'Tijdlijn', tijdlijnWeergave],
  ['grafiek', 'Grafiek', grafiek],
  ['posities', 'Posities', posities],
  ['besluit', 'Besluit', besluit],
  ['live', 'Live', live],
  ['strategie', 'Strategie', strategie],
];

const onthouden = (id) => { try { return localStorage.getItem(`cockpit.tab.${id}`); } catch { return null; } };
const onthoud = (id, tab) => { try { localStorage.setItem(`cockpit.tab.${id}`, tab); } catch { /* geen opslag: dan niet */ } };

/**
 * app: { stand, verbinding(), monitors(), verslag(kamer, id) }
 */
export function maakTegel(kamerId, app) {
  const ui = { tab: WEERGAVEN.some(([id]) => id === onthouden(kamerId)) ? onthouden(kamerId) : 'overzicht', open: new Set(), uur: null, liveBeurt: null };
  const kop = el('header', { class: 'tegel-kop' });
  const tabs = el('nav', { class: 'tabs', role: 'tablist', 'aria-label': 'Weergaven' });
  const lichaam = el('div', { class: 'tegel-lichaam', role: 'tabpanel', tabindex: '-1' });
  const strook = el('footer', { class: 'tegel-strook' });
  const node = el('article', { class: 'tegel', 'data-kamer': kamerId }, kop, tabs, lichaam, strook);
  let tikkers = [];
  let laatsteStatus = null;

  function kiesTab(tab) {
    ui.tab = tab;
    onthoud(kamerId, tab);
    teken();
    lichaam.scrollTop = 0;
  }

  function teken() {
    const m = app.stand.momentopname();
    const kamer = m?.kamers.find((k) => k.id === kamerId);
    if (!kamer) return;
    const nu = app.stand.nu();
    const status = kamerStatus(kamer, { nu, bronnen: m.bronnen, verbinding: app.verbinding(), monitors: app.monitors() });
    laatsteStatus = status;
    tikkers = [];
    const ctx = {
      kamer, nu, ui, status, lees: status.lees, cijfers: status.cijfers,
      klok: () => app.stand.nu(),
      herteken: teken,
      naarLive: (beurtId) => { ui.liveBeurt = beurtId; kiesTab('live'); },
      verslag: (beurtId) => app.verslag(kamerId, beurtId),
      bronNaam: (id) => app.stand.bron(id)?.naam ?? id,
      /** Tekst die elke seconde ververst (aftellen, leeftijd). */
      tik: (fn) => { const s = el('span', { class: 'tik', tekst: fn() }); tikkers.push([s, fn]); return s; },
    };

    node.className = `tegel tegel-${status.niveau}`;
    leeg(kop).append(
      el('div', { class: 'tegel-titelrij' },
        el('h2', { class: 'tegel-naam', tekst: kamer.naam }),
        el('span', { class: 'tegel-sub' }, kamerLabel(kamer.id), ' · ', w(ctx, 'instellingen', 'Fase', (i) => faseNaam(i.fase)), ' · rekening ', w(ctx, 'rekening', 'Rekening (gemaskeerd)', (r) => r.masker)),
        el('span', { class: `pil pil-${status.niveau}`, tekst: NIVEAU_NAAM[status.niveau] })),
      aanraakbaar(el('p', { class: 'statuszin', tekst: status.zin }), () => ({
        titel: 'Statuszin',
        tekst: status.punten.length ? 'De zwaarste van de aandachtspunten van deze kamer. De cockpit leidt hem af uit:' : 'Geen aandachtspunten: geen noodstop, geen rem in zicht, alle bronnen vers, geen weigering of onvolledige beurt.',
        paden: (status.punten[0]?.blokken ?? []).map((n) => `kamers/${kamerId}/${n}`),
      })));

    leeg(tabs).append(...WEERGAVEN.map(([id, naam]) => el('button', {
      type: 'button', role: 'tab', class: ['tab', ui.tab === id && 'is-actief'], 'aria-selected': String(ui.tab === id), tekst: naam,
      op: { click: () => kiesTab(id) },
    })));

    const scroll = lichaam.scrollTop;
    const weergave = WEERGAVEN.find(([id]) => id === ui.tab)[2];
    let inhoud;
    try {
      inhoud = weergave.teken(ctx);
    } catch (fout) {
      console.error(fout);
      inhoud = el('p', { class: 'leegte is-alarm', tekst: `Deze weergave kan niet getoond worden: de gegevens passen niet (${fout.message}).` });
    }
    leeg(lichaam).append(inhoud);
    for (const d of lichaam.querySelectorAll('details[data-sleutel]')) {
      const sleutel = `${ui.tab}/${d.dataset.sleutel}`;
      d.open = ui.open.has(sleutel);
      d.addEventListener('toggle', () => { if (d.open) ui.open.add(sleutel); else ui.open.delete(sleutel); });
    }
    lichaam.scrollTop = scroll;

    const vandaag = tijdlijn(status.lees, nu, 1)[0];
    leeg(strook).append(
      el('div', { class: 'strook-kop' }, el('span', { tekst: `Vandaag · ${vandaag.label}` }), w(ctx, 'beurten', 'Beurten van vandaag', () => { const n = vandaag.uren.reduce((som, u) => som + u.beurten.length, 0); return `${n} ${n === 1 ? 'beurt' : 'beurten'}`; }, { class: 'zacht' })),
      uurAs(),
      uurRij(vandaag, { compact: true, kies: (u) => { ui.uur = u.u; kiesTab('tijdlijn'); } }));
  }

  return {
    node,
    teken,
    status: () => laatsteStatus,
    tik() { for (const [s, fn] of tikkers) { const t = fn(); if (s.textContent !== t) s.textContent = t; } },
  };
}
