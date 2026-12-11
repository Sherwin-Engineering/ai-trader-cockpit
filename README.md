# Cockpit

Eén scherm om alle AI Trader-kamers live te volgen. **Alleen kijken**: de Cockpit heeft geen enkele knop die iets aan een kamer, een bewaker of een rekening verandert.

> **Stand: versie 1 in aanbouw.** Het contract en de voorkant zijn er en draaien op voorbeelddata. De verzamelaar (het kleine programma dat op de server de echte bronnen leest) is er nog niet. Er is **nog niets geïnstalleerd of op een server gezet**.

## Hoe het in elkaar zit

```
bronnen op de server ──lezen──▶ verzamelaar ──contract v1──▶ voorkant (browser)
(kamers, bewakers, Kuma)        (komt nog)     CONTRACT.md    web/
```

- **Het contract** ([CONTRACT.md](CONTRACT.md), machineleesbaar in `web/contract/cockpit-v1.schema.json`) is de enige afspraak tussen de verzamelaar en alles wat meekijkt. Elk getal en elk lampje komt uit één benoemde bron; bij aanraken toont de voorkant die bron en de leeftijd van de waarde. Is een bron weg of te oud, dan staat er "onbekend" of "verouderd sinds …", nooit een gok.
- **De voorkant** (`web/`) is statisch: gewone HTML, CSS en JavaScript-modules, zonder bouwstap en zonder bibliotheken of bestanden van buiten (ook het lettertype staat in de repo). Hij controleert elke binnenkomende momentopname zelf tegen het contract.
- **De voorbeelddata** (`web/voorbeeld/`) voldoet exact aan het contract en wordt gemaakt door `hulp/maak-voorbeeld.mjs`. Het is gevormd naar echte beurten uit de leeskopie, maar het is **geen** stand van de kamers. De voorkant toont er altijd een balk "Voorbeelddata, niet live" bij.

## Wat er te zien is

Per kamer een tegel: grijs als alles rustig is, een gekleurde rand bij actie of een probleem (rood alarm, goud doel bereikt, oranje let op, blauw er loopt een beurt). Onderaan elke tegel de uurstrook van vandaag. Zeven weergaven:

| Weergave | Wat |
|---|---|
| Overzicht | vermogen, totaal en vandaag, de Challenge-lijn, de remmen, lampjes voor klok, noodstop, bewaker, markt, doelslot, model |
| Tijdlijn | 3 × 24 uur: elk uurblok is de beurt van dat uur, de bolletjes zijn de handelingen; aanraken geeft de aanvragen en de reden van de bewaker |
| Grafiek | het vermogen door de tijd met doel, totaalrem, FTMO-grens en de dagrem van vandaag |
| Posities | open posities en wachtende orders met instap, stop en doel, en de laatste handelingen |
| Besluit | het laatste besluit met reden, kandidaten die blijven of afvallen, belemmeringen en de antwoorden van de bewaker |
| Live | de beurt stap voor stap: per minuut elk gereedschap met wat het deed; bovenaan de technische problemen die de trader meldt |
| Strategie | model, fase en doel, risico en remmen, universum, instructie met kernregels, en sinds wanneer dit geldt |

De bovenbalk toont de samenvatting van alle kamers, Uptime Kuma, de achtergrondtests, de laatste meldingen van de bewakers en de signalen (browsermeldingen). Op een telefoon staan de kamers onder elkaar, de dringendste eerst.

## Zelf bekijken (voorbeelddata)

Nodig: Node.js 20 of nieuwer. Er zijn geen pakketten om te installeren.

```bash
npm start
```

Open daarna `http://127.0.0.1:8059/`. De voorbeeldserver (`hulp/voorbeeldserver.mjs`) speelt de voorbeelddata af over dezelfde adressen als de latere verzamelaar: in de eerste halve minuut rondt de demokamer een beurt af, na 50 seconden valt één Kuma-dienst kort uit. Hij luistert alleen op 127.0.0.1 en kent alleen GET. **Dit is niet de verzamelaar** en hoort niet op de server.

Zonder server kan ook: zet de map `web/` achter een willekeurige statische webserver en open `index.html?voorbeeld`. De voorkant valt nooit vanzelf terug op voorbeelddata; alleen `?voorbeeld` (of `<meta name="cockpit-bron" content="voorbeeld">`) zet het aan.

## Tests

```bash
npm test
```

| Bestand | Wat het bewaakt |
|---|---|
| `tests/contract.test.mjs` | de voorbeelddata, elk stroombericht en elk beurtverslag voldoen aan het schema; afwijkingen worden gevangen; CONTRACT.md loopt gelijk met het schema |
| `tests/afleiden.test.mjs` | wat de voorkant zelf afleidt: vers of verouderd, de bedragen, de statuszin, de tijdlijn, de signalen |
| `tests/opmaak.test.mjs` | dollarnotatie zoals Kompas, Nederlandse tijd, weekdagen uit de kalender |
| `tests/stand.test.mjs` | hoe berichten uit de stroom de stand bijwerken; de naspeler van de voorbeelddata |
| `tests/voorbeeldserver.test.mjs` | alleen GET, alleen 127.0.0.1, niets buiten `web/`, de stroom houdt zich aan het contract |
| `tests/voorkant.test.mjs` | niets van buiten geladen, tekst nooit als HTML, de voorkant stuurt nooit iets terug, nummers gemaskeerd, geen geheimen in de repo |
| `tests/varianten.test.mjs` | 54 varianten van de voorbeelddata die het contract toestaat (bronnen weg of verouderd, lege waarden, lege lijsten, mengsels): de afleidingen geven steeds een nette uitkomst en nooit een gok |

Daarnaast is er een **kliktest in een echte browser** (optioneel, alleen voor ontwikkelen; vraagt Playwright met Chromium op de eigen machine, hoort niet op de server):

```bash
npm run kliktest
```

Hij voedt de voorkant met dezelfde 54 varianten en klikt alles aan: de zeven weergaven, de uren van de tijdlijn, de grafiekkeuzes, de beurtkiezer, de bronwolkjes en de bovenbalk. Elke paginafout en elke lege waarde die als code op het scherm lekt (`null`, `undefined`, `NaN`) telt als fout. Met `node hulp/kliktest.mjs --momentopname pad.json` doet hij hetzelfde op een eigen, opgenomen momentopname: handig zodra de verzamelaar echte gegevens levert.

## Mappen

```
CONTRACT.md                      het contract in gewone taal, met de veldtabellen voor de beheerder
web/                             de voorkant (dit is alles wat de browser krijgt)
  index.html, cockpit.css
  contract/cockpit-v1.schema.json  het contract, machineleesbaar
  js/                            contract.js (controle) · stand.js · afleiden.js (rekenkern) · opmaak.js
                                 bron.js (live of voorbeeld) · tegel.js · bovenbalk.js · herkomst.js · meldingen.js
  js/weergaven/                  de zeven weergaven
  lettertypes/                   Inter (SIL Open Font License, zie LICENTIE.txt aldaar)
  voorbeeld/                     voorbeelddata (gemaakt, niet met de hand bewerken)
hulp/
  maak-voorbeeld.mjs             maakt web/voorbeeld            (npm run voorbeeld)
  contract-doc.mjs               zet de veldtabellen in CONTRACT.md  (npm run contract-doc)
  voorbeeldserver.mjs            voorbeelddata over de adressen van de verzamelaar  (npm start)
  varianten.mjs                  maakt varianten van een momentopname die het contract toestaat (voor de tests)
  kliktest.mjs                   klikt de voorkant door in een browser, op elke variant  (npm run kliktest, optioneel)
tests/
```

## Het contract wijzigen

1. Pas `web/contract/cockpit-v1.schema.json` aan (dit bestand is de bron).
2. `npm run contract-doc` zet de veldtabellen in CONTRACT.md opnieuw; de kolom "Bron op de server", die de beheerder invult, blijft staan.
3. Pas `hulp/maak-voorbeeld.mjs` aan en draai `npm run voorbeeld`.
4. `npm test`.

Een veld weghalen of een betekenis veranderen is een nieuwe hoofdversie (2.0.0); een veld erbij is een tussenversie (1.1.0). Zolang de verzamelaar nog niet bestaat, staat het contract op 1.0.0.

## Wat nog komt

Dit hoort bij versie 1 en is nog niet gebouwd:

- **De verzamelaar**: leest de bronnen op de server alleen-lezen, levert het contract en bedient de voorkant. Luistert alleen op 127.0.0.1 (de Cloudflare-tunnel en Access staan ervoor), alle paden en de poort in één instellingenbestand, geen geheimen in de repo. Voorstel: Python 3 met alleen de standaardbibliotheek. Eerst moet de beheerder in CONTRACT.md per veld de echte bron invullen en de open vragen (§8) beantwoorden.
- **Installatie voor de beheerder**: systemd-sjabloon, instellingenbestand, bijwerken via een vaste git-tag.
- **De proef tegen echte demobeurten**: wat de Cockpit toont moet exact overeenkomen met wat er gebeurde.

Versie 2 (later): de status van de Codex-threads, een promptlog en regienotities.
