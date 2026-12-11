// Browsermeldingen. Een signaal wordt gemeld op het moment dat het voor het eerst verschijnt:
// elke weigering, noodstop, Kuma neer, een rem bijna of helemaal geraakt, het doelslot,
// een onvolledige of vastgelopen beurt en een bron die wegvalt of veroudert.

import { nieuweSignalen } from './afleiden.js';

const RUST_MS = 5 * 60_000; // hetzelfde signaal niet vaker dan eens per 5 minuten

export function maakMeldingen({ opWijziging }) {
  let bekend = null;
  const laatstGemeld = new Map();
  const log = [];
  let ongelezen = 0;
  const basisTitel = document.title;
  const kan = typeof Notification !== 'undefined';

  function titel() {
    document.title = ongelezen ? `(${ongelezen}) ${basisTitel}` : basisTitel;
  }

  return {
    /** 'aan' · 'uit' (nog niet gevraagd) · 'geweigerd' · 'kan_niet' (deze browser kent geen meldingen). */
    toestand: () => (!kan ? 'kan_niet' : Notification.permission === 'granted' ? 'aan' : Notification.permission === 'denied' ? 'geweigerd' : 'uit'),
    async vraag() {
      if (kan && Notification.permission === 'default') await Notification.requestPermission();
      opWijziging();
    },
    /** Verwerk de signalen van dit moment. De eerste keer is de beginstand: die wordt niet gemeld. */
    verwerk(huidige, nuMs) {
      if (bekend == null) {
        bekend = new Set(huidige.keys());
        return [];
      }
      const nieuw = nieuweSignalen(bekend, huidige).filter((s) => nuMs - (laatstGemeld.get(s.sleutel) ?? -Infinity) > RUST_MS);
      bekend = new Set(huidige.keys());
      for (const s of nieuw) {
        laatstGemeld.set(s.sleutel, nuMs);
        log.unshift({ ...s, tijd: nuMs });
        ongelezen += 1;
        if (kan && Notification.permission === 'granted') {
          try { new Notification(s.titel, { body: s.tekst, tag: s.sleutel }); } catch { /* sommige browsers staan dit alleen via een service worker toe */ }
        }
      }
      if (log.length > 100) log.length = 100;
      if (nieuw.length) { titel(); opWijziging(); }
      return nieuw;
    },
    log: () => log,
    ongelezen: () => ongelezen,
    gelezen() { ongelezen = 0; titel(); },
  };
}
