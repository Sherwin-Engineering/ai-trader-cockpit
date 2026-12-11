// Het wolkje bij aanraken: van elke waarde de bron en hoe oud ze is, van elk legenda-woord een korte uitleg.
// Een aanraakbaar element krijgt een beschrijving mee; het wolkje leest pas bij het openen de stand van dat moment.

import { el, leeg } from './dom.js';
import { blokStaat } from './afleiden.js';
import { dagTijd, leeftijd, tijdSec, tussenpoos } from './opmaak.js';

const beschrijvingen = new WeakMap();

/** Maak een element aanraakbaar. `beschrijving` is { titel, paden?: [...], berekening?, tekst?, regels?: [[label, tekst]] } of een functie die dat geeft. */
export function aanraakbaar(node, beschrijving) {
  beschrijvingen.set(node, beschrijving);
  node.classList.add('raak');
  if (!node.hasAttribute('tabindex') && node.tagName !== 'BUTTON') node.setAttribute('tabindex', '0');
  if (node.tagName !== 'BUTTON' && !node.hasAttribute('role')) node.setAttribute('role', 'button');
  return node;
}

const SOORT = { bestand: 'bestand', opdracht: 'opdracht', http: 'webadres', database: 'database' };

function bronDeel(stand, pad) {
  const blok = stand.blok(pad);
  const bron = blok ? stand.bron(blok.bron) : null;
  const s = blokStaat(blok, bron, stand.nu());
  const rijen = [];
  const rij = (label, tekst, klasse) => rijen.push(el('div', { class: ['wolk-rij', klasse] }, el('span', { class: 'wolk-label', tekst: label }), el('span', { class: 'wolk-tekst', tekst })));
  rij('Bron', bron?.naam ?? blok?.bron ?? pad);
  if (bron) rij('Plek', `${SOORT[bron.soort] ?? bron.soort} · ${bron.plek ?? 'plek niet opgegeven'}`);
  if (blok?.gemeten_op) rij('Gemeten', `${dagTijd(blok.gemeten_op)}:${tijdSec(blok.gemeten_op).slice(-2)} · ${leeftijd(s.leeftijd_s)} geleden`);
  if (blok?.gelezen_op) rij('Gelezen', `${tijdSec(blok.gelezen_op)} door de verzamelaar`);
  if (bron) rij('Verversing', `elke ${tussenpoos(bron.verversing_s)} · verouderd na ${tussenpoos(bron.max_leeftijd_s)}`);
  if (s.staat === 'ok') rij('Staat', 'vers', 'is-ok');
  else if (s.staat === 'verouderd') rij('Staat', `verouderd${s.sinds ? ` sinds ${dagTijd(s.sinds)}` : ''}. ${s.melding ?? ''}`.trim(), 'is-letop');
  else rij('Staat', `onbekend. ${s.melding ?? ''}`.trim(), 'is-letop');
  return el('div', { class: 'wolk-bron' }, rijen);
}

function inhoud(stand, b) {
  const delen = [];
  if (b.titel) delen.push(el('div', { class: 'wolk-titel', tekst: b.titel }));
  if (b.tekst) delen.push(el('p', { class: 'wolk-uitleg', tekst: b.tekst }));
  for (const [label, tekst] of b.regels ?? []) delen.push(el('div', { class: 'wolk-rij' }, el('span', { class: 'wolk-label', tekst: label }), el('span', { class: 'wolk-tekst', tekst })));
  if (b.berekening) delen.push(el('p', { class: 'wolk-uitleg' }, el('span', { class: 'wolk-label', tekst: 'Berekend door de cockpit' }), el('br'), b.berekening));
  for (const pad of b.paden ?? []) delen.push(bronDeel(stand, pad));
  return delen;
}

/** Zet het wolkje aan voor de hele pagina. */
export function startWolk(stand) {
  const wolk = el('div', { class: 'wolk', role: 'dialog', 'aria-live': 'polite', hidden: true });
  document.body.append(wolk);
  let open = null; // { beschrijving, anker }

  function plaats(anker) {
    const r = anker.getBoundingClientRect();
    const b = wolk.offsetWidth;
    const h = wolk.offsetHeight;
    const marge = 8;
    let x = Math.min(Math.max(marge, r.left + r.width / 2 - b / 2), window.innerWidth - b - marge);
    let y = r.bottom + 6;
    if (y + h > window.innerHeight - marge) y = Math.max(marge, r.top - h - 6);
    wolk.style.left = `${Math.round(x)}px`;
    wolk.style.top = `${Math.round(y)}px`;
  }

  function vul() {
    const b = typeof open.beschrijving === 'function' ? open.beschrijving() : open.beschrijving;
    leeg(wolk).append(...inhoud(stand, b));
  }

  function sluit() {
    if (!open) return;
    open = null;
    wolk.hidden = true;
  }

  function toon(anker) {
    const beschrijving = beschrijvingen.get(anker);
    if (!beschrijving) return;
    if (open?.anker === anker) return sluit();
    open = { beschrijving, anker };
    wolk.hidden = false;
    vul();
    plaats(anker);
  }

  const zoek = (doel) => {
    for (let n = doel; n && n !== document.body; n = n.parentNode) if (beschrijvingen.has(n)) return n;
    return null;
  };

  document.addEventListener('click', (e) => {
    if (wolk.contains(e.target)) return;
    const anker = zoek(e.target);
    if (anker) toon(anker);
    else sluit();
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') sluit();
    if ((e.key === 'Enter' || e.key === ' ') && beschrijvingen.has(e.target) && e.target.tagName !== 'BUTTON') {
      e.preventDefault();
      toon(e.target);
    }
  });
  window.addEventListener('resize', sluit);

  return {
    /** Elke seconde: de leeftijd in een open wolkje loopt mee. */
    tik() { if (open) vul(); },
    sluit,
  };
}
