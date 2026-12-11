// Grafiek: het vermogen door de tijd, met het doel en de remmen als lijnen (zoals de Challenge-lijn in Kompas).

import { el, svg, leeg } from '../dom.js';
import { bronregel, leegte, oudLabel } from '../delen.js';
import { dag, dagTijd, nlDelen, tijd, usd, usdTeken } from '../opmaak.js';

const BEREIK = [['veld', 'Hele speelveld'], ['dicht', 'Ingezoomd']];
const PERIODE = [['alles', 'Alles'], ['3d', '3 dagen'], ['1d', 'Vandaag']];
const DAG = 86_400_000;

function ticks(min, max, n = 5) {
  const ruw = (max - min) / n;
  const macht = 10 ** Math.floor(Math.log10(ruw));
  const stap = [1, 2, 2.5, 5, 10].map((f) => f * macht).find((s) => s >= ruw) ?? ruw;
  const uit = [];
  for (let v = Math.ceil(min / stap) * stap; v <= max + 1e-9; v += stap) uit.push(Math.round(v * 100) / 100);
  return uit;
}

function teken_svg(houder, ctx, gegevens) {
  const { punten, lijnen, dagstarten, dagrem, start } = gegevens;
  const B = Math.max(280, houder.clientWidth);
  const H = Math.round(Math.min(340, Math.max(220, B * 0.52)));
  const m = { l: 8, r: 64, t: 14, b: 24 };
  const t0 = punten[0].t;
  const t1 = Math.max(punten.at(-1).t, gegevens.tot);
  const waarden = punten.map((p) => p.v);
  let lo = Math.min(...waarden);
  let hi = Math.max(...waarden);
  if (ctx.ui.bereik !== 'dicht') for (const l of lijnen) { lo = Math.min(lo, l.v); hi = Math.max(hi, l.v); }
  const marge = Math.max((hi - lo) * 0.08, 5);
  lo -= marge; hi += marge;
  const x = (t) => m.l + ((t - t0) / Math.max(1, t1 - t0)) * (B - m.l - m.r);
  const y = (v) => m.t + (1 - (v - lo) / (hi - lo)) * (H - m.t - m.b);
  const binnen = (v) => v >= lo && v <= hi;

  const g = svg('svg', { class: 'grafiek-svg', width: B, height: H, viewBox: `0 0 ${B} ${H}`, role: 'img', 'aria-label': 'Vermogen door de tijd met doel en remmen' });
  // raster en bedragen (rechts, zodat de laatste stand er vlak naast staat)
  for (const v of ticks(lo, hi)) {
    g.append(svg('line', { class: 'g-raster', x1: m.l, x2: B - m.r, y1: y(v), y2: y(v) }));
    g.append(svg('text', { class: 'g-as', x: B - m.r + 6, y: y(v) + 4 }, usd(v, 0)));
  }
  // dagen
  for (const d of dagstarten) {
    if (d.t <= t0 || d.t >= t1) continue;
    g.append(svg('line', { class: 'g-dag', x1: x(d.t), x2: x(d.t), y1: m.t, y2: H - m.b }));
  }
  const dagLabels = dagstarten.filter((d) => d.t >= t0 - DAG && d.t < t1);
  for (const d of dagLabels) {
    const links = Math.max(x(d.t), m.l);
    if (x(Math.min(d.t + DAG, t1)) - links < 46) continue;
    g.append(svg('text', { class: 'g-as', x: links + 4, y: H - 7 }, dag(d.t + DAG / 2)));
  }
  // grenzen en doel: gestippeld, met het woord erbij
  const bezet = [];
  for (const l of lijnen) {
    if (!binnen(l.v)) continue;
    g.append(svg('line', { class: `g-lijn g-lijn-${l.soort}`, x1: m.l, x2: B - m.r, y1: y(l.v), y2: y(l.v) }));
    let ty = y(l.v) - 4;
    if (bezet.some((b) => Math.abs(b - ty) < 12)) ty = y(l.v) + 12;
    bezet.push(ty);
    g.append(svg('text', { class: 'g-lijnlabel', x: m.l + 4, y: ty }, l.naam));
  }
  if (dagrem && binnen(dagrem.v) && dagrem.van < t1) {
    const x1 = Math.max(x(dagrem.van), m.l);
    g.append(svg('line', { class: 'g-lijn g-lijn-dagrem', x1, x2: B - m.r, y1: y(dagrem.v), y2: y(dagrem.v) }));
    g.append(svg('text', { class: 'g-lijnlabel', x: B - m.r - 4, y: y(dagrem.v) - 4, 'text-anchor': 'end' }, 'dagrem vandaag'));
  }
  // de lijn zelf
  const pad = punten.map((p, i) => `${i ? 'L' : 'M'}${x(p.t).toFixed(1)},${y(p.v).toFixed(1)}`).join('');
  g.append(svg('path', { class: 'g-vermogen', d: pad }));
  const laatste = punten.at(-1);
  g.append(svg('circle', { class: 'g-punt', cx: x(laatste.t), cy: y(laatste.v), r: 4 }));

  // aanwijslaag: een haarlijn die naar het dichtstbijzijnde punt springt
  const haar = svg('line', { class: 'g-haar', y1: m.t, y2: H - m.b, visibility: 'hidden' });
  const stip = svg('circle', { class: 'g-punt g-punt-aanwijs', r: 4, visibility: 'hidden' });
  g.append(haar, stip);
  const kaart = el('div', { class: 'grafiek-kaart', hidden: true });
  const wijs = (clientX) => {
    const r = g.getBoundingClientRect();
    const t = t0 + ((clientX - r.left - m.l) / (B - m.l - m.r)) * (t1 - t0);
    let beste = punten[0];
    for (const p of punten) if (Math.abs(p.t - t) < Math.abs(beste.t - t)) beste = p;
    haar.setAttribute('x1', x(beste.t)); haar.setAttribute('x2', x(beste.t)); haar.setAttribute('visibility', 'visible');
    stip.setAttribute('cx', x(beste.t)); stip.setAttribute('cy', y(beste.v)); stip.setAttribute('visibility', 'visible');
    leeg(kaart).append(el('strong', { tekst: usd(beste.v) }), el('span', { tekst: start == null ? '' : ` · ${usdTeken(beste.v - start)}` }), el('div', { class: 'grafiek-kaart-tijd', tekst: dagTijd(beste.t) }));
    kaart.hidden = false;
    const links = x(beste.t) > B / 2;
    kaart.style.left = links ? '' : `${x(beste.t) + 10}px`;
    kaart.style.right = links ? `${B - x(beste.t) + 10}px` : '';
    kaart.style.top = `${Math.max(4, y(beste.v) - 44)}px`;
  };
  const weg = () => { haar.setAttribute('visibility', 'hidden'); stip.setAttribute('visibility', 'hidden'); kaart.hidden = true; };
  g.addEventListener('pointermove', (e) => wijs(e.clientX));
  g.addEventListener('pointerdown', (e) => wijs(e.clientX));
  g.addEventListener('pointerleave', weg);
  leeg(houder).append(g, kaart);
}

export function teken(ctx) {
  ctx.ui.bereik ??= 'veld';
  ctx.ui.periode ??= 'alles';
  const reeks = ctx.lees('vermogensreeks');
  const i = ctx.lees('instellingen').w;
  const b = ctx.lees('bewaker').w;
  const r = ctx.lees('rekening').w;
  const keuze = (lijst, sleutel) => el('div', { class: 'keuze', role: 'group' }, lijst.map(([id, naam]) => el('button', {
    type: 'button', class: ctx.ui[sleutel] === id && 'is-actief', 'aria-pressed': String(ctx.ui[sleutel] === id), tekst: naam,
    op: { click: () => { ctx.ui[sleutel] = id; ctx.herteken(); } },
  })));
  const kop = el('div', { class: 'grafiek-kop' }, keuze(PERIODE, 'periode'), keuze(BEREIK, 'bereik'));
  if (reeks.staat === 'onbekend' || !reeks.w) {
    return el('div', { class: 'weergave-grafiek' }, oudLabel(ctx, 'vermogensreeks'), leegte('De vermogensreeks is onbekend: de bron geeft geen gegevens.'), bronregel(ctx, 'vermogensreeks'));
  }
  let punten = reeks.w.punten.map((p) => ({ t: Date.parse(p.t), v: p.vermogen })).filter((p) => p.v != null).sort((a, c) => a.t - c.t);
  const dagstarten = reeks.w.dagstarten.map((d) => ({ t: Date.parse(d.begint_op), v: d.vermogen, dag: d.dag }));
  const vandaag = dagstarten.findLast((d) => d.t <= ctx.nu) ?? null;
  if (ctx.ui.periode === '1d' && vandaag) punten = punten.filter((p) => p.t >= vandaag.t);
  if (ctx.ui.periode === '3d') punten = punten.filter((p) => p.t >= ctx.nu - 3 * DAG);
  if (punten.length < 2) {
    return el('div', { class: 'weergave-grafiek' }, kop, leegte('Te weinig meetpunten in deze periode om een lijn te tekenen.'), bronregel(ctx, 'vermogensreeks'));
  }
  const start = i?.startsaldo_usd ?? null;
  const lijnen = [];
  if (start != null) {
    if (i.doel_usd != null) lijnen.push({ soort: 'doel', v: start + i.doel_usd, naam: `doel ${usd(start + i.doel_usd, 0)}` });
    lijnen.push({ soort: 'start', v: start, naam: `start ${usd(start, 0)}` });
    if (b?.totaalrem_usd != null) lijnen.push({ soort: 'rem', v: start - b.totaalrem_usd, naam: `totaalrem ${usd(start - b.totaalrem_usd, 0)}` });
    if (b?.ftmo_totaal_usd != null) lijnen.push({ soort: 'ftmo', v: start - b.ftmo_totaal_usd, naam: `FTMO ${usd(start - b.ftmo_totaal_usd, 0)}` });
  }
  const dagrem = r?.dagstart_vermogen != null && b?.dagrem_usd != null && vandaag ? { v: r.dagstart_vermogen - b.dagrem_usd, van: vandaag.t } : null;
  const houder = el('div', { class: 'grafiek-houder' });
  const gegevens = { punten, lijnen, dagstarten, dagrem, start, tot: ctx.nu };
  const opnieuw = () => { if (houder.isConnected && houder.clientWidth) teken_svg(houder, ctx, gegevens); };
  requestAnimationFrame(opnieuw);
  if (typeof ResizeObserver !== 'undefined') {
    let breedte = 0;
    new ResizeObserver(() => { if (houder.clientWidth !== breedte) { breedte = houder.clientWidth; opnieuw(); } }).observe(houder);
  }
  const laatste = punten.at(-1);
  return el('div', { class: 'weergave-grafiek' },
    kop, oudLabel(ctx, 'vermogensreeks', 'bewaker', 'instellingen'),
    houder,
    el('p', { class: 'grafiek-noot', tekst: `Laatste meetpunt ${dagTijd(laatste.t)}: ${usd(laatste.v)}. ${reeks.w.punten.length} meetpunten in de bron.` }),
    el('table', { class: 'tabel' },
      el('thead', {}, el('tr', {}, el('th', { tekst: 'Handelsdag' }), el('th', { tekst: 'Begint' }), el('th', { class: 'num', tekst: 'Vermogen bij dagstart' }))),
      el('tbody', {}, [...dagstarten].reverse().map((d) => el('tr', {},
        el('td', { tekst: dag(d.t + DAG / 2) + (nlDelen(d.t + DAG / 2).datum === nlDelen(ctx.nu).datum ? ' · vandaag' : '') }),
        el('td', { tekst: tijd(d.t) }), el('td', { class: 'num', tekst: d.v == null ? 'onbekend' : usd(d.v) }))))),
    bronregel(ctx, 'vermogensreeks', 'bewaker', 'instellingen', 'rekening'));
}
