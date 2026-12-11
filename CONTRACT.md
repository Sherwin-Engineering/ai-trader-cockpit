# Cockpit-contract v1

**Versie 1.0.0 · concept voor de beheerder (Surgical)**

Dit is het ene leescontract van de Cockpit. De **verzamelaar** op de server leest de echte bronnen (bestanden, diensten, Kuma) en levert ze in precies deze vorm. De **voorkant** leest alleen dit contract. Later leest ook de regie hieruit.

De machineleesbare vorm staat in [`web/contract/cockpit-v1.schema.json`](web/contract/cockpit-v1.schema.json). De veldtabellen onderaan dit document zijn daaruit gemaakt; de tests bewaken dat ze gelijk lopen.

**Wat ik van Surgical vraag:** vul bij elk veld de kolom *Bron op de server* in (bestand en sleutel, opdracht, of adres), en beantwoord de [open vragen](#8-open-vragen-aan-surgical). Waar een veld niet bestaat op de server: zeg dat, dan passen we het contract aan in plaats van iets te verzinnen.

---

## 1. Grondregels

1. **Eén benoemde bron per waarde.** Elk getal en elk lampje komt uit één live bron op de server. Niets wordt ingetypt, geschat of uit de leeskopie gehaald. De leeskopie is alleen voorbeeld voor het ontwerp.
2. **Herkomst reist mee.** Elke groep waarden (een *blok*) noemt zijn bron en het moment waarop de waarden voor het laatst waar waren. De voorkant toont dat bij aanraken van een waarde: de bron en hoe oud de waarde is.
3. **Nooit een gok.** Is een bron weg of onleesbaar, dan is het blok `onbekend` en zijn de waarden leeg. Is een bron te oud, dan is het blok `verouderd`: de laatste waarden blijven zichtbaar, maar duidelijk gemerkt met "verouderd sinds …". De verzamelaar vult nooit een standaardwaarde in.
4. **Alleen lezen.** De verzamelaar leest bestanden en Kuma en schrijft nergens. Hij kent alleen `GET`. Er is geen adres dat iets aan kamers, bewakers of rekeningen verandert.
5. **Geen geheimen.** Volledige rekeningnummers verlaten de server nooit: de verzamelaar maskeert ze tot `…` plus de laatste drie cijfers. Geen tokens, wachtwoorden of sleutels in dit contract, in `plek`, of in de repo.
6. **Letterlijk waar het om woorden gaat.** Redenen van de bewaker, besluiten en technische problemen van de trader, kernregels van de instructie en codes gaan letterlijk door. De verzamelaar en de voorkant vertalen, verkorten of herschrijven ze niet.

## 2. De leesdeur

De verzamelaar luistert alleen op `127.0.0.1` (Cloudflare-tunnel en Access ervoor). Vier adressen, allemaal `GET`, antwoord in JSON (UTF-8), `Cache-Control: no-store`:

| Adres | Geeft |
|---|---|
| `/api/v1/snapshot` | De hele **momentopname**: alle kamers, de bovenbalk en de bronnenlijst. |
| `/api/v1/stream` | De **stroom** (server-sent events): wijzigingen terwijl ze gebeuren. |
| `/api/v1/kamers/{kamer}/beurten/{beurt_id}` | Het **beurtverslag** van één beurt: alle stappen en de eindsamenvatting. Onbekende beurt: `404`. |
| `/contract/cockpit-v1.schema.json` | Dit contract in machineleesbare vorm. |

Elke andere methode dan `GET` geeft `405`.

## 3. De stroom

`/api/v1/stream` is een gewone server-sent-events-verbinding. Elk bericht heeft een oplopend `id:`, een `event:` en één regel `data:` met JSON.

| Event | Inhoud | Wanneer |
|---|---|---|
| `snapshot` | De hele momentopname | Als eerste bericht bij elke (her)verbinding. Na een onderbreking hoeft de verzamelaar dus niets na te sturen. |
| `blok` | `stroom_blok`: het pad van één blok en het hele nieuwe blok | Zodra een waarde of de staat van een blok veranderde. Het blok vervangt het oude in zijn geheel. |
| `vers` | `stroom_vers`: van één of meer blokken alleen de nieuwe meettijd | Zodra een bron opnieuw gelezen is en de waarden gelijk bleven. Zo blijft een blok vers zonder dat de hele inhoud opnieuw over de lijn gaat. Bundelen mag (bijvoorbeeld één bericht per seconde). |
| `stap` | `stroom_stap`: één stap van de lopende beurt | Zodra de trader een gereedschap start of afrondt. Een stap met een bekend `nr` vervangt de oude (van *bezig* naar *klaar*). |
| `hartslag` | `stroom_hartslag`: de klok van de server | Elke 15 seconden. |

Blijft de hartslag 45 seconden weg, dan toont de voorkant "geen verbinding met de verzamelaar sinds …" en gelden alle waarden als de stand van dat moment.

## 4. Afspraken over de vorm

- **Tijd.** Altijd UTC in ISO 8601 met `Z` (`2026-12-11T12:18:20Z`). De voorkant toont Nederlandse tijd (Europe/Amsterdam).
- **Geld.** Dollars als getal met punt (`10038.82`). De voorkant schrijft `$10.038,82`, `+$611,03` en `−$372,38`, zoals Kompas.
- **Grenzen zijn positieve getallen.** `dagrem_usd: 300` betekent een maximaal dagverlies van $300; de voorkant tekent het minteken.
- **Leeg is `null`, nooit een verzonnen waarde.** Elk veld is altijd aanwezig; onbekend is `null` waar het type dat toelaat. Alleen in `stap.details` zijn onderdelen aanwezig naar gelang het gereedschap. De voorkant toont een leeg veld als een streepje (—) met bij aanraken "de bron geeft voor deze waarde niets door"; een bron die helemaal ontbreekt toont hij als *onbekend*. Waar leeg iets betekent (geen stop, geen doel, geen vervaltijd) staat dat bij het veld.
- **Ruwe codes blijven ruw.** `PLACE`, `BUY`, `WAIT`, `COMPLETE`, `RISK_CHECKS_PASS`: de verzamelaar geeft door wat de bron schrijft. De voorkant zet er een Nederlands woord bij en toont een onbekende code ongewijzigd.
- **Gemeten en gelezen.** `gemeten_op` is het moment waarop de waarden waar waren *volgens de bron* (bij een meting: de tijd in de meting; bij een instellingenbestand: de laatste geslaagde lezing). `gelezen_op` is het moment waarop de verzamelaar het voor het laatst probeerde.
- **Verouderd.** Een blok is verouderd als de verzamelaar dat zegt (`staat`), óf als de voorkant ziet dat `gemeten_op` ouder is dan `max_leeftijd_s` van de bron. De voorkant rekent met de klok van de server (`server_tijd` en de hartslag), niet met de klok van de telefoon.
- **Voorbeelddata.** `voorbeeld: true` staat alleen in voorbeelddata. De voorkant toont dan een vaste balk "Voorbeelddata, niet live". De echte verzamelaar stuurt altijd `false`.

## 5. Wat de voorkant zelf afleidt

De voorkant rekent alleen met waarden uit het contract en laat bij aanraken zien waaruit. Meer dan dit leidt hij niet af:

| Op het scherm | Berekening |
|---|---|
| Resultaat totaal | `rekening.vermogen − instellingen.startsaldo_usd` |
| Resultaat vandaag | `rekening.vermogen − rekening.dagstart_vermogen` (onbekend als de dagbasis leeg is) |
| Nog tot het doel | `instellingen.doel_usd − resultaat totaal` |
| Ruimte tot de dagrem | `bewaker.dagrem_usd + resultaat vandaag` |
| Ruimte tot de totaalrem | `bewaker.totaalrem_usd + resultaat totaal` |
| Rem "bijna geraakt" | verbruik van een rem ≥ `bewaker.waarschuw_fractie` (alleen als die drempel gegeven is) |
| Beurt "vastgelopen" | een lopende beurt die langer duurt dan `klok.max_beurtduur_s` |
| Model wijkt af | `instellingen.model`/`redeneerniveau` verschilt van het model van de laatste of lopende beurt |
| Kleur van een uurblok | uit `beurten`: loopt nu · bewaker weigerde · onvolledig · klaar · overgeslagen |
| Bolletjes in de tijdlijn | uit `handelingen`; winst of verlies uit `resultaat_usd` |
| Markering "technisch probleem" op een uurblok | de beurt van dat uur heeft minstens één regel in `technische_problemen` |
| Statuszin en kleur van de tegel | de zwaarste van, in deze volgorde. Rood: geen verbinding, noodstop, rem geraakt, bewaker niet actief, Kuma neer voor deze kamer. Goud: doelslot bereikt. Oranje: onbekende of verouderde bron, vastgelopen beurt, rem bijna geraakt, weigering in de laatste beurt, onvolledige laatste beurt, klok uit, model wijkt onverwacht af. Blauw: er loopt een beurt. Anders grijs. |

## 6. Versies en contracttests

- `contract` volgt semver. **Hoofdversie** omhoog (2.0.0) bij elke wijziging die een lezer kan breken: een veld weg, een andere betekenis, een ander type. **Tussenversie** omhoog (1.1.0) bij een nieuw veld of blok. Lezers accepteren alleen hun eigen hoofdversie en tonen anders een duidelijke fout in plaats van half werkende gegevens.
- **Contracttests** (`npm test`): de voorbeelddata, elk stroombericht en elk beurtverslag worden tegen het schema gecontroleerd; dit document wordt tegen het schema gecontroleerd. De verzamelaar krijgt dezelfde test op zijn eigen uitvoer: hij levert niets af dat niet door het schema komt.
- De voorkant controleert elke binnenkomende momentopname ook zelf tegen het schema en toont een rode balk met de afwijkingen als de verzamelaar buiten het contract treedt.

## 7. Wat ik van de server nodig heb

Kort, per soort bron. De precieze velden staan in de tabellen bij [Velden](#9-velden).

| # | Wat | Voor | Hoe vers |
|---|---|---|---|
| 1 | Per kamer: de instellingen (fase, startsaldo, doel, minimum handelsdagen, dagtijdzone, **ingesteld model en redeneerniveau**, live aan/uit, welke bewaker) | Overzicht, Strategie | binnen 30 s na een wijziging |
| 2 | Per kamer: de uurklok (aan/uit, volgende start, laatste start, maximale beurtduur) | lampje Klok, "volgende beurt", vastgelopen beurt | 15 s |
| 3 | Per kamer: de noodstop (aan/uit, sinds, reden) | lampje Noodstop, melding | 5 s |
| 4 | Per kamer: de bewaker (leeft hij, de vijf grenzen, waarschuwdrempel, doelslot aan en bereikt) | lampje Bewaker, grafieklijnen, meldingen | 15 s |
| 5 | Per kamer: de rekeningstand live van de broker (saldo, vermogen, dagbasis met zekerheid, risico tot alle stops, handelsdagen), nummer gemaskeerd | kerncijfers, grafiek | 15 s |
| 6 | Per kamer: markt open/dicht voor het universum van de kamer | lampje Markt | 60 s |
| 7 | Per kamer: open posities en wachtende orders met **instap, stop en doel**, alleen uit de live bron | Posities | 15 s |
| 8 | Per kamer: de beurten van minstens 72 uur (start, einde, eindstatus, **model en redeneerniveau van de beurt zelf**, besluit, elke aanvraag met oordeel, code en **Nederlandse reden van de bewaker**), plus de uren die bewust zijn overgeslagen met reden | Tijdlijn, uurstrook, meldingen | 15 s |
| 9 | Per kamer: de order- en dealgeschiedenis van minstens 72 uur (geplaatst, geopend, gesloten met resultaat, ingetrokken of vervallen) | bolletjes in de tijdlijn | 30 s |
| 10 | Per kamer: het vermogen in de tijd sinds het begin van de fase, en per handelsdag de dagbasis | Grafiek | 60 s |
| 11 | Per kamer: de lopende beurt stap voor stap, **niet afgeschermd**: per gereedschap welke markten, periodes en indicatoren, welke nieuwskoppen, welke artikelen (volledig gelezen of niet), welke zoekopdrachten, de kandidaten met reden, elke aanvraag met het antwoord van de bewaker, en de eindsamenvatting | Live | per stap, binnen 2 s |
| 12 | Per kamer en beurt: hetzelfde als 11 voor een afgeronde beurt | terugkijken vanuit de tijdlijn; de proef "klopt het exact met wat er gebeurde" | op aanvraag |
| 13 | Per kamer en beurt: wat de trader onder de kop **TECHNISCHE PROBLEMEN** schreef in zijn dagboek en in zijn verslag (wat faalde, foutmelding, gevolg), letterlijk; of dat hij "geen" schreef; of dat de kop ontbreekt | bovenaan in Live, markering in de tijdlijn | 15 s (met de beurten) |
| 14 | Per kamer: het laatst vastgelegde besluit (actie, reden, horizon, kandidaten, belemmeringen) | Besluit | 15 s |
| 15 | Per kamer: het universum (klassen en markten), de instructie (versie, datum, vingerafdruk, kernregels letterlijk), sinds wanneer dit geldt en de wijzigingsgeschiedenis | Strategie | 60 s |
| 16 | Uptime Kuma: alle monitors met stand, sinds wanneer, laatste controle, reactietijd, bericht, en bij welke kamer een monitor hoort | bovenbalk, lampje Kuma, melding | 30 s |
| 17 | De achtergrondtests: naam, stand, voortgang, laatste bericht | bovenbalk | 15 s |
| 18 | De meldingen van de bewakers over alle kamers (soort, code, Nederlandse tekst) | bovenbalk, browsermeldingen | 5 s |
| 19 | Leesrechten voor één aparte gebruiker die alleen mag lezen, en een alleen-lezen ingang bij Kuma | de verzamelaar | eenmalig |

## 8. Open vragen aan Surgical

1. **Live bron.** Wat voedt `sudo ait59-live <kamer>` precies, en staat daar per gereedschap de inhoud in (koppen, artikeltitels, zoekopdrachten, indicatoren, kandidaten met reden, aanvragen)? De markdown in de leeskopie is afgeschermd ("opdrachttekst en uitvoer afgeschermd", `[getal]`). De Cockpit staat achter Access voor alleen de Founder, dus hij heeft de niet-afgeschermde vorm nodig. Welk bestand of welke stroom is dat?
2. **Reden van de bewaker.** In de leeskopie is `verdict.reason` een code. In welk veld staat sinds vandaag de Nederlandse reden met getallen? Blijft de code ernaast bestaan (graag: `code` én `reden`)?
3. **Model per beurt.** Is `service_status[].model` en `.reasoning` in `RESULT.json` de waarheid voor de beurt zelf? En waar staat het ingestelde model van de kamer?
4. **Noodstop.** Welke bron zegt of de noodstop aan staat, sinds wanneer en waarom?
5. **Kernregels.** Hoe halen we die letterlijk uit de instructie? Voorstel: een kopje `## Kernregels` in `model-work/AGENTS.md`; de verzamelaar neemt de opsommingstekens daaronder woordelijk over. Zonder zo'n kopje blijft de lijst leeg en toont de Cockpit alleen versie, datum en vingerafdruk.
6. **Wijzigingsgeschiedenis.** Waar staat wanneer model, redeneerniveau, instructie, live, klok, noodstop of remmen veranderden (git, een auditlog)?
7. **Vermogen in de tijd.** Is er een reeks (telemetrie van de bewaker)? Met welke tussenpoos? En waar staat de dagbasis per handelsdag (het middernachtbewijs)?
8. **Handelsdagen.** Wie telt die, en waar staat de teller?
9. **Waarschuwdrempel.** Kent het meldbeleid van de bewaker een drempel voor "rem bijna geraakt", of meldt de bewaker dat zelf als melding? Beide kan; zonder drempel meldt de Cockpit alleen wat de bewaker meldt.
10. **Markt open/dicht.** Welke bron geeft dat per kamer (het rooster van de broker)?
11. **Kuma.** Via welke alleen-lezen ingang (statuspagina-JSON, `/metrics` met leessleutel, of de database alleen-lezen)? En hoe weet ik welke monitor bij welke kamer hoort (tag, of naam)?
12. **Achtergrondtests.** Waar schrijven die hun stand?
13. **Overgeslagen uren.** Is ergens vastgelegd waarom een uur geen beurt had (klok uit, markt dicht, noodstop)? Anders toont de tijdlijn "geen beurt, reden onbekend".
14. **Verzamelaar.** Mijn voorstel: Python 3, alleen de standaardbibliotheek, één bestand plus instellingenbestand, eigen gebruiker met alleen leesrechten. Staat er Python 3.11 of nieuwer op de VPS, en is dat akkoord?
15. **Verversing.** De tijden bij elk blok zijn een voorstel. Zeg waar een bron minder vaak schrijft dan ik aanneem; dan zetten we `max_leeftijd_s` daar ruimer, zodat "verouderd" alleen verschijnt als er echt iets mis is.
16. **Technische problemen.** Hoe ziet de kop TECHNISCHE PROBLEMEN er precies uit in het dagboek en in het verslag van de trader: één regel per probleem, met vaste onderdelen (wat faalde, foutmelding, gevolg)? Zo ja, dan neemt de verzamelaar die drie onderdelen letterlijk over. Is het vrije tekst, dan komt de hele regel in `wat` en blijven `foutmelding` en `gevolg` leeg. Schrijft de trader letterlijk "geen" als er niets was? Alleen dan toont de Cockpit "geen"; ontbreekt de kop, dan toont hij "onbekend".

## 9. Velden

<!-- velden:begin (gemaakt door hulp/contract-doc.mjs; alleen de laatste kolom met de hand invullen) -->

### Momentopname

Het ene leescontract tussen de verzamelaar en zijn lezers (de voorkant, later ook de regie). Zie CONTRACT.md.

| Veld | Type | Betekenis |
|---|---|---|
| `contract` | tekst | Versie van dit contract (semver). Lezers accepteren alleen hoofdversie 1. |
| `voorbeeld` | ja/nee | true alleen bij voorbeelddata. De echte verzamelaar stuurt altijd false; de voorkant toont bij true een vaste balk 'voorbeelddata'. |
| `server_tijd` | tijdstip | Klok van de server bij het maken van deze momentopname. |
| `verzamelaar` | object | Over de verzamelaar zelf. |
| `verzamelaar.versie` | tekst | Versie (git-tag) van de verzamelaar. |
| `verzamelaar.gestart_op` | tijdstip | Start van de verzamelaar. |
| `bronnen` | tabel op sleutel van → bron | Alle benoemde bronnen, op sleutel. Elk blok verwijst naar precies één sleutel. |
| `bovenbalk` | object | De blokken van de bovenbalk. |
| `bovenbalk.kuma` | → blok kuma |  |
| `bovenbalk.tests` | → blok tests |  |
| `bovenbalk.meldingen` | → blok meldingen |  |
| `kamers` | lijst van → kamer | Alle kamers. |

### Bron

Eén benoemde live bron op de server. Elke bron staat één keer in `bronnen`; blokken verwijzen ernaar met hun sleutel.

| Veld | Type | Betekenis |
|---|---|---|
| `naam` | tekst | Leesbare naam van de bron, in het Nederlands (bv. 'Rekeningstand van de bewaker, kamer 1'). |
| `soort` | keuze: `bestand` · `opdracht` · `http` · `database` | Wat voor bron het is. |
| `plek` | tekst, of leeg | Pad, opdracht of adres op de server. Zonder geheimen, tokens of volledige rekeningnummers. |
| `verversing_s` | geheel getal | Om de hoeveel seconden de verzamelaar deze bron leest. |
| `max_leeftijd_s` | geheel getal | Na hoeveel seconden zonder verse meting de voorkant de waarden 'verouderd' noemt. |

### Blok (de kop van elk blok)

Elk blok heeft dezelfde kop. Zo weet de voorkant bij elke waarde uit welke bron hij komt en hoe oud hij is.

| Veld | Type | Betekenis |
|---|---|---|
| `bron` | tekst | Sleutel in 'bronnen': de ene benoemde bron waar alle waarden van dit blok uit komen. |
| `gemeten_op` | tijdstip, of leeg | Moment waarop deze waarden voor het laatst waar waren volgens de bron (bij een meting: de tijd in de meting; bij een instellingenbestand: de laatste geslaagde lezing). |
| `gelezen_op` | tijdstip, of leeg | Moment waarop de verzamelaar de bron voor het laatst probeerde te lezen. |
| `staat` | keuze: `ok` · `verouderd` · `onbekend` | ok = gelezen en vers; verouderd = gelezen maar ouder dan max_leeftijd_s; onbekend = bron ontbreekt of is onleesbaar. |
| `melding` | tekst, of leeg | Korte uitleg bij 'verouderd' of 'onbekend' (bv. 'bestand niet gevonden'). Anders leeg. |
| `waarden` | object, of leeg | De inhoud van het blok: zie de tabel van het blok zelf. |

### Kamer

Eén kamer. Naast deze velden heeft elke kamer de blokken: `instellingen`, `klok`, `noodstop`, `bewaker`, `rekening`, `markt`, `posities`, `beurten`, `handelingen`, `vermogensreeks`, `live`, `besluit`, `strategie`.

| Veld | Type | Betekenis | Bron op de server |
|---|---|---|---|
| `id` | tekst | Vaste sleutel van de kamer (bv. kamer1, kamer3, demo). |  |
| `naam` | tekst | Naam op de tegel (bv. Challenge 1). |  |
| `soort` | keuze: `challenge` · `demo` | Soort kamer. |  |
| `volgorde` | geheel getal | Vaste volgorde op het scherm (klein = links). |  |

### Blokken per kamer

#### instellingen — Instellingen van de kamer

Wat voor deze kamer is ingesteld. Verandert zelden.

- **Verversing:** elke 30 s · **verouderd na:** 120 s (voorstel; de echte waarden staan in `bronnen`)
- **Bronhint:** Vermoedelijk room_settings.json plus de modelkeuze van de kamer (model_roster.json / trader.config.toml).

| Veld | Type | Betekenis | Bron op de server |
|---|---|---|---|
| `fase` | tekst | Fase, ruwe code uit de kamerinstellingen (bv. CHALLENGE_PHASE_1, CHALLENGE_PHASE_2, FREE_TRIAL_PHASE_1). |  |
| `startsaldo_usd` | getal | Startsaldo van de rekening in dollars. |  |
| `doel_usd` | getal, of leeg | Winstdoel van deze fase in dollars boven het startsaldo (fase 1: 1000, fase 2: 500). |  |
| `min_handelsdagen` | geheel getal, of leeg | Minimaal aantal handelsdagen. |  |
| `dag_tijdzone` | tekst | Tijdzone waarin de handelsdag begint (bv. Europe/Prague). |  |
| `model` | tekst | Model dat voor deze kamer is ingesteld. |  |
| `redeneerniveau` | tekst, of leeg | Ingesteld redeneerniveau (bv. max, xhigh). |  |
| `live` | ja/nee | true = de kamer mag echte orders aanvragen; false = live staat uit. |  |
| `bewaker_backend` | tekst | Welke bewaker de kamer gebruikt: 'surgical' = de echte bewaker, 'mock' = simulatie. |  |
| `gewijzigd_op` | tijdstip, of leeg | Laatste wijziging van de instellingen. |  |

#### klok — Uurklok

De timer die elk uur een beurt start.

- **Verversing:** elke 15 s · **verouderd na:** 60 s (voorstel; de echte waarden staan in `bronnen`)
- **Bronhint:** Vermoedelijk de systemd-timer van de kamer (aan/uit, volgende start) en de time-out van de beurtdienst.

| Veld | Type | Betekenis | Bron op de server |
|---|---|---|---|
| `aan` | ja/nee | true = de klok start elk uur een beurt. |  |
| `volgende_beurt` | tijdstip, of leeg | Geplande start van de volgende beurt; leeg als de klok uit staat. |  |
| `laatste_start` | tijdstip, of leeg | Start van de laatste beurt. |  |
| `max_beurtduur_s` | geheel getal, of leeg | Na hoeveel seconden een beurt wordt afgebroken. De voorkant noemt een beurt 'vastgelopen' als hij langer loopt. |  |

#### noodstop — Noodstop

De noodstop van de kamer.

- **Verversing:** elke 5 s · **verouderd na:** 30 s (voorstel; de echte waarden staan in `bronnen`)
- **Bronhint:** Door Surgical aan te wijzen (vermoedelijk de FOUNDER_FLAT-stand van de bewaker).

| Veld | Type | Betekenis | Bron op de server |
|---|---|---|---|
| `actief` | ja/nee | true = de noodstop staat aan. |  |
| `sinds` | tijdstip, of leeg | Sinds wanneer de noodstop aan staat. |  |
| `reden` | tekst, of leeg | Reden, letterlijk uit de bron. |  |

#### bewaker — Bewaker en remmen

Of de bewaker leeft, en de grenzen die hij handhaaft. Alle bedragen komen uit het beleid van de bewaker, niet uit de voorkant.

- **Verversing:** elke 15 s · **verouderd na:** 60 s (voorstel; de echte waarden staan in `bronnen`)
- **Bronhint:** Vermoedelijk het risicobeleid van de bewaker (ait39_risk_policy) en zijn dienststatus.

| Veld | Type | Betekenis | Bron op de server |
|---|---|---|---|
| `actief` | ja/nee | true = de bewaker draait en beoordeelt aanvragen. |  |
| `laatste_teken` | tijdstip, of leeg | Laatste levensteken van de bewaker. |  |
| `risico_per_trade_usd` | getal | Maximaal risico per trade in dollars (300). |  |
| `dagrem_usd` | getal | Eigen dagrem: maximaal verlies per handelsdag in dollars, als positief getal (300). |  |
| `totaalrem_usd` | getal | Eigen totaalrem: maximaal verlies onder het startsaldo, als positief getal (800). |  |
| `ftmo_dag_usd` | getal | Daggrens van FTMO, als positief getal (500). |  |
| `ftmo_totaal_usd` | getal | Totaalgrens van FTMO, als positief getal (1000). |  |
| `waarschuw_fractie` | getal, of leeg | Vanaf welk deel van een rem de bewaker waarschuwt (bv. 0.8). Leeg = geen waarschuwdrempel; dan meldt de voorkant alleen wat de bewaker zelf meldt. |  |
| `doelslot_aan` | ja/nee | true = het doelslot sluit alles bij het doel. |  |
| `doelslot_bereikt_op` | tijdstip, of leeg | Moment waarop het doelslot alles sloot; leeg als dat niet gebeurd is. |  |

#### rekening — Rekening

De stand van de rekening, live van de broker via de bewaker.

- **Verversing:** elke 15 s · **verouderd na:** 90 s (voorstel; de echte waarden staan in `bronnen`)
- **Bronhint:** Vermoedelijk de rekeningkaart van de bewaker (ait39-account-monitor).

| Veld | Type | Betekenis | Bron op de server |
|---|---|---|---|
| `masker` | tekst | Rekeningnummer, altijd gemaskeerd: … plus de laatste drie cijfers (bv. …052). Het volledige nummer verlaat de server nooit. |  |
| `valuta` | tekst | Valuta van de rekening (USD). |  |
| `saldo` | getal | Saldo (gesloten resultaat verwerkt). |  |
| `vermogen` | getal | Vermogen (saldo plus open resultaat). |  |
| `dagstart_vermogen` | getal, of leeg | Vermogen bij het begin van de handelsdag: de basis voor de dagrem. |  |
| `dagstart_staat` | keuze: `bevestigd` · `voorzichtig` · `onbekend` | Hoe zeker de dagbasis is: bevestigd (VERIFIED), voorzichtig (CONSERVATIVE_FALLBACK) of onbekend (UNKNOWN). |  |
| `risico_open_usd` | getal, of leeg | Risico tot alle stops van open posities en orders samen, in dollars. |  |
| `handelsdagen` | geheel getal, of leeg | Aantal getelde handelsdagen in deze fase. |  |

#### markt — Markt open of dicht

Of de markten van deze kamer nu open zijn.

- **Verversing:** elke 60 s · **verouderd na:** 300 s (voorstel; de echte waarden staan in `bronnen`)
- **Bronhint:** Vermoedelijk het handelsrooster van de broker (BROKER_SCHEDULE) via de bewaker.

| Veld | Type | Betekenis | Bron op de server |
|---|---|---|---|
| `open` | ja/nee | true = minstens één markt uit het universum van deze kamer is nu open. |  |
| `open_aantal` | geheel getal, of leeg | Aantal markten dat nu open is. |  |
| `totaal_aantal` | geheel getal, of leeg | Aantal markten in het universum. |  |
| `volgende_wissel` | tijdstip, of leeg | Eerstvolgende moment waarop open/dicht verandert. |  |
| `volgende_wissel_soort` | keuze: `opent` · `sluit`, of leeg | Wat er dan gebeurt. |  |

#### posities — Posities en orders

Open posities en wachtende orders met instap, stop en doel. Alleen uit de live bron op de server.

- **Verversing:** elke 15 s · **verouderd na:** 90 s (voorstel; de echte waarden staan in `bronnen`)
- **Bronhint:** De live brokerstand via de bewaker (ait39-account-exposure). Nooit de leeskopie.

| Veld | Type | Betekenis | Bron op de server |
|---|---|---|---|
| `posities[]` | lijst | Open posities. |  |
| `posities[].id_masker` | tekst, of leeg | Kenmerk van de positie, ingekort. |  |
| `posities[].symbool` | tekst | Markt. |  |
| `posities[].richting` | keuze: `BUY` · `SELL` | Koop of verkoop. |  |
| `posities[].omvang` | getal | Omvang in eenheden van de broker. |  |
| `posities[].eenheid` | tekst, of leeg | Eenheid van de omvang (bv. eenheden, contracten). |  |
| `posities[].decimalen` | geheel getal, of leeg | Aantal decimalen van de prijs van deze markt. |  |
| `posities[].instap` | getal | Instapprijs. |  |
| `posities[].stop` | getal, of leeg | Stop; leeg = geen stop. |  |
| `posities[].doel` | getal, of leeg | Koersdoel; leeg = geen doel. |  |
| `posities[].koers` | getal, of leeg | Laatste koers. |  |
| `posities[].open_resultaat_usd` | getal, of leeg | Open resultaat in dollars. |  |
| `posities[].risico_tot_stop_usd` | getal, of leeg | Verlies in dollars als de stop geraakt wordt. |  |
| `posities[].geopend_op` | tijdstip | Moment van openen. |  |
| `orders[]` | lijst | Wachtende orders. |  |
| `orders[].id_masker` | tekst, of leeg | Kenmerk van de order, ingekort. |  |
| `orders[].symbool` | tekst | Markt. |  |
| `orders[].richting` | keuze: `BUY` · `SELL` | Koop of verkoop. |  |
| `orders[].ordersoort` | tekst | Soort order, ruwe code: LIMIT of STOP. |  |
| `orders[].omvang` | getal | Omvang in eenheden van de broker. |  |
| `orders[].eenheid` | tekst, of leeg | Eenheid van de omvang. |  |
| `orders[].decimalen` | geheel getal, of leeg | Aantal decimalen van de prijs van deze markt. |  |
| `orders[].prijs` | getal | Orderprijs. |  |
| `orders[].stop` | getal, of leeg | Stop; leeg = geen stop. |  |
| `orders[].doel` | getal, of leeg | Koersdoel; leeg = geen doel. |  |
| `orders[].risico_usd` | getal, of leeg | Risico tot de stop in dollars. |  |
| `orders[].geplaatst_op` | tijdstip | Moment van plaatsen. |  |
| `orders[].geldig_tot` | tijdstip, of leeg | Vervaltijd; leeg = geen vervaltijd. |  |

#### beurten — Beurten (tijdlijn)

De beurten van de uurklok met uitkomst, model en alle aanvragen aan de bewaker.

- **Verversing:** elke 15 s · **verouderd na:** 120 s (voorstel; de echte waarden staan in `bronnen`)
- **Bronhint:** Vermoedelijk runs/INDEX.json en runs/<id>/RESULT.json (status, decisions, guard_requests, service_status.model).

| Veld | Type | Betekenis | Bron op de server |
|---|---|---|---|
| `beurten` | lijst van → beurt | Alle beurten van de laatste 72 uur of meer, oudste eerst. |  |
| `overgeslagen[]` | lijst | Uren waarin bewust geen beurt startte, met reden. Een uur zonder beurt en zonder regel hier toont de voorkant als 'geen beurt, reden onbekend'. |  |
| `overgeslagen[].uur` | tijdstip | Het hele uur waarin geen beurt startte. |  |
| `overgeslagen[].reden_code` | tekst | Waarom: KLOK_UIT, MARKT_DICHT, NOODSTOP of ANDERS. |  |
| `overgeslagen[].reden` | tekst, of leeg | Toelichting, letterlijk uit de bron. |  |

#### handelingen — Handelingen (bolletjes in de tijdlijn)

Wat er bij de broker gebeurde: geopend, geplaatst, gesloten, ingetrokken.

- **Verversing:** elke 30 s · **verouderd na:** 180 s (voorstel; de echte waarden staan in `bronnen`)
- **Bronhint:** De order- en dealgeschiedenis van de broker via de bewaker.

| Veld | Type | Betekenis | Bron op de server |
|---|---|---|---|
| `handelingen[]` | lijst | Handelingen van de laatste 72 uur of meer, oudste eerst. |  |
| `handelingen[].id` | tekst | Kenmerk van de handeling. |  |
| `handelingen[].tijd` | tijdstip | Moment van de handeling bij de broker. |  |
| `handelingen[].soort` | keuze: `positie_geopend` · `limiet_geplaatst` · `positie_gesloten` · `order_ingetrokken` | positie_geopend = positie geopend (ook gevulde limiet); limiet_geplaatst = wachtende order geplaatst; positie_gesloten = positie gesloten; order_ingetrokken = order ingetrokken, geannuleerd of vervallen. |  |
| `handelingen[].symbool` | tekst | Markt. |  |
| `handelingen[].richting` | keuze: `BUY` · `SELL`, of leeg | Koop of verkoop. |  |
| `handelingen[].omvang` | getal, of leeg | Omvang. |  |
| `handelingen[].resultaat_usd` | getal, of leeg | Bij positie_gesloten: het gerealiseerde resultaat in dollars (winst positief, verlies negatief). Anders leeg. |  |
| `handelingen[].toelichting` | tekst, of leeg | Korte toelichting uit de bron (bv. 'vervallen om 17:45'). |  |

#### vermogensreeks — Vermogen in de tijd (grafiek)

Het verloop van het vermogen, voor de grafiek tegen doel en remmen.

- **Verversing:** elke 60 s · **verouderd na:** 300 s (voorstel; de echte waarden staan in `bronnen`)
- **Bronhint:** Vermoedelijk de telemetrie van de bewaker (ait39_telemetry) en zijn middernachtbewijs.

| Veld | Type | Betekenis | Bron op de server |
|---|---|---|---|
| `punten[]` | lijst | Vermogen sinds het begin van de fase, oudste eerst. Minstens één punt per uur; fijner mag. |  |
| `punten[].t` | tijdstip | Meetmoment. |  |
| `punten[].vermogen` | getal | Vermogen op dat moment. |  |
| `dagstarten[]` | lijst | Per handelsdag de dagbasis voor de dagrem, oudste eerst. |  |
| `dagstarten[].dag` | tekst | Handelsdag (JJJJ-MM-DD in de dagtijdzone). |  |
| `dagstarten[].begint_op` | tijdstip | Begin van die handelsdag. |  |
| `dagstarten[].vermogen` | getal, of leeg | Dagbasis: vermogen bij het begin van die dag. Leeg = onbekend. |  |

#### live — Lopende beurt (live)

De beurt die nu loopt, stap voor stap. Nieuwe stappen komen ook los binnen via de stroom.

- **Verversing:** elke 2 s · **verouderd na:** 30 s (voorstel; de echte waarden staan in `bronnen`)
- **Bronhint:** De bron achter `sudo ait59-live <kamer>` op de server (niet de markdown in de leeskopie), aangevuld met wat het kamerloket per gereedschap vastlegt.
- **Leeg:** `waarden` is leeg (null) als er loopt nu geen beurt.

| Veld | Type | Betekenis | Bron op de server |
|---|---|---|---|
| `beurt_id` | tekst | Kenmerk van de lopende beurt. |  |
| `gestart_op` | tijdstip | Start van de beurt. |  |
| `model` | tekst, of leeg | Model van deze beurt. |  |
| `redeneerniveau` | tekst, of leeg | Redeneerniveau van deze beurt. |  |
| `stappen` | lijst van → stap | Alle stappen tot nu toe, in volgorde. |  |
| `technische_problemen` | lijst van → probleem, of leeg | Wat de trader tot nu toe onder de kop TECHNISCHE PROBLEMEN schreef. null zolang hij dagboek en verslag van deze beurt nog niet geschreven heeft. |  |

#### besluit — Laatste besluit

Het laatst vastgelegde besluit van de trader.

- **Verversing:** elke 15 s · **verouderd na:** 120 s (voorstel; de echte waarden staan in `bronnen`)
- **Bronhint:** Vermoedelijk het laatste item van 'decisions' in het nieuwste RESULT.json.
- **Leeg:** `waarden` is leeg (null) als er is in deze kamer nog geen besluit vastgelegd.

| Veld | Type | Betekenis | Bron op de server |
|---|---|---|---|
| `beurt_id` | tekst | Beurt waarin het besluit viel. |  |
| `vastgelegd_op` | tijdstip | Moment van vastleggen. |  |
| `actie` | tekst | Het besluit, ruwe code: WAIT, TRADE of MANAGE. |  |
| `reden` | tekst | De reden van de trader, letterlijk. |  |
| `horizon` | tekst, of leeg | Tot wanneer het besluit geldt, letterlijk. |  |
| `kandidaten` | lijst van → kandidaat | Bekeken markten met reden. |  |
| `belemmeringen` | lijst van → belemmering | Wat misging. |  |

#### strategie — Strategie

Wat deze kamer uniek maakt. Model, redeneerniveau, risico, remmen, fase en doel staan in de blokken 'instellingen' en 'bewaker'; dit blok voegt universum, instructie en geschiedenis toe.

- **Verversing:** elke 60 s · **verouderd na:** 600 s (voorstel; de echte waarden staan in `bronnen`)
- **Bronhint:** Vermoedelijk model-work/AGENTS.md (instructie + sha256), de instrumentenlijst van de bewaker en een wijzigingslog (git of auditlog).

| Veld | Type | Betekenis | Bron op de server |
|---|---|---|---|
| `universum` | object | Het universum van de kamer. |  |
| `universum.klassen` | lijst van tekst | Welke soorten markten de kamer mag handelen. |  |
| `universum.symbolen` | lijst van tekst | Alle markten in het universum. |  |
| `instructie` | object | De vaste instructie van de trader. |  |
| `instructie.versie` | tekst, of leeg | Versie van de instructie. |  |
| `instructie.datum` | tijdstip, of leeg | Datum van de instructie. |  |
| `instructie.sha256` | tekst | Vingerafdruk van het instructiebestand. |  |
| `instructie.kernregels` | lijst van tekst | De kernregels, letterlijk uit het instructiebestand. De verzamelaar kiest of herschrijft geen woorden. |  |
| `geldig_sinds` | tijdstip, of leeg | Sinds wanneer de huidige combinatie van instellingen en instructie geldt. |  |
| `geschiedenis[]` | lijst | Wijzigingen, nieuwste eerst. |  |
| `geschiedenis[].tijd` | tijdstip | Moment van de wijziging. |  |
| `geschiedenis[].onderdeel` | tekst | Wat er veranderde (bv. model, redeneerniveau, instructie, noodstop, live, klok, remmen). |  |
| `geschiedenis[].van` | tekst, of leeg | Oude waarde. |  |
| `geschiedenis[].naar` | tekst, of leeg | Nieuwe waarde. |  |

### Blokken van de bovenbalk

#### kuma — Uptime Kuma

De stand van de diensten volgens Uptime Kuma. Alleen lezen.

- **Verversing:** elke 30 s · **verouderd na:** 120 s (voorstel)
- **Bronhint:** Uptime Kuma (alleen-lezen: statuspagina-API of metrics). Het leestoken staat in het instellingenbestand op de server, nooit in de repo.

| Veld | Type | Betekenis | Bron op de server |
|---|---|---|---|
| `monitors[]` | lijst | Alle monitors. |  |
| `monitors[].id` | tekst | Kenmerk van de monitor in Kuma. |  |
| `monitors[].naam` | tekst | Naam van de monitor. |  |
| `monitors[].kamer` | tekst, of leeg | Kamer waar de monitor bij hoort (id), of leeg voor algemene diensten. |  |
| `monitors[].staat` | keuze: `op` · `neer` · `wacht` · `onderhoud` | Stand volgens Kuma. |  |
| `monitors[].sinds` | tijdstip, of leeg | Sinds wanneer deze stand geldt. |  |
| `monitors[].laatste_controle` | tijdstip, of leeg | Laatste controle door Kuma. |  |
| `monitors[].reactietijd_ms` | getal, of leeg | Laatste reactietijd in milliseconden. |  |
| `monitors[].bericht` | tekst, of leeg | Bericht van Kuma bij de laatste controle. |  |

#### tests — Achtergrondtests

Tests die op de achtergrond lopen.

- **Verversing:** elke 15 s · **verouderd na:** 120 s (voorstel)
- **Bronhint:** Door Surgical aan te wijzen (waar de achtergrondtests hun stand schrijven).

| Veld | Type | Betekenis | Bron op de server |
|---|---|---|---|
| `tests[]` | lijst | Lopende tests en de laatst afgeronde. |  |
| `tests[].id` | tekst | Kenmerk van de test. |  |
| `tests[].naam` | tekst | Naam van de test. |  |
| `tests[].kamer` | tekst, of leeg | Kamer (id) of leeg. |  |
| `tests[].staat` | keuze: `loopt` · `geslaagd` · `mislukt` · `wacht` | Stand van de test. |  |
| `tests[].gestart_op` | tijdstip, of leeg | Start. |  |
| `tests[].geeindigd_op` | tijdstip, of leeg | Einde. |  |
| `tests[].stap` | geheel getal, of leeg | Huidige stap. |  |
| `tests[].stappen_totaal` | geheel getal, of leeg | Totaal aantal stappen. |  |
| `tests[].bericht` | tekst, of leeg | Laatste bericht van de test. |  |

#### meldingen — Meldingen van de bewakers

Wat de bewakers het laatst meldden, over alle kamers.

- **Verversing:** elke 5 s · **verouderd na:** 60 s (voorstel)
- **Bronhint:** Vermoedelijk het meldingenlog van de bewaker (ait39_guard_notify).

| Veld | Type | Betekenis | Bron op de server |
|---|---|---|---|
| `meldingen[]` | lijst | De laatste meldingen, nieuwste eerst (minstens de laatste 20). |  |
| `meldingen[].id` | tekst | Uniek kenmerk van de melding (voor ontdubbelen van browsermeldingen). |  |
| `meldingen[].tijd` | tijdstip | Moment van de melding. |  |
| `meldingen[].kamer` | tekst, of leeg | Kamer (id) of leeg. |  |
| `meldingen[].soort` | tekst | Soort: weigering, toegestaan, noodstop, rem_bijna, rem_geraakt, doelslot, beurt of overig. |  |
| `meldingen[].code` | tekst, of leeg | Code van de bewaker. |  |
| `meldingen[].tekst` | tekst | De Nederlandse tekst van de bewaker, letterlijk. |  |

### Gedeelde vormen

Deze vormen komen in meerdere blokken terug.

#### beurt

Eén beurt van de uurklok.

| Veld | Type | Betekenis | Bron op de server |
|---|---|---|---|
| `id` | tekst | Kenmerk van de beurt (bv. hourly-20261211T120003Z). |  |
| `gepland_op` | tijdstip | Het hele uur waar de beurt bij hoort (het uurblok in de tijdlijn). |  |
| `gestart_op` | tijdstip | Werkelijke start. |  |
| `geeindigd_op` | tijdstip, of leeg | Werkelijk einde; leeg zolang de beurt loopt. |  |
| `staat` | keuze: `loopt` · `klaar` · `onvolledig` | loopt = nu bezig; klaar = volledig afgerond; onvolledig = afgebroken of fout. |  |
| `eindstatus` | tekst, of leeg | Ruwe eindstatus uit het beurtverslag (COMPLETE, INCOMPLETE, KILLED, ERROR, TIMEOUT). |  |
| `model` | tekst, of leeg | Model waarop deze beurt werkelijk draaide, uit het eigen beurtverslag. |  |
| `redeneerniveau` | tekst, of leeg | Redeneerniveau van deze beurt, uit het eigen beurtverslag. |  |
| `besluit` | tekst, of leeg | Besluit van de beurt, ruwe code: WAIT, TRADE of MANAGE. |  |
| `aanvragen` | lijst van → aanvraag | Alle aanvragen aan de bewaker in deze beurt. |  |
| `technische_problemen` | lijst van → probleem, of leeg | Wat de trader onder de kop TECHNISCHE PROBLEMEN schreef in zijn dagboek en verslag van deze beurt. Lege lijst = de trader schreef "geen". null = de kop ontbreekt of is nog niet geschreven (lopende of afgebroken beurt): dan toont de voorkant "onbekend", niet "geen". |  |

#### aanvraag

Eén aanvraag aan de bewaker met zijn oordeel.

| Veld | Type | Betekenis | Bron op de server |
|---|---|---|---|
| `id` | tekst | Kenmerk van de aanvraag bij de bewaker. |  |
| `tijd` | tijdstip | Moment van het oordeel van de bewaker. |  |
| `actie` | tekst | Wat er gevraagd werd, de ruwe code van de bewaker: PLACE, CANCEL, CLOSE of MODIFY. |  |
| `symbool` | tekst, of leeg | Markt waar de aanvraag over gaat (bv. GBPAUD). |  |
| `richting` | keuze: `BUY` · `SELL`, of leeg | Koop of verkoop. |  |
| `ordersoort` | tekst, of leeg | Soort order, ruwe code: MARKET, LIMIT of STOP. |  |
| `omvang` | getal, of leeg | Gevraagde omvang in eenheden van de broker. |  |
| `instap` | getal, of leeg | Gevraagde instapprijs. |  |
| `stop` | getal, of leeg | Gevraagde stop. |  |
| `doel` | getal, of leeg | Gevraagd koersdoel. |  |
| `risico_usd` | getal, of leeg | Risico tot de stop in dollars, zoals de bewaker het berekende. |  |
| `toegestaan` | ja/nee | true = toegestaan, false = geweigerd. |  |
| `code` | tekst | Code van het oordeel (bv. RISK_CHECKS_PASS, QUOTE_STALE). |  |
| `reden` | tekst | De Nederlandse reden van de bewaker, letterlijk, met getallen. De voorkant vertaalt of bewerkt deze tekst niet. |  |
| `verzonden` | ja/nee, of leeg | true = naar de broker verzonden; false = niet verzonden. |  |

#### probleem

Eén technisch probleem onder de kop TECHNISCHE PROBLEMEN in het dagboek of het verslag van de trader. Letterlijk overgenomen, niet door de verzamelaar bedacht.

| Veld | Type | Betekenis | Bron op de server |
|---|---|---|---|
| `wat` | tekst | Wat er faalde, in de woorden van de trader. |  |
| `foutmelding` | tekst, of leeg | De foutmelding zoals de trader haar noteerde; leeg als hij er geen gaf. |  |
| `gevolg` | tekst, of leeg | Wat het gevolg was voor de beurt; leeg als hij dat niet noteerde. |  |
| `uit` | lijst van tekst | In welk stuk van de trader dit staat: zijn dagboek, zijn verslag of allebei. |  |

#### stap

Eén stap van de trader binnen een beurt.

| Veld | Type | Betekenis | Bron op de server |
|---|---|---|---|
| `nr` | geheel getal | Volgnummer binnen de beurt, oplopend vanaf 1. Een stap die van 'bezig' naar 'klaar' gaat houdt hetzelfde nummer. |  |
| `tijd` | tijdstip | Start van de stap. |  |
| `klaar_op` | tijdstip, of leeg | Einde van de stap; leeg zolang hij bezig is. |  |
| `gereedschap` | tekst | Naam van het gereedschap zoals het kamerloket het noemt (bv. bars, indicator, news, news_read, browser, web_search, calendar, account, overview, indicator_scan, memory_read, memory_write, record_decision, trade_request, report_write, beurt). |  |
| `staat` | keuze: `bezig` · `klaar` · `fout` | Stand van de stap. |  |
| `fout` | tekst, of leeg | Foutmelding bij staat 'fout'. |  |
| `details` | object | Wat de stap precies deed. Alleen de onderdelen die bij het gereedschap horen zijn aanwezig. |  |
| `details.symbolen` | lijst van tekst | Markten waar de stap over ging. *(alleen aanwezig als het van toepassing is)* |  |
| `details.periodes` | lijst van tekst | Tijdsperiodes. *(alleen aanwezig als het van toepassing is)* |  |
| `details.indicatoren` | lijst van tekst | Berekende indicatoren. *(alleen aanwezig als het van toepassing is)* |  |
| `details.groep` | tekst | Nieuwsgroep (bv. primary, market). *(alleen aanwezig als het van toepassing is)* |  |
| `details.koppen[]` | lijst | Nieuwskoppen die de stap opleverde. *(alleen aanwezig als het van toepassing is)* |  |
| `details.koppen[].titel` | tekst | Kop van het nieuwsbericht. |  |
| `details.koppen[].bron` | tekst, of leeg | Uitgever. |  |
| `details.koppen[].tijd` | tijdstip, of leeg | Publicatietijd. |  |
| `details.koppen[].url` | tekst, of leeg | Adres van het bericht. |  |
| `details.artikel` | object | Het artikel dat gelezen werd. *(alleen aanwezig als het van toepassing is)* |  |
| `details.artikel.titel` | tekst | Titel van het gelezen artikel. |  |
| `details.artikel.bron` | tekst, of leeg | Uitgever. |  |
| `details.artikel.url` | tekst, of leeg | Adres. |  |
| `details.artikel.gepubliceerd_op` | tijdstip, of leeg | Publicatietijd. |  |
| `details.artikel.volledig` | ja/nee, of leeg | true = bewezen volledig gelezen (tot het einde). |  |
| `details.zoekopdracht` | tekst | De letterlijke zoekopdracht. *(alleen aanwezig als het van toepassing is)* |  |
| `details.resultaten[]` | lijst | Zoekresultaten. *(alleen aanwezig als het van toepassing is)* |  |
| `details.resultaten[].titel` | tekst | Titel van het resultaat. |  |
| `details.resultaten[].url` | tekst, of leeg | Adres. |  |
| `details.kalender[]` | lijst | Gelezen kalendergebeurtenissen. *(alleen aanwezig als het van toepassing is)* |  |
| `details.kalender[].tijd` | tijdstip | Tijd van de gebeurtenis. |  |
| `details.kalender[].valuta` | tekst, of leeg | Valuta of regio. |  |
| `details.kalender[].titel` | tekst | Naam van de gebeurtenis. |  |
| `details.kalender[].belang` | tekst, of leeg | Belang volgens de kalender (bv. hoog). |  |
| `details.soort` | tekst | Soort geheugen of verslag (bv. plan, les, journal). *(alleen aanwezig als het van toepassing is)* |  |
| `details.besluit` | → besluit | Het besluit dat in deze stap werd vastgelegd. *(alleen aanwezig als het van toepassing is)* |  |
| `details.aanvraag` | → aanvraag | De aanvraag aan de bewaker met zijn oordeel. *(alleen aanwezig als het van toepassing is)* |  |
| `details.tekst` | tekst | Vrije tekst uit de bron (bv. de samenvatting uit het beurtverslag). *(alleen aanwezig als het van toepassing is)* |  |

#### besluit

Een vastgelegd besluit van de trader.

| Veld | Type | Betekenis | Bron op de server |
|---|---|---|---|
| `actie` | tekst | Het besluit, ruwe code: WAIT, TRADE of MANAGE. |  |
| `reden` | tekst | De reden van de trader, letterlijk uit het vastgelegde besluit. |  |
| `horizon` | tekst, of leeg | Tot wanneer het besluit geldt, letterlijk. |  |
| `kandidaten` | lijst van → kandidaat | Bekeken markten met reden. |  |
| `belemmeringen` | lijst van → belemmering | Wat misging tijdens de beurt. |  |

#### kandidaat

| Veld | Type | Betekenis | Bron op de server |
|---|---|---|---|
| `symbool` | tekst | Markt. |  |
| `blijft` | ja/nee | true = blijft kandidaat, false = valt af. |  |
| `reden` | tekst | Reden van de trader waarom de kandidaat blijft of afvalt, letterlijk uit het besluit. |  |

#### belemmering

| Veld | Type | Betekenis | Bron op de server |
|---|---|---|---|
| `gereedschap` | tekst | Gereedschap dat faalde. |  |
| `doel` | tekst, of leeg | Waar het gereedschap zich op richtte. |  |
| `fout` | tekst | De foutmelding. |  |
| `vervolg` | tekst, of leeg | Wat de trader daarna deed. |  |

#### samenvatting

Eindsamenvatting van een afgeronde beurt.

| Veld | Type | Betekenis | Bron op de server |
|---|---|---|---|
| `eindstatus` | tekst | Ruwe eindstatus (COMPLETE, INCOMPLETE, KILLED, ERROR, TIMEOUT). |  |
| `besluit` | tekst, of leeg | Eindbesluit, ruwe code. |  |
| `duur_s` | getal, of leeg | Duur van de beurt in seconden. |  |
| `tellingen` | tabel op sleutel van geheel getal | Aantal aanroepen per gereedschap (uit het beurtverslag). |  |
| `tekst` | tekst, of leeg | De samenvatting uit het beurtverslag, letterlijk. |  |

### Beurtverslag en stroomberichten

#### beurtverslag

Het volledige verslag van één beurt: GET /api/v1/kamers/{kamer}/beurten/{beurt_id}.

| Veld | Type | Betekenis |
|---|---|---|
| `contract` | tekst | Versie van het contract. |
| `voorbeeld` | ja/nee | true alleen bij voorbeelddata. |
| `kamer` | tekst | Kamer (id). |
| `bron` | tekst | Sleutel van de bron (zoals in 'bronnen' van de momentopname). |
| `gemeten_op` | tijdstip, of leeg | Moment waarop het verslag voor het laatst waar was. |
| `beurt` | → beurt |  |
| `stappen` | lijst van → stap | Alle stappen van de beurt, in volgorde. |
| `samenvatting` | → samenvatting, of leeg |  |

#### stroom_blok

Stroombericht 'blok': één blok heeft nieuwe waarden of een nieuwe staat.

| Veld | Type | Betekenis |
|---|---|---|
| `pad` | tekst | Welk blok vervangen wordt: 'bovenbalk/<blok>' of 'kamers/<kamer-id>/<blok>'. |
| `blok` | object | Het hele nieuwe blok, in dezelfde vorm als in de momentopname. |

#### stroom_vers

Stroombericht 'vers': een bron is opnieuw gelezen en de waarden zijn gelijk gebleven. Alleen de meettijd schuift op; staat en waarden blijven. Verandert de staat of een waarde, dan komt er een bericht 'blok'.

| Veld | Type | Betekenis |
|---|---|---|
| `metingen[]` | lijst | De blokken die opnieuw gemeten zijn zonder dat hun waarden veranderden. |
| `metingen[].pad` | tekst | Welk blok: zelfde schrijfwijze als bij het bericht 'blok'. |
| `metingen[].gemeten_op` | tijdstip | Nieuwe meettijd van het blok. |
| `metingen[].gelezen_op` | tijdstip | Wanneer de verzamelaar de bron las. |

#### stroom_stap

Stroombericht 'stap': een nieuwe of bijgewerkte stap van de lopende beurt.

| Veld | Type | Betekenis |
|---|---|---|
| `kamer` | tekst | Kamer (id). |
| `beurt_id` | tekst | De lopende beurt. |
| `stap` | → stap |  |

#### stroom_hartslag

Stroombericht 'hartslag': elke 15 seconden, zodat de voorkant weet dat de verbinding leeft.

| Veld | Type | Betekenis |
|---|---|---|
| `server_tijd` | tijdstip | Klok van de server. |

<!-- velden:eind -->
