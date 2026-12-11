// De naspeler doet met voorbeelddata wat de verzamelaar straks met echte bronnen doet:
// een momentopname, daarna de berichten uit voorbeeld/stroom.json op hun tijd, elke 15 s een hartslag
// en 'vers'-berichten voor bronnen die gewoon doorlopen. Blokken die in het voorbeeld verouderd of
// onbekend zijn, blijven dat. Gebruikt door de browser (voorbeeldmodus) en door hulp/voorbeeldserver.mjs.

import { alleBlokken, pasBlokToe, pasStapToe, pasVersToe } from './stand.js';

export const HARTSLAG_S = 15;
const VERS_S = 5;

export function maakNaspeler(momentopname, stroom) {
  const begin = Date.parse(momentopname.server_tijd);
  const m = structuredClone(momentopname);
  const script = stroom.map((b, i) => ({ ...b, i })).sort((a, b) => a.na_s - b.na_s || a.i - b.i);
  const laatstVers = new Map();
  let tot = 0;
  let volgende = 0;
  const iso = (s) => new Date(begin + s * 1000).toISOString().replace(/\.\d{3}Z$/, 'Z');

  function pasToe(bericht) {
    if (bericht.soort === 'blok') {
      pasBlokToe(m, bericht.data);
      laatstVers.set(bericht.data.pad, tot);
    } else if (bericht.soort === 'stap') pasStapToe(m, bericht.data);
    else if (bericht.soort === 'vers') pasVersToe(m, bericht.data);
  }

  /** Alle berichten tot en met `naar_s` seconden na het begin, in volgorde. */
  function vooruit(naar_s) {
    const uit = [];
    const doel = Math.floor(naar_s);
    while (tot < doel) {
      tot += 1;
      while (volgende < script.length && script[volgende].na_s <= tot) {
        const { soort, data } = script[volgende];
        const bericht = { soort, data: structuredClone(data) };
        pasToe(bericht);
        uit.push(bericht);
        volgende += 1;
      }
      if (tot % VERS_S === 0) {
        const metingen = [];
        for (const [pad, blok] of alleBlokken(m)) {
          const bron = m.bronnen[blok.bron];
          if (blok.staat !== 'ok' || !bron) continue;
          if (tot - (laatstVers.get(pad) ?? 0) < bron.verversing_s) continue;
          laatstVers.set(pad, tot);
          if (pad.endsWith('/bewaker') && blok.waarden?.actief && blok.waarden.laatste_teken) {
            // Een bewaker die leeft geeft bij elke meting een nieuw levensteken: dat is een nieuwe waarde, dus een heel blok.
            const nieuw = { ...blok, gemeten_op: iso(tot), gelezen_op: iso(tot), waarden: { ...blok.waarden, laatste_teken: iso(tot) } };
            const bericht = { soort: 'blok', data: { pad, blok: nieuw } };
            pasBlokToe(m, structuredClone(bericht.data));
            uit.push(bericht);
            continue;
          }
          metingen.push({ pad, gemeten_op: iso(tot), gelezen_op: iso(tot) });
        }
        if (metingen.length) {
          const bericht = { soort: 'vers', data: { metingen } };
          pasToe(bericht);
          uit.push(bericht);
        }
      }
      if (tot % HARTSLAG_S === 0) uit.push({ soort: 'hartslag', data: { server_tijd: iso(tot) } });
    }
    m.server_tijd = iso(tot);
    return uit;
  }

  return {
    vooruit,
    /** De stand van dit moment, voor een nieuwe kijker. */
    momentopname: () => structuredClone(m),
    verstreken: () => tot,
  };
}
