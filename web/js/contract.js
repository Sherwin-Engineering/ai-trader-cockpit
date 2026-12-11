// Controle van gegevens tegen het contract (web/contract/cockpit-v1.schema.json).
// Klein en zonder afhankelijkheden: kent alleen de onderdelen van JSON Schema die het contract gebruikt.
// Werkt in de browser en in Node (tests).

export const HOOFDVERSIE = 1;

function soortVan(w) {
  if (w === null) return 'null';
  if (Array.isArray(w)) return 'array';
  if (typeof w === 'number') return Number.isInteger(w) ? 'integer' : 'number';
  return typeof w; // string, boolean, object
}

function past(type, soort) {
  return type === soort || (type === 'number' && soort === 'integer');
}

function zoek(schema, wortel) {
  let s = schema;
  let stappen = 0;
  while (s && s.$ref) {
    if (++stappen > 20) throw new Error('kringverwijzing in schema');
    const pad = s.$ref.replace(/^#\//, '').split('/');
    let doel = wortel;
    for (const deel of pad) doel = doel?.[deel];
    if (!doel) throw new Error('onbekende verwijzing ' + s.$ref);
    s = doel;
  }
  return s;
}

/**
 * Controleer `waarde` tegen `schema`. Geeft een lijst afwijkingen terug ([] = voldoet).
 * @param {object} wortel het hele schemabestand (voor $ref)
 */
export function controleer(waarde, schema, wortel = schema, pad = '', fouten = [], max = 50) {
  if (fouten.length >= max) return fouten;
  const s = zoek(schema, wortel);
  if (s.anyOf) {
    const goed = s.anyOf.some((optie) => controleer(waarde, optie, wortel, pad, [], 1).length === 0);
    if (!goed) fouten.push(`${pad || '(wortel)'}: past bij geen van de toegestane vormen`);
    return fouten;
  }
  const soort = soortVan(waarde);
  if (s.type) {
    const types = Array.isArray(s.type) ? s.type : [s.type];
    if (!types.some((t) => past(t, soort))) {
      fouten.push(`${pad || '(wortel)'}: verwacht ${types.join(' of ')}, kreeg ${soort}`);
      return fouten;
    }
  }
  if (s.enum && !s.enum.includes(waarde)) {
    fouten.push(`${pad}: '${waarde}' is geen toegestane waarde (${s.enum.filter((e) => e !== null).join(', ')})`);
  }
  if (soort === 'string' && s.pattern && !new RegExp(s.pattern, 'u').test(waarde)) {
    fouten.push(`${pad}: '${waarde}' heeft niet de afgesproken vorm`);
  }
  if (soort === 'integer' || soort === 'number') {
    if (!Number.isFinite(waarde)) fouten.push(`${pad}: geen eindig getal`);
    if (s.minimum != null && waarde < s.minimum) fouten.push(`${pad}: ${waarde} is kleiner dan ${s.minimum}`);
    if (s.maximum != null && waarde > s.maximum) fouten.push(`${pad}: ${waarde} is groter dan ${s.maximum}`);
  }
  if (soort === 'array' && s.items) {
    waarde.forEach((item, i) => controleer(item, s.items, wortel, `${pad}[${i}]`, fouten, max));
  }
  if (soort === 'object') {
    const eigen = s.properties || {};
    for (const naam of s.required || []) {
      if (!(naam in waarde)) fouten.push(`${pad}${pad ? '.' : ''}${naam}: ontbreekt`);
    }
    for (const [naam, inhoud] of Object.entries(waarde)) {
      const sub = `${pad}${pad ? '.' : ''}${naam}`;
      if (naam in eigen) controleer(inhoud, eigen[naam], wortel, sub, fouten, max);
      else if (s.additionalProperties === false) fouten.push(`${sub}: onbekend veld`);
      else if (s.additionalProperties && typeof s.additionalProperties === 'object') {
        controleer(inhoud, s.additionalProperties, wortel, sub, fouten, max);
      }
    }
  }
  return fouten;
}

/** Controleer een hele momentopname, inclusief de afspraken die een schema niet kan uitdrukken. */
export function controleerMomentopname(m, schema) {
  const fouten = controleer(m, schema);
  if (fouten.length) return fouten;
  const blokken = [];
  for (const [naam, blok] of Object.entries(m.bovenbalk)) blokken.push([`bovenbalk.${naam}`, naam, blok]);
  const ids = new Set();
  m.kamers.forEach((k, i) => {
    if (ids.has(k.id)) fouten.push(`kamers[${i}].id: '${k.id}' komt twee keer voor`);
    ids.add(k.id);
    for (const [naam, blok] of Object.entries(k)) {
      if (blok && typeof blok === 'object' && 'bron' in blok) blokken.push([`kamers[${i}].${naam}`, naam, blok]);
    }
  });
  for (const [pad, naam, blok] of blokken) {
    if (!(blok.bron in m.bronnen)) fouten.push(`${pad}.bron: '${blok.bron}' staat niet in bronnen`);
    const leegMag = schema.$defs[`blok_${naam}`]?.['x-leeg-mag'] === true;
    if (blok.staat === 'onbekend' && blok.waarden !== null) fouten.push(`${pad}: staat 'onbekend' maar toch waarden`);
    if (blok.staat !== 'onbekend' && blok.waarden === null && !leegMag) fouten.push(`${pad}: geen waarden terwijl de staat '${blok.staat}' is`);
    if (blok.staat !== 'onbekend' && blok.gemeten_op === null) fouten.push(`${pad}.gemeten_op: ontbreekt bij staat '${blok.staat}'`);
    if (blok.staat !== 'ok' && !blok.melding) fouten.push(`${pad}.melding: ontbreekt bij staat '${blok.staat}'`);
  }
  return fouten;
}

/** Hoort deze versie bij de hoofdversie die deze voorkant kent? */
export function versiePast(versie) {
  return typeof versie === 'string' && Number(versie.split('.')[0]) === HOOFDVERSIE;
}

/** Het deelschema voor een blok op een pad uit de stroom ('kamers/demo/live' of 'bovenbalk/kuma'). */
export function blokSchema(pad, schema) {
  const naam = pad.split('/').pop();
  return schema.$defs[`blok_${naam}`] || null;
}

/** Controleer één bericht uit de stroom: 'snapshot', 'blok', 'vers', 'stap' of 'hartslag'. */
export function controleerBericht(soort, data, schema) {
  if (soort === 'snapshot') return controleerMomentopname(data, schema);
  const vorm = schema.$defs[`stroom_${soort}`];
  if (!vorm) return [`onbekend stroombericht '${soort}'`];
  const fouten = controleer(data, vorm, schema);
  if (!fouten.length && soort === 'blok') {
    const deel = blokSchema(data.pad, schema);
    if (!deel) fouten.push(`pad: onbekend blok '${data.pad}'`);
    else controleer(data.blok, deel, schema, 'blok', fouten);
  }
  return fouten;
}
