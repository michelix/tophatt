# Wochenfahrplan auf der Übersicht + Handy-Kopfzeile (Entwurf)

Stand 2026-12-08, vom Nutzer freigegeben („ja“).

## Warum
- Auf dem Handy (390 px) ist die Kopfzeile 736 px breit: Build-Stempel und Sprachwahl schieben sie über den Rand, jede Seite lässt sich seitlich verschieben.
- Die Woche mit TopHatt hat eine feste Reihenfolge (HO-Download, Gegnercheck, Aufstellung speichern, zweites Spiel, Training), verteilt auf 16 Menüpunkte. Die Übersicht zeigt Kacheln, aber nicht, was als Nächstes zu tun ist.

## Ziele
1. Handy (≤ 600 px): kein seitliches Scrollen. Build-Stempel wandert ins Seitenmenü (unter den Datenstand), Sprachwahl zeigt nur das Kürzel (DE, EN, ES, IT, PL). Desktop unverändert.
2. Karte „Diese Woche“ auf der Übersicht zwischen Spiel-Banner und Kacheln. Sechs Schritte, jeder mit Zustand (erledigt ✓ / offen ! / Hinweis i), kurzem Text und Link zur Seite:
   - Daten aktuell: kein eigenes Spiel zwischen HRF-Datum und jetzt (minus laufendes Spiel). → Hinweis „In HO herunterladen, dann Aktualisieren“, ohne Link
   - Gegnercheck: Gegnerdaten vorhanden → #gegner
   - Aufstellung für HO gespeichert: HO meldet „abgegeben“ ODER in TopHatt für diese Spiel-ID „Für HO speichern“ gedrückt → #aufstellung
   - Zweites Spiel (Pokal oder Freundschaftsspiel): in dieser Trainingswoche gespeichert → #training
   - Training: niemand unter „Nicht vergessen“ → #training
   - Kader: keine Lücke in der Kaderplanung, sonst nur Hinweis → #kaderplanung
3. Kacheln bleiben. Kein Selbst-Abhaken: alles kommt aus den Daten (eine Abhakliste veraltet bei jedem Download).

## Nicht-Ziele
Aufstellungsseite kürzen, Menü umbauen, neue Datenquellen.

## Ansätze
- **Gewählt:** Zustände aus vorhandenen Daten + einer kleinen Merkliste „für HO gespeichert“ (localStorage, je Spiel-ID mit Art und Zeit).
- Verworfen: reine Abhakliste zum Selbstklicken (veraltet, doppelte Pflege); Kacheln durch den Fahrplan ersetzen (Kacheln zeigen Zahlen, die der Fahrplan nicht zeigt).

## Entscheidungen des Bauenden
- Logik als reine Funktion `weekSteps(facts)` in `src/core/weekplan.ts` (testbar), Daten sammeln in `src/ui/main.ts`.
- Merkliste unter Schlüssel `tophatt.savedForHo`, Einträge älter als 30 Tage werden beim Schreiben verworfen.
- Texte deutsch im Code, Übersetzungen EN/ES/IT/PL in translations.json.
