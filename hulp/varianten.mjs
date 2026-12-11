// Varianten van een momentopname die allemaal aan het contract voldoen: bronnen weg, bronnen verouderd,
// lege waarden, lege lijsten en willekeurige mengsels daarvan. Hiermee bewijzen de tests dat de voorkant
// bij elke toegestane inhoud "onbekend" of een streepje toont en nergens vastloopt of iets verzint.
// Het schema stuurt: alleen wat het contract leeg toestaat, wordt leeg gemaakt.

/** Volgt $ref en zegt of een plek leeg (null) mag zijn en wat het schema van de inhoud is. */
function vorm(s, schema) {
  while (s?.$ref) s = schema.$defs[s.$ref.split('/').pop()];
  if (!s) return { magLeeg: false, kern: null };
  if (s.anyOf) {
    const delen = s.anyOf.map((d) => vorm(d, schema));
    return { magLeeg: delen.some((d) => d.magLeeg), kern: delen.find((d) => d.kern && d.kern.type !== 'null')?.kern ?? null };
  }
  const soorten = [].concat(s.type ?? []);
  return { magLeeg: soorten.includes('null'), kern: s };
}

/** Loopt waarde en schema samen af. `bezoek` krijgt { ouder, sleutel, waarde, magLeeg, kern }; geeft het false terug, dan gaat de wandeling daar niet dieper. */
function wandel(waarde, s, schema, bezoek) {
  const { kern } = vorm(s, schema);
  if (!kern || waarde == null || typeof waarde !== 'object') return;
  for (const sleutel of Object.keys(waarde)) {
    const sub = Array.isArray(waarde) ? kern.items : kern.properties?.[sleutel] ?? (typeof kern.additionalProperties === 'object' ? kern.additionalProperties : null);
    if (!sub) continue;
    const v = vorm(sub, schema);
    if (bezoek({ ouder: waarde, sleutel, waarde: waarde[sleutel], magLeeg: v.magLeeg, kern: v.kern }) !== false) wandel(waarde[sleutel], sub, schema, bezoek);
  }
}

const isBlok = (x) => x != null && typeof x === 'object' && 'bron' in x && 'staat' in x && 'waarden' in x;
const onbekend = (b) => Object.assign(b, { staat: 'onbekend', gemeten_op: null, melding: 'bestand niet gevonden', waarden: null });
const verouderd = (b) => Object.assign(b, { staat: 'verouderd', melding: 'bron antwoordt niet meer' });
const lijstMagLeeg = (p) => Array.isArray(p.waarde) && p.sleutel !== 'kamers' && !(p.kern?.minItems > 0);

function blokken(m) {
  const uit = Object.entries(m.bovenbalk);
  for (const kamer of m.kamers) for (const [naam, b] of Object.entries(kamer)) if (isBlok(b)) uit.push([naam, b]);
  return uit;
}

/** Vaste reeks "willekeurige" getallen, zodat een mengsel elke keer hetzelfde is. */
function dobbelsteen(zaad) {
  let a = zaad >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Geeft een Map naam → momentopname. `mengsels` is het aantal willekeurige mengsels. */
export function maakVarianten(basis, schema, mengsels = 30) {
  const uit = new Map();
  const variant = (naam, bewerk) => { const m = structuredClone(basis); bewerk(m); uit.set(naam, m); };

  variant('basis', () => {});
  variant('alles-onbekend', (m) => blokken(m).forEach(([, b]) => onbekend(b)));
  variant('alles-verouderd', (m) => blokken(m).forEach(([, b]) => verouderd(b)));
  for (const naam of new Set(blokken(basis).map(([n]) => n))) {
    variant(`onbekend-${naam}`, (m) => blokken(m).forEach(([n, b]) => n === naam && onbekend(b)));
  }
  // De velden van het blok zelf (gemeten_op, melding, waarden) horen bij de staat en blijven hieronder ongemoeid.
  variant('enkele-waarden-leeg', (m) => wandel(m, schema, schema, (p) => {
    if (isBlok(p.ouder)) return true;
    if (p.magLeeg && (p.waarde === null || typeof p.waarde !== 'object')) p.ouder[p.sleutel] = null;
  }));
  variant('alles-leeg-wat-leeg-mag', (m) => wandel(m, schema, schema, (p) => {
    if (isBlok(p.ouder)) return true;
    if (p.magLeeg) { p.ouder[p.sleutel] = null; return false; }
  }));
  variant('lijsten-leeg', (m) => wandel(m, schema, schema, (p) => {
    if (lijstMagLeeg(p)) { p.ouder[p.sleutel] = []; return false; }
  }));
  variant('een-kamer', (m) => { m.kamers = m.kamers.slice(0, 1); });
  variant('geen-kamers', (m) => { m.kamers = []; });
  for (let z = 1; z <= mengsels; z++) {
    const worp = dobbelsteen(z * 7919);
    variant(`mengsel-${String(z).padStart(2, '0')}`, (m) => {
      for (const [, b] of blokken(m)) { const x = worp(); if (x < 0.08) onbekend(b); else if (x < 0.16) verouderd(b); }
      wandel(m, schema, schema, (p) => {
        if (isBlok(p.ouder)) return true;
        if (p.magLeeg && p.waarde !== null && worp() < 0.3) { p.ouder[p.sleutel] = null; return false; }
        if (lijstMagLeeg(p) && worp() < 0.15) { p.ouder[p.sleutel] = []; return false; }
      });
    });
  }
  return uit;
}

/** Tekst die nooit op het scherm hoort: een lege waarde die als code doorlekt. */
export const LEK = /undefined|NaN|\bnull\b|\[object |Invalid Date|Infinity/;
