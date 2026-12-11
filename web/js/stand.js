// De stand: de laatste momentopname plus alles wat de stroom daarna bracht.
// De functies pas…Toe zijn los te gebruiken (ook door de naspeler en de tests).

const BOVENBALK = ['kuma', 'tests', 'meldingen'];
export const KAMERBLOKKEN = ['instellingen', 'klok', 'noodstop', 'bewaker', 'rekening', 'markt', 'posities', 'beurten', 'handelingen', 'vermogensreeks', 'live', 'besluit', 'strategie'];

/** Zoek de plek van een blok: 'bovenbalk/kuma' of 'kamers/demo/rekening'. Geeft { houder, naam, kamer } of null. */
export function vindBlok(m, pad) {
  const delen = String(pad).split('/');
  if (delen[0] === 'bovenbalk' && delen.length === 2 && BOVENBALK.includes(delen[1])) {
    return { houder: m.bovenbalk, naam: delen[1], kamer: null };
  }
  if (delen[0] === 'kamers' && delen.length === 3 && KAMERBLOKKEN.includes(delen[2])) {
    const kamer = m.kamers.find((k) => k.id === delen[1]);
    return kamer ? { houder: kamer, naam: delen[2], kamer: kamer.id } : null;
  }
  return null;
}

/** Alle blokken van een momentopname als [pad, blok]. */
export function alleBlokken(m) {
  const uit = BOVENBALK.map((naam) => [`bovenbalk/${naam}`, m.bovenbalk[naam]]);
  for (const k of m.kamers) for (const naam of KAMERBLOKKEN) uit.push([`kamers/${k.id}/${naam}`, k[naam]]);
  return uit;
}

/** Bericht 'blok': het blok vervangt het oude in zijn geheel. Geeft de plek terug, of null bij een onbekend pad. */
export function pasBlokToe(m, { pad, blok }) {
  const plek = vindBlok(m, pad);
  if (!plek) return null;
  plek.houder[plek.naam] = blok;
  return plek;
}

/** Bericht 'vers': alleen de meettijd schuift op. Geeft het aantal bijgewerkte blokken. */
export function pasVersToe(m, { metingen }) {
  let n = 0;
  for (const meting of metingen) {
    const plek = vindBlok(m, meting.pad);
    if (!plek) continue;
    const blok = plek.houder[plek.naam];
    blok.gemeten_op = meting.gemeten_op;
    blok.gelezen_op = meting.gelezen_op;
    n += 1;
  }
  return n;
}

/** Bericht 'stap': een stap met een bekend nr vervangt de oude, een nieuwe komt erbij. Hoort de stap niet bij de lopende beurt, dan gebeurt er niets. */
export function pasStapToe(m, { kamer, beurt_id, stap }) {
  const k = m.kamers.find((x) => x.id === kamer);
  const live = k?.live?.waarden;
  if (!live || live.beurt_id !== beurt_id) return false;
  const i = live.stappen.findIndex((s) => s.nr === stap.nr);
  if (i >= 0) live.stappen[i] = stap;
  else {
    live.stappen.push(stap);
    live.stappen.sort((a, b) => a.nr - b.nr);
  }
  return true;
}

export const HARTSLAG_GRENS_MS = 45_000;

/** De stand in de browser: bewaart de momentopname, de klok van de server en het laatste levensteken. */
export function maakStand() {
  let m = null;
  let klokVerschil = 0; // klok van de server min de klok van dit apparaat
  let laatsteTeken = null; // klok van dit apparaat bij het laatste bericht
  let stroomOpen = false;
  const luisteraars = new Set();
  const meld = (wat) => { for (const fn of luisteraars) fn(wat); };
  const teken = () => { laatsteTeken = Date.now(); };
  const zetKlok = (serverTijd) => { klokVerschil = Date.parse(serverTijd) - Date.now(); };

  return {
    momentopname: () => m,
    /** De tijd van nu volgens de server, in ms. */
    nu: () => Date.now() + klokVerschil,
    blok: (pad) => { const p = m && vindBlok(m, pad); return p ? p.houder[p.naam] : null; },
    bron: (id) => m?.bronnen?.[id] ?? null,
    luister(fn) { luisteraars.add(fn); return () => luisteraars.delete(fn); },
    /** Is er verbinding? Zo niet: sinds wanneer (servertijd in ms) het stil is. */
    verbinding() {
      if (laatsteTeken == null) return { ok: false, sinds: null, ooit: false };
      const stil = Date.now() - laatsteTeken;
      const ok = stil < HARTSLAG_GRENS_MS;
      return { ok, sinds: ok ? null : laatsteTeken + klokVerschil, ooit: true, stroomOpen };
    },
    zetStroom(open) { stroomOpen = open; meld({ soort: 'verbinding' }); },
    ontvang(soort, data) {
      teken();
      if (soort === 'snapshot') {
        m = data;
        zetKlok(data.server_tijd);
        meld({ soort, kamer: null });
      } else if (!m) {
        return;
      } else if (soort === 'blok') {
        const plek = pasBlokToe(m, data);
        if (plek) meld({ soort, pad: data.pad, kamer: plek.kamer });
      } else if (soort === 'vers') {
        pasVersToe(m, data);
        meld({ soort });
      } else if (soort === 'stap') {
        if (pasStapToe(m, data)) meld({ soort, kamer: data.kamer });
      } else if (soort === 'hartslag') {
        zetKlok(data.server_tijd);
        meld({ soort });
      }
    },
  };
}
