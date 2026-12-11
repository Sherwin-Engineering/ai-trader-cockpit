// Opmaak van bedragen, tijden en codes. Geen gegevens, alleen schrijfwijze.
// Bedragen zoals Kompas: $10.000 · +$611,03 · −$372,38. Tijden altijd in Nederlandse tijd.

export const MIN = '−';
export const STREEP = '—';
export const TIJDZONE = 'Europe/Amsterdam';

const nfCache = new Map();
function nf(dec) {
  if (!nfCache.has(dec)) nfCache.set(dec, new Intl.NumberFormat('nl-NL', { minimumFractionDigits: dec, maximumFractionDigits: dec }));
  return nfCache.get(dec);
}

export function getal(n, dec = 0) {
  if (n == null) return STREEP;
  return (n < 0 ? MIN : '') + nf(dec).format(Math.abs(n));
}

/** Dollars: $10.000,00 en −$372,38. */
export function usd(n, dec = 2) {
  if (n == null) return STREEP;
  return (n < 0 ? MIN : '') + '$' + nf(dec).format(Math.abs(n));
}

/** Een resultaat in dollars, altijd met teken: +$611,03 en −$372,38. Nul krijgt geen teken. */
export function usdTeken(n, dec = 2) {
  if (n == null) return STREEP;
  const nul = Math.abs(n) < 0.5 * 10 ** -dec;
  return (nul ? '' : n > 0 ? '+' : MIN) + '$' + nf(dec).format(Math.abs(n));
}

/** Een koers met het aantal decimalen van de markt; zonder opgave zoals de bron hem gaf. */
export function prijs(n, decimalen = null) {
  if (n == null) return STREEP;
  if (decimalen != null) return (n < 0 ? MIN : '') + nf(decimalen).format(Math.abs(n));
  const tekst = String(Math.abs(n));
  const dec = tekst.includes('.') ? Math.min(tekst.split('.')[1].length, 6) : 0;
  return (n < 0 ? MIN : '') + nf(dec).format(Math.abs(n));
}

// ---------------------------------------------------------------- tijd

const dtf = (opties) => new Intl.DateTimeFormat('nl-NL', { timeZone: TIJDZONE, ...opties });
const F_TIJD = dtf({ hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
const F_TIJDSEC = dtf({ hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' });
const F_DAG = dtf({ weekday: 'short', day: 'numeric', month: 'short' });
const F_DAGKORT = dtf({ weekday: 'short', day: 'numeric' });
const F_DELEN = new Intl.DateTimeFormat('en-CA', { timeZone: TIJDZONE, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });

const ms = (t) => (typeof t === 'number' ? t : Date.parse(t));
const zonderPunt = (s) => s.replace(/\./g, '');

/** 13:18 */
export function tijd(t) { return t == null ? STREEP : F_TIJD.format(ms(t)); }
/** 13:18:20 */
export function tijdSec(t) { return t == null ? STREEP : F_TIJDSEC.format(ms(t)); }
/** vr 11 dec */
export function dag(t) { return t == null ? STREEP : zonderPunt(F_DAG.format(ms(t))); }
/** vr 11 */
export function dagKort(t) { return t == null ? STREEP : zonderPunt(F_DAGKORT.format(ms(t))); }
/** vr 11 dec 13:18 */
export function dagTijd(t) { return t == null ? STREEP : `${dag(t)} ${tijd(t)}`; }

/** De Nederlandse datum en het uur van een tijdstip: { datum: '2026-12-11', uur: 13, minuut: 18 }. */
export function nlDelen(t) {
  const d = Object.fromEntries(F_DELEN.formatToParts(ms(t)).map((p) => [p.type, p.value]));
  return { datum: `${d.year}-${d.month}-${d.day}`, uur: Number(d.hour), minuut: Number(d.minute) };
}

/** Tijd, met de dag erbij als het niet vandaag is: "13:18" of "wo 9 dec 21:03". */
export function tijdOfDag(t, nu) {
  if (t == null) return STREEP;
  return nlDelen(t).datum === nlDelen(nu).datum ? tijd(t) : dagTijd(t);
}

/** Hoe oud iets is: "36 s", "4 min", "2 u 05 min", "3 dagen". */
export function leeftijd(seconden) {
  if (seconden == null || Number.isNaN(seconden)) return STREEP;
  const s = Math.max(0, Math.round(seconden));
  if (s < 90) return `${s} s`;
  const m = Math.round(s / 60);
  if (m < 90) return `${m} min`;
  const u = Math.floor(m / 60);
  if (u < 48) return `${u} u ${String(m % 60).padStart(2, '0')} min`;
  return `${Math.round(u / 24)} dagen`;
}

/** Een ingestelde tussenpoos, precies: "15 s", "90 s", "5 min". */
export function tussenpoos(seconden) {
  if (seconden == null) return STREEP;
  return seconden >= 120 && seconden % 60 === 0 ? `${seconden / 60} min` : `${seconden} s`;
}

/** "over 42 min" of "over 2 u 05 min"; in het verleden: "nu". */
export function over(doelMs, nuMs) {
  const s = (ms(doelMs) - nuMs) / 1000;
  return s <= 30 ? 'nu' : `over ${leeftijd(s)}`;
}

/** Duur van een beurt: "8 min 24 s". */
export function duur(seconden) {
  if (seconden == null) return STREEP;
  const s = Math.max(0, Math.round(seconden));
  if (s < 60) return `${s} s`;
  return `${Math.floor(s / 60)} min ${String(s % 60).padStart(2, '0')} s`;
}

// ---------------------------------------------------------------- codes naar woorden
// Onbekende codes blijven staan zoals de bron ze schrijft.

const FASE = {
  CHALLENGE_PHASE_1: 'Challenge · fase 1',
  CHALLENGE_PHASE_2: 'Challenge · fase 2',
  FREE_TRIAL_PHASE_1: 'Free Trial · fase 1',
  FREE_TRIAL_PHASE_2: 'Free Trial · fase 2',
  FUNDED: 'Funded',
};
const ACTIE = { PLACE: 'plaatsen', CANCEL: 'intrekken', CLOSE: 'sluiten', MODIFY: 'wijzigen' };
const RICHTING = { BUY: 'koop', SELL: 'verkoop' };
const ORDERSOORT = { MARKET: 'markt', LIMIT: 'limiet', STOP: 'stop' };
const BESLUIT = { WAIT: 'wachten', TRADE: 'handelen', MANAGE: 'beheren' };
const EINDSTATUS = { COMPLETE: 'compleet', INCOMPLETE: 'onvolledig', KILLED: 'afgebroken', ERROR: 'fout', TIMEOUT: 'tijd verstreken' };
const GEREEDSCHAP = {
  beurt: 'Beurt', shell: 'Shell', memory_read: 'Geheugen lezen', memory_write: 'Geheugen schrijven', account: 'Rekening',
  calendar: 'Kalender', news: 'Nieuws', news_read: 'Artikel lezen', browser: 'Browser', web_search: 'Zoeken', overview: 'Marktoverzicht',
  indicator_scan: 'Indicatorscan', indicator: 'Indicatoren', bars: 'Koersreeks', record_decision: 'Besluit', trade_request: 'Aanvraag bewaker',
  report_write: 'Verslag',
};
const KLASSE = { forex: 'forex', indices: 'indices', aandelen: 'aandelen', grondstoffen: 'grondstoffen', crypto: 'crypto' };

const uit = (tabel) => (code) => (code == null ? STREEP : tabel[code] ?? String(code));
export const faseNaam = uit(FASE);
export const actieNaam = uit(ACTIE);
export const richtingNaam = uit(RICHTING);
export const ordersoortNaam = uit(ORDERSOORT);
export const besluitNaam = uit(BESLUIT);
export const eindstatusNaam = uit(EINDSTATUS);
export const gereedschapNaam = uit(GEREEDSCHAP);
export const klasseNaam = uit(KLASSE);

/** "kamer1" → "kamer 1"; "demo" → "demo". */
export function kamerLabel(id) {
  return String(id).replace(/^kamer(\d+)$/, 'kamer $1');
}

/** Korte omschrijving van een aanvraag: "US500.cash kooplimiet" / "GBPAUD intrekken". */
export function aanvraagKort(a) {
  if (a.actie === 'PLACE') {
    const soort = a.ordersoort === 'LIMIT' ? `${richtingNaam(a.richting)}limiet` : a.ordersoort === 'STOP' ? `${richtingNaam(a.richting)}stop` : richtingNaam(a.richting);
    return [a.symbool, soort].filter(Boolean).join(' ');
  }
  return [a.symbool, actieNaam(a.actie)].filter(Boolean).join(' ');
}

/** Lijst in gewone taal: "a, b en c". */
export function opsomming(lijst) {
  if (lijst.length <= 1) return lijst.join('');
  return `${lijst.slice(0, -1).join(', ')} en ${lijst.at(-1)}`;
}
