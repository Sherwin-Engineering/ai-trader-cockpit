// De bovenbalk: samenvatting van alle kamers, Kuma, lopende achtergrondtests, de laatste bewakermeldingen,
// de signalen (browsermeldingen) en de klok van de server met de staat van de verbinding.

import { el, leeg } from './dom.js';
import { aanraakbaar } from './herkomst.js';
import { leesBlok, samenvatting } from './afleiden.js';
import { dag, kamerLabel, tijdOfDag, tijdSec, getal } from './opmaak.js';
import { lamp } from './delen.js';

const KUMA_KLEUR = { op: 'ok', neer: 'alarm', wacht: 'letop', onderhoud: 'uit' };
const TEST_KLEUR = { loopt: 'actie', geslaagd: 'ok', mislukt: 'alarm', wacht: 'uit' };
const tel = (lijst, sleutel) => lijst.reduce((m, x) => m.set(x[sleutel], (m.get(x[sleutel]) ?? 0) + 1), new Map());

export function maakBovenbalk(app) {
  const balk = el('div', { class: 'balk' });
  const paneel = el('div', { class: 'paneel', hidden: true });
  const node = el('header', { class: 'bovenbalk' }, balk, paneel);
  let open = null;
  let klokNode = null;

  const wissel = (naam) => {
    open = open === naam ? null : naam;
    if (open === 'signalen') app.meldingen.gelezen();
    teken();
  };

  function bronNoot(naam, l) {
    return el('p', { class: 'bronregel' }, 'Bron: ', aanraakbaar(el('span', { class: ['bronregel-stuk', l.staat !== 'ok' && 'is-letop'], tekst: naam + (l.staat === 'ok' ? '' : ` (${l.staat})`) }), { titel: `Bron: ${naam}`, paden: [l.pad] }));
  }

  function knop(naam, kleur, ...inhoud) {
    return el('button', { type: 'button', class: ['balkknop', open === naam && 'is-open'], 'aria-expanded': String(open === naam), op: { click: () => wissel(naam) } }, kleur ? lamp(kleur) : null, inhoud);
  }

  function teken() {
    const m = app.stand.momentopname();
    if (!m) { leeg(balk).append(el('span', { class: 'merk', tekst: 'Cockpit' })); paneel.hidden = true; return; }
    const nu = app.stand.nu();
    const lees = (naam) => leesBlok(m.bovenbalk, naam, `bovenbalk/${naam}`, m.bronnen, nu);
    const kuma = lees('kuma');
    const tests = lees('tests');
    const meld = lees('meldingen');
    const verbinding = app.verbinding();
    const staatTekst = (l) => (l.staat === 'onbekend' ? 'onbekend' : `verouderd sinds ${tijdOfDag(l.sinds, nu)}`);

    // samenvatting van de kamers
    const telling = samenvatting(app.statussen());
    const som = el('span', { class: 'balk-som' }, telling.map((t) => el('span', { class: `som som-${t.niveau}` }, lamp({ alarm: 'alarm', doel: 'doel', let_op: 'letop', actie: 'actie', rustig: 'uit' }[t.niveau]), `${t.aantal} ${t.naam}`)));

    // Kuma
    let kumaKnop;
    if (kuma.staat === 'onbekend' || !kuma.w) kumaKnop = knop('kuma', 'onbekend', 'Kuma ', el('b', { tekst: 'onbekend' }));
    else {
      const per = tel(kuma.w.monitors, 'staat');
      const kleur = per.get('neer') ? 'alarm' : per.get('wacht') ? 'letop' : 'ok';
      const rest = ['neer', 'wacht', 'onderhoud'].filter((s) => per.get(s)).map((s) => `${per.get(s)} ${s}`);
      kumaKnop = knop('kuma', kleur, 'Kuma ', el('b', { tekst: `${per.get('op') ?? 0} op` }), rest.length ? ` · ${rest.join(' · ')}` : '', kuma.staat === 'verouderd' ? el('span', { class: 'oud-label', tekst: staatTekst(kuma) }) : null);
    }

    // achtergrondtests
    let testKnop;
    if (tests.staat === 'onbekend' || !tests.w) testKnop = knop('tests', 'onbekend', 'Tests ', el('b', { tekst: 'onbekend' }));
    else {
      const per = tel(tests.w.tests, 'staat');
      const kleur = per.get('mislukt') ? 'alarm' : per.get('loopt') ? 'actie' : 'ok';
      const stukken = ['loopt', 'mislukt', 'wacht'].filter((s) => per.get(s)).map((s) => `${per.get(s)} ${s}`);
      testKnop = knop('tests', kleur, 'Tests ', el('b', { tekst: stukken.length ? stukken.join(' · ') : 'geen lopend' }), tests.staat === 'verouderd' ? el('span', { class: 'oud-label', tekst: staatTekst(tests) }) : null);
    }

    // bewakermeldingen
    const lijst = meld.w ? [...meld.w.meldingen].sort((a, b) => Date.parse(b.tijd) - Date.parse(a.tijd)) : null;
    const meldKnop = knop('meldingen', lijst == null ? 'onbekend' : null, 'Bewaker ',
      lijst == null ? el('b', { tekst: 'onbekend' }) : lijst.length ? el('span', { class: 'balk-tekst', tekst: `${tijdOfDag(lijst[0].tijd, nu)} ${lijst[0].kamer ? `${kamerLabel(lijst[0].kamer)}: ` : ''}${lijst[0].tekst}` }) : el('b', { tekst: 'geen meldingen' }),
      meld.staat === 'verouderd' ? el('span', { class: 'oud-label', tekst: staatTekst(meld) }) : null);

    // signalen
    const n = app.meldingen.ongelezen();
    const toestand = app.meldingen.toestand();
    const signaalKnop = knop('signalen', toestand === 'aan' ? 'ok' : 'uit', 'Signalen', n ? el('b', { class: 'teller', tekst: String(n) }) : null);

    klokNode = el('span', { class: 'klok', tekst: `${dag(nu)} ${tijdSec(nu)}` });
    const klok = aanraakbaar(el('span', { class: 'balk-klok' }, lamp(verbinding.ok ? 'ok' : 'alarm'), klokNode), () => ({
      titel: 'Klok van de server',
      tekst: verbinding.ok ? 'De cockpit rekent met de klok van de server, niet met de klok van dit apparaat. Het lampje is groen zolang de verzamelaar elke 15 seconden een hartslag stuurt.' : 'Er komt geen hartslag meer binnen. Alles op het scherm is de stand van het laatste bericht.',
      regels: [['Verzamelaar', `versie ${m.verzamelaar.versie} · gestart ${tijdOfDag(m.verzamelaar.gestart_op, nu)}`], ['Contract', m.contract]],
    }));

    leeg(balk).append(
      el('div', { class: 'balk-links' }, el('span', { class: 'merk', tekst: 'Cockpit' }), som),
      el('div', { class: 'balk-midden' }, kumaKnop, testKnop, meldKnop),
      el('div', { class: 'balk-rechts' }, signaalKnop, klok));

    // het open paneel
    paneel.hidden = open == null;
    leeg(paneel);
    if (open === 'kuma') {
      paneel.append(el('h3', { tekst: 'Uptime Kuma' }),
        kuma.w ? el('table', { class: 'tabel' },
          el('thead', {}, el('tr', {}, el('th', { tekst: 'Dienst' }), el('th', { tekst: 'Staat' }), el('th', { tekst: 'Sinds' }), el('th', { class: 'num', tekst: 'Reactie' }), el('th', { tekst: 'Bericht' }))),
          el('tbody', {}, kuma.w.monitors.map((x) => el('tr', { class: x.staat === 'neer' && 'rij-alarm' },
            el('td', {}, lamp(KUMA_KLEUR[x.staat] ?? 'onbekend'), ' ', x.naam),
            el('td', { tekst: x.staat }), el('td', { tekst: x.sinds ? tijdOfDag(x.sinds, nu) : '—' }),
            el('td', { class: 'num', tekst: x.reactietijd_ms == null ? '—' : `${getal(x.reactietijd_ms)} ms` }), el('td', { tekst: x.bericht ?? '' })))))
          : el('p', { class: 'leegte', tekst: 'Kuma is onbekend: de bron geeft geen gegevens.' }),
        bronNoot('Kuma', kuma));
    } else if (open === 'tests') {
      paneel.append(el('h3', { tekst: 'Achtergrondtests' }),
        tests.w ? (tests.w.tests.length ? el('table', { class: 'tabel' },
          el('thead', {}, el('tr', {}, el('th', { tekst: 'Test' }), el('th', { tekst: 'Staat' }), el('th', { tekst: 'Stap' }), el('th', { tekst: 'Gestart' }), el('th', { tekst: 'Bericht' }))),
          el('tbody', {}, tests.w.tests.map((t) => el('tr', { class: t.staat === 'mislukt' && 'rij-alarm' },
            el('td', {}, lamp(TEST_KLEUR[t.staat] ?? 'onbekend'), ' ', t.naam, t.kamer ? el('span', { class: 'zacht', tekst: ` · ${kamerLabel(t.kamer)}` }) : null),
            el('td', { tekst: t.staat }), el('td', { tekst: t.stap != null && t.stappen_totaal != null ? `${t.stap} van ${t.stappen_totaal}` : '—' }),
            el('td', { tekst: t.gestart_op ? tijdOfDag(t.gestart_op, nu) : '—' }), el('td', { tekst: t.bericht ?? '' })))))
          : el('p', { class: 'leegte', tekst: 'Geen achtergrondtests in de bron.' }))
          : el('p', { class: 'leegte', tekst: 'De achtergrondtests zijn onbekend: de bron geeft geen gegevens.' }),
        bronNoot('achtergrondtests', tests));
    } else if (open === 'meldingen') {
      paneel.append(el('h3', { tekst: 'Laatste meldingen van de bewakers' }),
        lijst == null ? el('p', { class: 'leegte', tekst: 'De bewakermeldingen zijn onbekend: de bron geeft geen gegevens.' })
          : lijst.length ? el('ul', { class: 'meldlijst' }, lijst.map((x) => el('li', {},
            el('span', { class: 'stap-mono', tekst: tijdOfDag(x.tijd, nu) }), ' ',
            x.kamer ? el('strong', { tekst: `${kamerLabel(x.kamer)} ` }) : null,
            x.code ? el('code', { tekst: x.code }) : null, ' ', el('span', { tekst: x.tekst }))))
            : el('p', { class: 'leegte', tekst: 'Geen meldingen in de bron.' }),
        bronNoot('bewakermeldingen', meld));
    } else if (open === 'signalen') {
      const log = app.meldingen.log();
      const uitleg = {
        aan: 'Browsermeldingen staan aan op dit apparaat.',
        uit: 'Browsermeldingen staan nog uit op dit apparaat.',
        geweigerd: 'Deze browser heeft meldingen voor de cockpit geblokkeerd. Zet ze aan in de instellingen van de browser.',
        kan_niet: 'Deze browser kent geen meldingen. Op een iPhone werkt het alleen als je de cockpit eerst op het beginscherm zet.',
      }[toestand];
      paneel.append(el('h3', { tekst: 'Signalen' }),
        el('p', {}, uitleg, ' ', toestand === 'uit' ? el('button', { type: 'button', class: 'knop', tekst: 'Zet meldingen aan', op: { click: () => app.meldingen.vraag() } }) : null),
        el('p', { class: 'zacht', tekst: 'Je krijgt een signaal bij elke weigering van een bewaker, een noodstop, een Kuma-dienst die neer gaat, een rem die bijna of helemaal geraakt is, het doelslot, een onvolledige of vastgelopen beurt en een bron die wegvalt of veroudert. Signalen ontstaan alleen terwijl de cockpit open staat.' }),
        log.length ? el('ul', { class: 'meldlijst' }, log.map((s) => el('li', { class: `punt punt-${s.niveau}` },
          el('span', { class: 'stap-mono', tekst: tijdOfDag(s.tijd, nu) }), ' ', el('strong', { tekst: s.titel }), ' ', el('span', { tekst: s.tekst }))))
          : el('p', { class: 'leegte', tekst: 'Nog geen signalen sinds de cockpit open staat.' }));
    }
  }

  return {
    node,
    teken,
    tik() { if (klokNode) { const nu = app.stand.nu(); klokNode.textContent = `${dag(nu)} ${tijdSec(nu)}`; } },
    sluit() { if (open) { open = null; teken(); } },
  };
}
