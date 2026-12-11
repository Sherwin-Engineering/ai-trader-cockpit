// Het begin: verbind met de bron, bewaak het contract, teken de tegels en houd ze bij.

import { el, leeg } from './dom.js';
import { maakStand } from './stand.js';
import { maakBron, modusUitPagina } from './bron.js';
import { controleer, controleerBericht, versiePast, HOOFDVERSIE } from './contract.js';
import { handtekening, leesBlok, signalen, urgentie } from './afleiden.js';
import { startWolk } from './herkomst.js';
import { maakTegel } from './tegel.js';
import { maakBovenbalk } from './bovenbalk.js';
import { maakMeldingen } from './meldingen.js';
import { tijdOfDag } from './opmaak.js';

const stand = maakStand();
const wolk = startWolk(stand);
const kamersNode = document.getElementById('kamers');
const balkenNode = document.getElementById('balken');
const modus = modusUitPagina();

const tegels = new Map();
const handtekeningen = new Map();
const verslagen = new Map();
let schema = null;
let afwijkingen = [];
let fataal = null;
let bronFout = null;
let vorigeSignalen = new Map();
let wasVerbonden = true;

const meldingen = maakMeldingen({ opWijziging: () => bovenbalk.teken() });

const app = {
  stand,
  meldingen,
  verbinding: () => stand.verbinding(),
  monitors() {
    const m = stand.momentopname();
    return m ? leesBlok(m.bovenbalk, 'kuma', 'bovenbalk/kuma', m.bronnen, stand.nu()).w?.monitors ?? null : null;
  },
  statussen: () => new Map([...tegels].filter(([, t]) => t.status()).map(([id, t]) => [id, t.status()])),
  /** Het beurtverslag van een afgeronde beurt: { staat: 'laden' | 'klaar' | 'geen' | 'fout', verslag, melding }. */
  verslag(kamer, id) {
    const sleutel = `${kamer}/${id}`;
    const oud = verslagen.get(sleutel);
    if (oud && (oud.staat === 'klaar' || oud.staat === 'laden' || Date.now() - oud.op < 30_000)) return oud;
    verslagen.set(sleutel, { staat: 'laden' });
    bron.beurtverslag(kamer, id).then((v) => {
      if (!v) return { staat: 'geen', op: Date.now() };
      if (!versiePast(v.contract)) return { staat: 'fout', op: Date.now(), melding: `contract ${v.contract} past niet bij deze voorkant` };
      const fouten = controleer(v, schema.$defs.beurtverslag, schema);
      return fouten.length ? { staat: 'fout', op: Date.now(), melding: `wijkt af van het contract (${fouten[0]})` } : { staat: 'klaar', verslag: v };
    }, (fout) => ({ staat: 'fout', op: Date.now(), melding: fout.message })).then((uitkomst) => {
      verslagen.set(sleutel, uitkomst);
      tegels.get(kamer)?.teken();
    });
    return verslagen.get(sleutel);
  },
};

const bovenbalk = maakBovenbalk(app);
document.getElementById('bovenbalk').replaceWith(bovenbalk.node);
bovenbalk.node.id = 'bovenbalk';

// ---------------------------------------------------------------- balken boven de tegels

function tekenBalken() {
  const m = stand.momentopname();
  const v = stand.verbinding();
  const balken = [];
  if (fataal) balken.push(el('div', { class: 'melding melding-alarm', role: 'alert' }, el('strong', { tekst: 'De cockpit toont niets. ' }), fataal));
  if (m?.voorbeeld) balken.push(el('div', { class: 'melding melding-voorbeeld' }, el('strong', { tekst: 'Voorbeelddata, niet live. ' }), 'Alles op dit scherm komt uit de voorbeeldbestanden en zegt niets over de echte kamers.'));
  if (bronFout) balken.push(el('div', { class: 'melding melding-alarm', role: 'alert', tekst: bronFout }));
  if (!m && !fataal && !bronFout) balken.push(el('div', { class: 'melding', tekst: modus === 'voorbeeld' ? 'Voorbeelddata laden…' : 'Verbinden met de verzamelaar…' }));
  if (m && !v.ok) {
    balken.push(el('div', { class: 'melding melding-alarm', role: 'alert' },
      el('strong', { tekst: `Geen verbinding met de verzamelaar${v.sinds ? ` sinds ${tijdOfDag(v.sinds, stand.nu())}` : ''}. ` }),
      'Alles hieronder is de stand van dat moment. De cockpit probeert vanzelf opnieuw te verbinden.'));
  }
  if (m && !fataal && m.kamers.length === 0) {
    balken.push(el('div', { class: 'melding melding-alarm', role: 'alert' }, el('strong', { tekst: 'De verzamelaar meldt geen enkele kamer. ' }), 'Er is niets te tonen. Controleer het instellingenbestand van de verzamelaar.'));
  }
  if (afwijkingen.length) {
    balken.push(el('details', { class: 'melding melding-alarm', role: 'alert' },
      el('summary', {}, el('strong', { tekst: `De gegevens wijken af van contract ${HOOFDVERSIE}.x. ` }), `${afwijkingen.length} ${afwijkingen.length === 1 ? 'afwijking' : 'afwijkingen'}; wat hieronder staat kan onvolledig zijn.`),
      el('ul', {}, afwijkingen.slice(0, 30).map((a) => el('li', { tekst: a })))));
  }
  leeg(balkenNode).append(...balken);
}

// ---------------------------------------------------------------- tegels

function tekenAlles() {
  const m = stand.momentopname();
  if (!m || fataal) { leeg(kamersNode); tegels.clear(); bovenbalk.teken(); tekenBalken(); return; }
  const kamers = [...m.kamers].sort((a, b) => a.volgorde - b.volgorde);
  for (const id of [...tegels.keys()]) if (!kamers.some((k) => k.id === id)) { tegels.get(id).node.remove(); tegels.delete(id); }
  for (const k of kamers) {
    if (!tegels.has(k.id)) tegels.set(k.id, maakTegel(k.id, app));
    const t = tegels.get(k.id);
    kamersNode.append(t.node); // zet (opnieuw) in de vaste volgorde
    t.teken();
  }
  naTekenen();
  tekenBalken();
}

/** Na elke tekenbeurt: de rangorde voor de telefoon en de bovenbalk. */
function naTekenen() {
  const m = stand.momentopname();
  if (!m) return;
  const statussen = app.statussen();
  const kamers = m.kamers.filter((k) => statussen.has(k.id));
  urgentie(kamers, statussen).forEach((k, i) => tegels.get(k.id).node.style.setProperty('--urgentie', String(i)));
  const ctx = { nu: stand.nu(), bronnen: m.bronnen, verbinding: stand.verbinding(), monitors: app.monitors() };
  for (const k of m.kamers) handtekeningen.set(k.id, handtekening(k, ctx));
  bovenbalk.teken();
}

let vuil = new Set();
let gepland = false;
function plan(kamer) {
  vuil.add(kamer ?? '*');
  if (gepland) return;
  gepland = true;
  requestAnimationFrame(() => {
    gepland = false;
    const wat = vuil;
    vuil = new Set();
    if (wat.has('*')) return tekenAlles();
    for (const id of wat) tegels.get(id)?.teken();
    naTekenen();
  });
}

// ---------------------------------------------------------------- signalen

function controleerSignalen() {
  const m = stand.momentopname();
  if (!m || fataal) return;
  const nu = stand.nu();
  const v = stand.verbinding();
  let huidige;
  if (v.ok) {
    huidige = signalen(m, { nu, verbinding: v });
    vorigeSignalen = huidige;
  } else {
    // Zonder verbinding veroudert alles vanzelf; dat is één signaal, niet twintig.
    huidige = new Map(vorigeSignalen);
    huidige.set('verbinding', { kamer: null, niveau: 'alarm', titel: 'Cockpit', tekst: `Geen verbinding met de verzamelaar${v.sinds ? ` sinds ${tijdOfDag(v.sinds, nu)}` : ''}.` });
  }
  meldingen.verwerk(huidige, nu);
}

// ---------------------------------------------------------------- berichten

function ontvang(soort, data) {
  if (!schema || fataal) return;
  if (soort === 'snapshot') {
    if (!versiePast(data?.contract)) {
      fataal = `De verzamelaar spreekt contract ${data?.contract ?? 'onbekend'}; deze voorkant kent alleen ${HOOFDVERSIE}.x. Werk de voorkant of de verzamelaar bij.`;
      return tekenAlles();
    }
    afwijkingen = controleerBericht(soort, data, schema);
  } else {
    const fouten = controleerBericht(soort, data, schema);
    if (fouten.length) {
      afwijkingen = [...afwijkingen, ...fouten.map((f) => `${soort}: ${f}`)].slice(-50);
      tekenBalken();
      return; // een bericht buiten het contract wordt niet toegepast
    }
  }
  stand.ontvang(soort, data);
  controleerSignalen();
}

stand.luister((wat) => {
  if (wat.soort === 'snapshot' || wat.soort === 'verbinding') plan(null);
  else if (wat.soort === 'blok') plan(wat.kamer ?? null); // de bovenbalk raakt alle tegels (Kuma per kamer)
  else if (wat.soort === 'stap') plan(wat.kamer);
});

let bron = null;
tekenBalken();
bovenbalk.teken();

fetch('contract/cockpit-v1.schema.json', { cache: 'no-store' }).then((r) => {
  if (!r.ok) throw new Error(String(r.status));
  return r.json();
}).then((s) => {
  schema = s;
  bron = maakBron(modus, {
    bericht: ontvang,
    stroom: (open) => stand.zetStroom(open),
    fout: (tekst) => { bronFout = tekst; tekenBalken(); },
  });
}, (fout) => {
  fataal = `Het contract kon niet geladen worden (${fout.message}).`;
  tekenBalken();
});

// ---------------------------------------------------------------- de tijd

let tel = 0;
setInterval(() => {
  tel += 1;
  for (const t of tegels.values()) t.tik();
  bovenbalk.tik();
  wolk.tik();
  const m = stand.momentopname();
  if (!m || fataal) return;
  const verbonden = stand.verbinding().ok;
  if (verbonden !== wasVerbonden) {
    wasVerbonden = verbonden;
    controleerSignalen();
    plan(null);
    return;
  }
  if (tel % 5 === 0) {
    // Wordt een bron oud of loopt een beurt vast, dan verandert de tegel ook zonder nieuw bericht.
    const ctx = { nu: stand.nu(), bronnen: m.bronnen, verbinding: stand.verbinding(), monitors: app.monitors() };
    let veranderd = false;
    for (const k of m.kamers) if (handtekeningen.get(k.id) !== handtekening(k, ctx)) { veranderd = true; plan(k.id); }
    if (veranderd) controleerSignalen();
  }
}, 1000);

document.addEventListener('visibilitychange', () => { if (!document.hidden) plan(null); });
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') bovenbalk.sluit(); });
