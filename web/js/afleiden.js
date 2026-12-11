// Alles wat de voorkant zelf afleidt uit het contract (CONTRACT.md §5). Zuivere functies: geen scherm, geen klok.
// De tijd van nu komt altijd van buiten (de klok van de server).

import { KAMERBLOKKEN } from './stand.js';
import { aanvraagKort, kamerLabel, leeftijd, nlDelen, tijdOfDag, usd, usdTeken, eindstatusNaam, gereedschapNaam, dag } from './opmaak.js';

const ms = (t) => (t == null ? null : Date.parse(t));
const UUR = 3_600_000;

// ---------------------------------------------------------------- vers, verouderd, onbekend

/** De staat van een blok op dit moment: wat de verzamelaar zegt, aangescherpt met de leeftijd van de meting. */
export function blokStaat(blok, bron, nuMs) {
  if (!blok || blok.staat === 'onbekend') {
    return { staat: 'onbekend', sinds: null, leeftijd_s: null, melding: blok?.melding ?? 'Geen gegevens van deze bron.' };
  }
  const gemeten = ms(blok.gemeten_op);
  const leeftijd_s = gemeten == null ? null : (nuMs - gemeten) / 1000;
  const teOud = bron && leeftijd_s != null && leeftijd_s > bron.max_leeftijd_s;
  if (blok.staat === 'verouderd' || teOud) {
    const melding = blok.staat === 'verouderd' && blok.melding ? blok.melding : `Laatste meting is ouder dan ${bron?.max_leeftijd_s} s.`;
    return { staat: 'verouderd', sinds: gemeten, leeftijd_s, melding };
  }
  return { staat: 'ok', sinds: gemeten, leeftijd_s, melding: null };
}

/** Lees één blok van een kamer: { naam, pad, blok, bron, w (waarden of null), staat, sinds, leeftijd_s, melding }. */
export function leesBlok(houder, naam, pad, bronnen, nuMs) {
  const blok = houder?.[naam] ?? null;
  const bron = blok ? bronnen?.[blok.bron] ?? null : null;
  const s = blokStaat(blok, bron, nuMs);
  return { naam, pad, blok, bron, w: s.staat === 'onbekend' ? null : blok.waarden, ...s };
}

/** Een lezer voor alle blokken van één kamer. */
export function lezer(kamer, bronnen, nuMs) {
  const cache = new Map();
  return (naam) => {
    if (!cache.has(naam)) cache.set(naam, leesBlok(kamer, naam, `kamers/${kamer.id}/${naam}`, bronnen, nuMs));
    return cache.get(naam);
  };
}

// ---------------------------------------------------------------- geld

/** De afgeleide bedragen. Alles is null zodra een bouwsteen ontbreekt: nooit een gok. */
export function cijfers(lees) {
  const r = lees('rekening').w;
  const i = lees('instellingen').w;
  const b = lees('bewaker').w;
  const vermogen = r?.vermogen ?? null;
  const start = i?.startsaldo_usd ?? null;
  const totaal = vermogen != null && start != null ? vermogen - start : null;
  const vandaag = vermogen != null && r?.dagstart_vermogen != null ? vermogen - r.dagstart_vermogen : null;
  const doel = i?.doel_usd ?? null;
  const dagrem = b?.dagrem_usd ?? null;
  const totaalrem = b?.totaalrem_usd ?? null;
  const fractie = b?.waarschuw_fractie ?? null;
  const ruimteDag = dagrem != null && vandaag != null ? dagrem + vandaag : null;
  const ruimteTotaal = totaalrem != null && totaal != null ? totaalrem + totaal : null;
  const verbruik = (verlies, rem) => (verlies == null || !rem ? null : Math.max(0, -verlies) / rem);
  const verbruikDag = verbruik(vandaag, dagrem);
  const verbruikTotaal = verbruik(totaal, totaalrem);
  return {
    vermogen, start, totaal, vandaag, doel,
    nogTotDoel: doel != null && totaal != null ? doel - totaal : null,
    dagrem, totaalrem, ruimteDag, ruimteTotaal, verbruikDag, verbruikTotaal,
    dagremGeraakt: ruimteDag != null && ruimteDag <= 0,
    totaalremGeraakt: ruimteTotaal != null && ruimteTotaal <= 0,
    dagremBijna: fractie != null && verbruikDag != null && verbruikDag >= fractie,
    totaalremBijna: fractie != null && verbruikTotaal != null && verbruikTotaal >= fractie,
  };
}

// ---------------------------------------------------------------- beurten

export function beurtenVan(lees) {
  const w = lees('beurten').w;
  return w ? [...w.beurten].sort((a, b) => ms(a.gestart_op ?? a.gepland_op) - ms(b.gestart_op ?? b.gepland_op)) : [];
}

export function lopendeBeurt(lees) {
  return beurtenVan(lees).findLast((b) => b.staat === 'loopt') ?? null;
}

export function laatsteAfgerond(lees) {
  return beurtenVan(lees).findLast((b) => b.staat !== 'loopt') ?? null;
}

export const weigeringen = (beurt) => (beurt?.aanvragen ?? []).filter((a) => a.toegestaan === false);

/** Loopt de beurt langer dan de klok toestaat? Geeft { duur_s, max_s } of null. */
export function vastgelopen(lees, nuMs) {
  const live = lees('live').w;
  const max = lees('klok').w?.max_beurtduur_s ?? null;
  const beurt = lopendeBeurt(lees);
  const start = ms(live?.gestart_op ?? beurt?.gestart_op);
  if (start == null || max == null) return null;
  const duur_s = (nuMs - start) / 1000;
  return duur_s > max ? { duur_s, max_s: max } : null;
}

/**
 * Wijkt het model van de lopende of laatste beurt af van de instellingen?
 * `verwacht` is waar als de instellingen ná de start van die beurt zijn gewijzigd: dan geldt het nieuwe model pas vanaf de volgende beurt.
 */
export function modelAfwijking(lees) {
  const i = lees('instellingen').w;
  if (!i || i.model == null) return null;
  const live = lees('live').w;
  const beurt = live ? { id: live.beurt_id, gestart_op: live.gestart_op, model: live.model, redeneerniveau: live.redeneerniveau } : beurtenVan(lees).at(-1);
  if (!beurt || beurt.model == null) return null;
  const gelijk = beurt.model === i.model && (beurt.redeneerniveau ?? null) === (i.redeneerniveau ?? null);
  if (gelijk) return null;
  const verwacht = i.gewijzigd_op != null && beurt.gestart_op != null && ms(i.gewijzigd_op) > ms(beurt.gestart_op);
  return {
    ingesteld: { model: i.model, redeneerniveau: i.redeneerniveau },
    beurt: { id: beurt.id, gestart_op: beurt.gestart_op, model: beurt.model, redeneerniveau: beurt.redeneerniveau },
    verwacht,
  };
}

// ---------------------------------------------------------------- statuszin en kleur van de tegel

export const NIVEAUS = ['alarm', 'doel', 'let_op', 'actie', 'rustig'];
export const NIVEAU_NAAM = { alarm: 'Alarm', doel: 'Doel bereikt', let_op: 'Let op', actie: 'Bezig', rustig: 'Rustig' };
const BLOKNAAM = {
  instellingen: 'instellingen', klok: 'uurklok', noodstop: 'noodstop', bewaker: 'bewaker', rekening: 'rekening', markt: 'markt',
  posities: 'posities', beurten: 'beurten', handelingen: 'handelingen', vermogensreeks: 'vermogensreeks', live: 'live', besluit: 'besluit', strategie: 'strategie',
};
export const blokNaam = (naam) => BLOKNAAM[naam] ?? naam;

/**
 * De punten van aandacht van één kamer, zwaarste eerst. Het eerste punt bepaalt de statuszin en de kleur van de tegel.
 * ctx: { nu, bronnen, verbinding: { ok, sinds }, monitors: [...] | null }
 */
export function kamerStatus(kamer, ctx) {
  const lees = lezer(kamer, ctx.bronnen, ctx.nu);
  const punten = [];
  const punt = (niveau, code, tekst, blokken = [], sleutel = code) => punten.push({ niveau, code, tekst, blokken, sleutel: `${kamer.id}:${sleutel}` });
  const c = cijfers(lees);

  // Rood
  if (ctx.verbinding && !ctx.verbinding.ok) {
    punt('alarm', 'geen_verbinding', ctx.verbinding.sinds ? `Geen verbinding met de verzamelaar sinds ${tijdOfDag(ctx.verbinding.sinds, ctx.nu)}.` : 'Geen verbinding met de verzamelaar.');
  }
  const noodstop = lees('noodstop').w;
  if (noodstop?.actief) {
    punt('alarm', 'noodstop', `Noodstop staat aan${noodstop.sinds ? ` sinds ${tijdOfDag(noodstop.sinds, ctx.nu)}` : ''}.`, ['noodstop'], `noodstop:${noodstop.sinds ?? ''}`);
  }
  if (c.dagremGeraakt) punt('alarm', 'dagrem_geraakt', `Dagrem geraakt: vandaag ${usdTeken(c.vandaag)}, de rem ligt op ${usd(-c.dagrem, 0)}.`, ['rekening', 'bewaker']);
  if (c.totaalremGeraakt) punt('alarm', 'totaalrem_geraakt', `Totaalrem geraakt: totaal ${usdTeken(c.totaal)}, de rem ligt op ${usd(-c.totaalrem, 0)}.`, ['rekening', 'instellingen', 'bewaker']);
  const bewaker = lees('bewaker').w;
  if (bewaker && bewaker.actief === false) {
    punt('alarm', 'bewaker_weg', `Bewaker is niet actief${bewaker.laatste_teken ? ` (laatste teken ${tijdOfDag(bewaker.laatste_teken, ctx.nu)})` : ''}.`, ['bewaker']);
  }
  for (const mon of (ctx.monitors ?? []).filter((x) => x.kamer === kamer.id && x.staat === 'neer')) {
    punt('alarm', 'kuma_neer', `Kuma: ${mon.naam} is neer${mon.sinds ? ` sinds ${tijdOfDag(mon.sinds, ctx.nu)}` : ''}.`, [], `kuma:${mon.id}`);
  }

  // Goud
  if (bewaker?.doelslot_bereikt_op) {
    punt('doel', 'doelslot', `Doel bereikt: het doelslot sloot alles op ${tijdOfDag(bewaker.doelslot_bereikt_op, ctx.nu)}.`, ['bewaker'], `doelslot:${bewaker.doelslot_bereikt_op}`);
  }

  // Oranje
  const onbekend = KAMERBLOKKEN.filter((n) => lees(n).staat === 'onbekend');
  const verouderd = KAMERBLOKKEN.filter((n) => lees(n).staat === 'verouderd');
  if (onbekend.length) punt('let_op', 'bron_onbekend', `Onbekend: ${onbekend.map(blokNaam).join(', ')}. De bron geeft geen gegevens.`, onbekend);
  if (verouderd.length) {
    const eerste = lees(verouderd[0]);
    const sinds = eerste.sinds ? ` sinds ${tijdOfDag(eerste.sinds, ctx.nu)}` : '';
    punt('let_op', 'bron_verouderd', verouderd.length === 1 ? `Verouderd: ${blokNaam(verouderd[0])}${sinds}.` : `Verouderd: ${verouderd.map(blokNaam).join(', ')}.`, verouderd);
  }
  const vast = vastgelopen(lees, ctx.nu);
  if (vast) punt('let_op', 'vastgelopen', `Beurt loopt al ${leeftijd(vast.duur_s)}; de klok rekent op hooguit ${leeftijd(vast.max_s)}.`, ['live', 'klok']);
  if (c.dagremBijna && !c.dagremGeraakt) punt('let_op', 'dagrem_bijna', `Dagrem bijna geraakt: nog ${usd(c.ruimteDag)} ruimte.`, ['rekening', 'bewaker']);
  if (c.totaalremBijna && !c.totaalremGeraakt) punt('let_op', 'totaalrem_bijna', `Totaalrem bijna geraakt: nog ${usd(c.ruimteTotaal)} ruimte.`, ['rekening', 'instellingen', 'bewaker']);
  const laatste = beurtenVan(lees).at(-1) ?? null;
  const afgerond = laatsteAfgerond(lees);
  const geweigerd = [...weigeringen(laatste), ...(afgerond && afgerond !== laatste ? weigeringen(afgerond) : [])];
  if (geweigerd.length) {
    const a = geweigerd.at(-1);
    punt('let_op', 'weigering', `Bewaker weigerde ${aanvraagKort(a)} om ${tijdOfDag(a.tijd, ctx.nu)}: ${a.reden ?? a.code ?? 'geen reden gegeven'}`, ['beurten'], `weigering:${a.id}`);
  }
  if (afgerond?.staat === 'onvolledig') {
    punt('let_op', 'onvolledig', `Laatste beurt was onvolledig (${afgerond.eindstatus ?? 'geen eindstatus'}), geëindigd ${tijdOfDag(afgerond.geeindigd_op ?? afgerond.gestart_op, ctx.nu)}.`, ['beurten'], `onvolledig:${afgerond.id}`);
  }
  const klok = lees('klok').w;
  if (klok && klok.aan === false) punt('let_op', 'klok_uit', 'Uurklok staat uit: er starten geen beurten.', ['klok']);
  const afwijking = modelAfwijking(lees);
  if (afwijking && !afwijking.verwacht) {
    punt('let_op', 'model_wijkt_af', `Beurt draaide op ${afwijking.beurt.model} ${afwijking.beurt.redeneerniveau ?? ''}, ingesteld is ${afwijking.ingesteld.model} ${afwijking.ingesteld.redeneerniveau ?? ''}.`.replace(/ +([,.])/g, '$1'), ['instellingen', 'beurten']);
  }

  // Blauw
  const live = lees('live').w;
  const loopt = lopendeBeurt(lees);
  if (live || loopt) {
    const start = ms(live?.gestart_op ?? loopt?.gestart_op);
    const stap = live?.stappen?.at(-1);
    const bezigMet = stap ? `, ${stap.staat === 'bezig' ? 'bezig met' : 'laatste stap'}: ${gereedschapNaam(stap.gereedschap).toLowerCase()}` : '';
    punt('actie', 'beurt_loopt', `Beurt loopt${start != null ? ` ${leeftijd((ctx.nu - start) / 1000)}` : ''}${bezigMet}.`, ['live', 'beurten']);
  }

  punten.sort((a, b) => NIVEAUS.indexOf(a.niveau) - NIVEAUS.indexOf(b.niveau));

  if (!punten.length) {
    const p = lees('posities').w;
    const delen = [];
    if (p) {
      if (p.posities.length) delen.push(`${p.posities.length} ${p.posities.length === 1 ? 'positie' : 'posities'} open`);
      if (p.orders.length) delen.push(`${p.orders.length} ${p.orders.length === 1 ? 'order wacht' : 'orders wachten'}`);
      if (!delen.length) delen.push('geen posities');
    }
    return { niveau: 'rustig', zin: `Alles rustig${delen.length ? `, ${delen.join(' en ')}` : ''}.`, punten: [], lees, cijfers: c };
  }
  return { niveau: punten[0].niveau, zin: punten[0].tekst, punten, lees, cijfers: c };
}

/** Rangorde voor de telefoon: zwaarste kamer eerst, daarna de vaste volgorde. */
export function urgentie(kamers, statussen) {
  return [...kamers].sort((a, b) => NIVEAUS.indexOf(statussen.get(a.id).niveau) - NIVEAUS.indexOf(statussen.get(b.id).niveau) || a.volgorde - b.volgorde);
}

/** Samenvatting boven de tegels: "1 alarm · 1 bezig · 1 rustig". */
export function samenvatting(statussen) {
  const telling = new Map();
  for (const s of statussen.values()) telling.set(s.niveau, (telling.get(s.niveau) ?? 0) + 1);
  return NIVEAUS.filter((n) => telling.has(n)).map((n) => ({ niveau: n, aantal: telling.get(n), naam: NIVEAU_NAAM[n].toLowerCase() }));
}

/** Verandert er iets aan wat de tegel toont zonder dat er een bericht kwam (alleen door de tijd)? */
export function handtekening(kamer, ctx) {
  const s = kamerStatus(kamer, ctx);
  return KAMERBLOKKEN.map((n) => s.lees(n).staat[0]).join('') + '|' + s.punten.map((p) => p.sleutel).join(',');
}

// ---------------------------------------------------------------- tijdlijn

const uurVan = (t) => Math.floor(ms(t) / UUR) * UUR;

/** Wat voor bolletje een handeling krijgt. */
export function stipSoort(h) {
  if (h.soort === 'positie_geopend') return 'geopend';
  if (h.soort === 'limiet_geplaatst') return 'limiet';
  if (h.soort === 'order_ingetrokken') return 'ingetrokken';
  if (h.soort === 'positie_gesloten') return h.resultaat_usd == null ? 'gesloten' : h.resultaat_usd >= 0 ? 'winst' : 'verlies';
  return 'anders';
}

/** De soort van een uurblok uit de beurten van dat uur. */
export function blokSoort(beurten) {
  if (beurten.some((b) => weigeringen(b).length)) return 'geweigerd';
  if (beurten.some((b) => b.staat === 'onvolledig')) return 'onvolledig';
  if (beurten.some((b) => b.staat === 'klaar')) return 'klaar';
  return 'loopt';
}

/**
 * De tijdlijn: de laatste `dagen` Nederlandse dagen, elk met zijn uren.
 * Een uur is: toekomst · geen (geen gegevens) · overgeslagen · klaar · onvolledig · geweigerd, en `loopt` als er nu een beurt bezig is.
 */
export function tijdlijn(lees, nuMs, dagen = 3) {
  const beurtenBlok = lees('beurten');
  const perUur = new Map();
  const overslag = new Map();
  for (const b of beurtenVan(lees)) {
    const u = uurVan(b.gepland_op ?? b.gestart_op);
    if (!perUur.has(u)) perUur.set(u, []);
    perUur.get(u).push(b);
  }
  for (const o of beurtenBlok.w?.overgeslagen ?? []) overslag.set(uurVan(o.uur), o);
  const stippen = new Map();
  for (const h of lees('handelingen').w?.handelingen ?? []) {
    const u = uurVan(h.tijd);
    if (!stippen.has(u)) stippen.set(u, []);
    stippen.get(u).push({ ...h, stip: stipSoort(h) });
  }

  const ditUur = Math.floor(nuMs / UUR) * UUR;
  const vandaag = nlDelen(nuMs).datum;
  const uren = [];
  // terug tot er `dagen` verschillende datums zijn, vooruit tot het einde van vandaag
  const datums = new Set();
  for (let u = ditUur; ; u -= UUR) {
    const d = nlDelen(u);
    if (!datums.has(d.datum) && datums.size === dagen) break;
    datums.add(d.datum);
    uren.unshift({ u, ...d });
  }
  for (let u = ditUur + UUR; nlDelen(u).datum === vandaag; u += UUR) uren.push({ u, ...nlDelen(u) });

  const rijen = [];
  for (const { u, datum, uur } of uren) {
    let rij = rijen.at(-1);
    if (!rij || rij.datum !== datum) {
      rij = { datum, label: dag(u), vandaag: datum === vandaag, uren: [] };
      rijen.push(rij);
    }
    const bs = perUur.get(u) ?? [];
    let soort;
    if (bs.length) soort = blokSoort(bs);
    else if (overslag.has(u)) soort = 'overgeslagen';
    else if (u > ditUur) soort = 'toekomst';
    else soort = 'geen';
    rij.uren.push({
      u, uur, soort,
      loopt: bs.some((b) => b.staat === 'loopt'),
      nu: u === ditUur,
      beurten: bs,
      overslag: bs.length ? null : overslag.get(u) ?? null,
      stippen: stippen.get(u) ?? [],
      problemen: bs.flatMap((b) => b.technische_problemen ?? []),
    });
  }
  return rijen.reverse(); // vandaag bovenaan
}

// ---------------------------------------------------------------- signalen (voor browsermeldingen)

/**
 * Alles wat een melding waard is, als Map sleutel → { kamer, niveau, titel, tekst }.
 * Een signaal wordt gemeld op het moment dat zijn sleutel voor het eerst verschijnt.
 */
export function signalen(m, ctx) {
  const uit = new Map();
  const monitors = leesBlok(m.bovenbalk, 'kuma', 'bovenbalk/kuma', m.bronnen, ctx.nu);
  for (const kamer of m.kamers) {
    const s = kamerStatus(kamer, { ...ctx, bronnen: m.bronnen, monitors: monitors.w?.monitors ?? null });
    for (const p of s.punten) {
      if (['beurt_loopt', 'geen_verbinding', 'kuma_neer', 'weigering', 'onvolledig', 'bron_onbekend', 'bron_verouderd'].includes(p.code)) continue;
      uit.set(p.sleutel, { kamer: kamer.id, niveau: p.niveau, titel: kamer.naam, tekst: p.tekst });
    }
    // Elke bron apart: een tweede bron die wegvalt is een nieuwe melding.
    for (const naam of KAMERBLOKKEN) {
      const b = s.lees(naam);
      if (b.staat === 'ok') continue;
      const tekst = b.staat === 'onbekend' ? `Bron ${blokNaam(naam)} geeft geen gegevens.` : `Bron ${blokNaam(naam)} is verouderd${b.sinds ? ` sinds ${tijdOfDag(b.sinds, ctx.nu)}` : ''}.`;
      uit.set(`${kamer.id}:bron:${naam}:${b.staat}`, { kamer: kamer.id, niveau: 'let_op', titel: kamer.naam, tekst });
    }
    // Elke weigering en elke onvolledige beurt apart, niet alleen de laatste.
    for (const b of beurtenVan(s.lees)) {
      for (const a of weigeringen(b)) {
        uit.set(`${kamer.id}:weigering:${a.id}`, { kamer: kamer.id, niveau: 'let_op', titel: `${kamer.naam}: bewaker weigerde`, tekst: `${aanvraagKort(a)}: ${a.reden ?? a.code ?? 'geen reden gegeven'}` });
      }
      if (b.staat === 'onvolledig') {
        uit.set(`${kamer.id}:onvolledig:${b.id}`, { kamer: kamer.id, niveau: 'let_op', titel: `${kamer.naam}: beurt onvolledig`, tekst: `De beurt van ${tijdOfDag(b.gestart_op ?? b.gepland_op, ctx.nu)} eindigde als ${eindstatusNaam(b.eindstatus)}.` });
      }
    }
  }
  for (const mon of monitors.w?.monitors ?? []) {
    if (mon.staat !== 'neer') continue;
    uit.set(`kuma:${mon.id}:${mon.sinds ?? ''}`, { kamer: mon.kamer, niveau: 'alarm', titel: 'Kuma: dienst neer', tekst: `${mon.naam}${mon.bericht ? `: ${mon.bericht}` : ''}` });
  }
  for (const naam of ['kuma', 'tests', 'meldingen']) {
    const b = leesBlok(m.bovenbalk, naam, `bovenbalk/${naam}`, m.bronnen, ctx.nu);
    if (b.staat !== 'ok') uit.set(`bovenbalk:${naam}:${b.staat}`, { kamer: null, niveau: 'let_op', titel: 'Bovenbalk', tekst: `${naam === 'kuma' ? 'Kuma' : naam === 'tests' ? 'Achtergrondtests' : 'Bewakermeldingen'}: ${b.staat}${b.sinds ? ` sinds ${tijdOfDag(b.sinds, ctx.nu)}` : ''}.` });
  }
  if (ctx.verbinding && !ctx.verbinding.ok) {
    uit.set('verbinding', { kamer: null, niveau: 'alarm', titel: 'Cockpit', tekst: ctx.verbinding.sinds ? `Geen verbinding met de verzamelaar sinds ${tijdOfDag(ctx.verbinding.sinds, ctx.nu)}.` : 'Geen verbinding met de verzamelaar.' });
  }
  return uit;
}

/** De signalen die er nu zijn en er net nog niet waren. */
export function nieuweSignalen(vorigeSleutels, huidige) {
  return [...huidige].filter(([sleutel]) => !vorigeSleutels.has(sleutel)).map(([sleutel, s]) => ({ sleutel, ...s }));
}

export { kamerLabel };
