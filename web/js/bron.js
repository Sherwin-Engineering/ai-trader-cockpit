// Waar de gegevens vandaan komen. Er zijn precies twee deuren:
//   live       de verzamelaar: één stroom (server-sent events) plus de beurtverslagen
//   voorbeeld  de voorbeelddata uit web/voorbeeld/, nagespeeld in de browser
// Voorbeeldmodus staat alleen aan als de pagina erom vraagt (?voorbeeld of <meta name="cockpit-bron" content="voorbeeld">).
// De voorkant valt nooit stilletjes terug op voorbeelddata.

import { maakNaspeler } from './naspelen.js';

export const SOORTEN = ['snapshot', 'blok', 'vers', 'stap', 'hartslag'];

export function modusUitPagina() {
  const meta = document.querySelector('meta[name="cockpit-bron"]')?.content;
  return meta === 'voorbeeld' || new URLSearchParams(location.search).has('voorbeeld') ? 'voorbeeld' : 'live';
}

async function json(url) {
  const antwoord = await fetch(url, { cache: 'no-store' });
  if (antwoord.status === 404) return null;
  if (!antwoord.ok) throw new Error(`${url}: ${antwoord.status}`);
  return antwoord.json();
}

/** op: { bericht(soort, data), stroom(open), fout(tekst) } */
export function maakBron(modus, op) {
  if (modus === 'voorbeeld') {
    (async () => {
      try {
        const [momentopname, stroom] = await Promise.all([json('voorbeeld/snapshot.json'), json('voorbeeld/stroom.json')]);
        if (!momentopname || !stroom) throw new Error('voorbeelddata ontbreekt');
        const naspeler = maakNaspeler(momentopname, stroom);
        const begin = Date.now();
        op.stroom(true);
        op.bericht('snapshot', naspeler.momentopname());
        setInterval(() => { for (const b of naspeler.vooruit((Date.now() - begin) / 1000)) op.bericht(b.soort, b.data); }, 1000);
      } catch (fout) {
        op.fout(`De voorbeelddata kon niet geladen worden: ${fout.message}`);
      }
    })();
    return { modus, beurtverslag: (kamer, id) => json(`voorbeeld/beurten/${encodeURIComponent(kamer)}/${encodeURIComponent(id)}.json`) };
  }
  const stroom = new EventSource('api/v1/stream');
  stroom.onopen = () => op.stroom(true);
  stroom.onerror = () => op.stroom(false); // de browser verbindt zelf opnieuw
  for (const soort of SOORTEN) {
    stroom.addEventListener(soort, (e) => {
      let data;
      try { data = JSON.parse(e.data); } catch { return op.fout(`Onleesbaar bericht '${soort}' van de verzamelaar.`); }
      op.bericht(soort, data);
    });
  }
  return { modus, beurtverslag: (kamer, id) => json(`api/v1/kamers/${encodeURIComponent(kamer)}/beurten/${encodeURIComponent(id)}`) };
}
