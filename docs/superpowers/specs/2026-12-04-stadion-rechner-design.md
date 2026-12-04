# Stadion-Rechner: Lohnt sich ein Ausbau? – Design

Stand: 04.12.2026

## Absicht

Der Nutzer war mit seinem Stadion (12.000 Plätze: 8.000 Steh, 3.000 Sitz, 1.000 überdacht, 0 VIP)
mindestens einmal ausverkauft und will wissen, **ob sich ein Ausbau jetzt lohnt** – und wenn ja, wie
viele Plätze in welcher Kategorie. Ein einzelnes ausverkauftes Spiel (Derby, Pokal) reicht dafür nicht;
die Antwort soll auf der **echten Auslastung** der eigenen Heimspiele beruhen und **erwartetes
Fanwachstum** einplanen.

TopHatt ist ein Begleiter für Hattrick. Ticketpreise, Baukosten und Unterhalt legt Hattrick fest; TopHatt
übernimmt sie (aus HO) und erfindet keine eigenen Regeln.

## Ziele

1. **Auslastung zeigen:** je Heimspiel und Kategorie, wie viel verkauft wurde und ob ausverkauft.
   Zusammenfassung „Stehplätze: 5 von 8 Spielen ausverkauft“.
2. **Nachfrage schätzen, mit Wachstum:** Zuschauer je Fanclub-Mitglied pro Kategorie aus den eigenen
   Spielen, angewendet auf den erwarteten Fanclub der nächsten 2 Saisons.
3. **Empfehlung:** den größten Ausbau, der sich in **höchstens 2 Saisons** amortisiert (einstellbar),
   aufgeteilt nach der echten Nachfrage je Kategorie.
4. **Eigener Bauplan:** Der Nutzer kann Plätze je Kategorie selbst eintragen (auch Rückbau) und sieht
   Baukosten, neue Max-Einnahmen pro Heimspiel, Unterhalt pro Woche, Mehrertrag und Amortisation.
5. **Leistbarkeit:** Baukosten fließen als einmalige Kosten, Mehrunterhalt und Mehreinnahmen als
   wöchentliche Änderung in die bestehende Kontostand-Prognose (`checkAffordability` in `core/finance.ts`).

## Nicht-Ziele

- Keine eigene Zuschauerformel „wie Hattrick sie intern rechnet“ – die ist nicht öffentlich.
- Kein Ticketpreis-Optimierer (Preise sind in Hattrick fest).
- Keine Prognose von Aufstieg/Abstieg aus Tabellenständen; Wachstum kommt aus Trend oder Nutzereingabe.

## Anti-Ziele (wäre ein Fehlschlag, auch wenn es technisch läuft)

- Eine Empfehlung, die auf einem einzelnen Ausreißer-Spiel beruht und den Nutzer in einen teuren
  Ausbau mit hohen Unterhaltskosten schickt.
- Eine Empfehlung, die den Kontostand unter den Puffer der Finanzen-Seite treibt, ohne das deutlich zu sagen.
- Zahlen, die nicht zu HO/Hattrick passen (z. B. Unterhalt weicht von `CostsArena` der HRF ab).

## Hattrick-Werte (aus HO `tool/arenasizer`, in Euro = HO-Wert / 10)

| je Platz | Steh | Sitz | Überdacht | VIP |
|---|---|---|---|---|
| Ticket pro Heimspiel | 7 € | 10 € | 19 € | 35 € |
| Unterhalt pro Woche | 0,50 € | 0,70 € | 1,00 € | 2,50 € |
| Bau | 45 € | 75 € | 90 € | 300 € |

- Pro Bauauftrag 10.000 € Grundkosten (nur wenn sich überhaupt etwas ändert), Rückbau 6 € je Platz.
- Geprüft: 8.000×0,50 + 3.000×0,70 + 1.000×1,00 = 7.100 € = `CostsArena` der echten HRF.
- Werte in TopHatt in der Basiseinheit (wie HO, SEK) hinterlegen und mit `CurrencyRate` umrechnen,
  wie `finance.ts` es bei Geld schon tut.
- HOs Rückfall-Schlüssel: 60 % Steh, 23,5 % Sitz, 14 % überdacht, 2,5 % VIP; Größe = Fanclub × 20
  (vorsichtig × 15, optimistisch × 25).

## Vorgehen (Approaches)

1. **Eigene Seite „Stadion“ + Exporter liefert echte Auslastung – gewählt.** Steht für sich, testbar,
   bestehende Seiten bleiben unberührt; nutzt die Finanzprognose mit.
2. Abschnitt in „Finanzen“ – verworfen: Seite ist schon voll, Auslastungstabelle + Bauplan überladen sie.
3. Nur HOs Logik (Fans × 20, fester Schlüssel) ohne Exporter-Änderung – verworfen: ignoriert die echte
   Auslastung, die der Nutzer ausdrücklich will.

Vom Nutzer entschieden: echte Auslastung (statt Schätzung), Wachstum einplanen, Kriterium
Amortisation mit Standard 2 Saisons, eigene Seite.

## Daten

### Aus der HRF (`[arena]`, schon vorhanden, bisher nicht gelesen)

`antalStaplats`, `antalSitt`, `antalTak`, `antalVIP`, `seatTotal`, `expanding*`, `isExpanding`,
`ExpansionDate`. Aus `[club]` `fanclub`, aus `[economy]` `SupportersPopularity`, `CostsArena`.
Neuer Parser `parseArena(text)` in einem neuen Modul `src/core/arena.ts`.

### Aus HO über `TopHattSync` (neue Abschnitte in `tophatt-data.json`)

- `arenaMatches`: aus `MATCHDETAILS` alle Spiele mit `HEIMID` = eigene Team-ID:
  `MATCHID, MATCHTYP, SPIELDATUM, ZUSCHAUER, SOLDTERRACES, SOLDBASIC, SOLDROOF, SOLDVIP`.
  Neutrale Spiele (`MATCHESKURZINFO.ISNEUTRAL`) ausschließen bzw. markieren – sie finden nicht im
  eigenen Stadion statt.
- `arenaHistory`: aus `STADION` je `HRF_ID` die Kapazität (`AnzSteh, AnzSitz, AnzDach, AnzLogen`),
  mit Datum aus `HRF.DATUM`. Nötig, um zu wissen, ob ein Spiel zur damaligen Kapazität ausverkauft war.
- `fanHistory`: Fanclubgröße über die Zeit – aus `VEREIN.Fans` je `HRF_ID` (mit `HRF.DATUM`) und
  `MATCHTEAMRATING.FanclubSize` je eigenem Spiel. Fanstimmung (`SupportersPopularity`) je HRF aus der
  Finanztabelle, falls vorhanden.
- `format` der JSON-Datei bleibt abwärtskompatibel: fehlende Abschnitte = Seite zeigt nur HRF-Teil.

### Exporter bauen

Auf dem Rechner des Nutzers gibt es kein JDK. Die jar wird in GitHub Actions gebaut:
neuer Workflow (oder Job), der bei Änderungen an `sync/src/**` `hsqldb-2.7.4.jar` von Maven Central lädt,
`javac --release 17` + `jar` ausführt und die neue `sync/TopHattSync.jar` in den Branch committet.
Der lokale `TopHatt.bat`/`server.mjs` nutzt danach automatisch die neue jar aus dem Checkout.

## Berechnung (`src/core/arena.ts`, reine Funktionen, getestet)

Kategorien k ∈ {Steh, Sitz, Dach, VIP}.

1. **Spiele filtern:** nur Heimspiele im eigenen Stadion mit bekannter Kapazität; Freundschaftsspiele
   gesondert zählen (eigene Zeile in der Tabelle, standardmäßig nicht in der Nachfrageschätzung –
   Builder-Entscheidung nach Datenlage).
2. **Ausverkauft:** verkauft_k ≥ Kapazität_k (zum Spielzeitpunkt). Für ausverkaufte Kategorien ist der
   Verkauf nur eine Untergrenze der Nachfrage.
3. **Quote je Kategorie:** q_k = verkauft_k / Fanclub_zum_Spiel, Median über die Liga-Heimspiele
   der letzten Saison(en).
   **Ausverkaufte Kategorien (vom Nutzer entschieden: mit Schätzung über die Grenze):** War eine
   Kategorie in mindestens der Hälfte dieser Spiele ausverkauft, gilt als Nachfrage
   max(beobachtete Quote, HOs Schätzung). HOs Schätzung ist Fanclub × 20 × Schlüssel_k (60 / 23,5 / 14 %).
   Die Seite kennzeichnet diese Kategorie als „geschätzt, Nachfrage über Kapazität“. Bei weniger als der
   Hälfte ausverkaufter Spiele gilt nur die beobachtete Quote. So treibt ein einzelnes Derby keine
   Empfehlung.
4. **Fan-Wachstum:** Standard = linearer Trend der Fanclubgröße der letzten ~16 Wochen, auf eine Saison
   hochgerechnet; Nutzer kann ihn mit „+x % pro Saison“ überschreiben. Ohne genug Historie: 0 %.
5. **Erwartete Nachfrage pro Heimspiel** in Saison s (1, 2): D_k(s) = q_k × Fanclub(s).
6. **Erwartete Einnahmen** je Heimspiel bei Kapazität C_k: Σ min(D_k, C_k) × Ticket_k.
7. **Heimspiele pro Saison:** 7 Liga-Heimspiele (Hattrick: 8 Teams, 14 Spieltage; Relegation
   ggf. zusätzlich, Builder prüft gegen den Spielplan) plus Durchschnitt der
   Pokal-Heimspiele aus der Historie.
8. **Mehrertrag über 2 Saisons** = Σ_s Heimspiele × (Einnahmen neu − Einnahmen alt)
   − 32 Wochen × (Unterhalt neu − Unterhalt alt). **Lohnt sich**, wenn Mehrertrag ≥ Baukosten
   (Amortisationszeitraum einstellbar, Standard 2 Saisons = 32 Wochen).
9. **Empfehlung:** je Kategorie zusätzliche Plätze in Schritten (z. B. 100er) erhöhen, solange der
   Grenzertrag des Schritts über den Zeitraum seine Bau- und Unterhaltskosten deckt; die 10.000 €
   Grundkosten einmal für das Gesamtpaket prüfen. Ergebnis: ein Bauplan je Kategorie oder „lohnt sich
   nicht“. VIP: ohne Verkaufsdaten auf HOs Schlüssel (2,5 % der Zielgröße) zurückfallen und das so
   kennzeichnen.
10. **Rückfall ohne HO-Daten:** nur HRF vorhanden → HOs Logik (Fanclub × 15/20/25, fester Schlüssel),
    deutlich als Schätzung gekennzeichnet.

## Seite „Stadion“ (`src/ui/arena-view.ts`, neuer Menüpunkt nach „Finanzen“)

```
Stadion – Lohnt sich ein Ausbau?
[Urteil] Ausbau um +2.400 Steh, +600 Sitz lohnt sich: amortisiert in ~1,4 Saisons. Kosten 163.000 €.

Heute       Steh 8.000 | Sitz 3.000 | Dach 1.000 | VIP 0 | Σ 12.000   Fanclub 662 (+4 %/Saison)
Auslastung  Steh  5/8 ausverkauft   Sitz 1/8   Dach 3/8   VIP –
  Tabelle je Heimspiel: Datum, Gegner, Typ, verkauft/Kapazität je Kategorie (voll markiert)

Bauplan     Steh [+2400]  Sitz [+600]  Dach [0]  VIP [0]   [Empfehlung übernehmen]
            Wachstum [Trend ▾ | +__ %]   Zeitraum [2] Saisons
Ergebnis    Baukosten · Max-Einnahmen/Heimspiel alt→neu · Unterhalt/Woche alt→neu
            erwarteter Mehrertrag je Saison · Amortisation
Kontostand  Prognose mit Bau (Wiederverwendung finance.ts), Urteil ok/knapp/gefahr
```

Läuft gerade ein Ausbau (`isExpanding`), steht das oben, und der Bauplan geht vom Stand nach dem
Ausbau aus.

## Rahmenbedingungen

- Alle UI-Texte deutsch als Schlüssel in `src/i18n/translations.json` mit en/es/it/pl (der i18n-Test
  verlangt Vollständigkeit).
- Neue Tests in `test/arena.test.ts` (Parser, Auslastung, Quote, Empfehlung, Amortisation, Unterhalt =
  `CostsArena` der Fixture). Fixture `test/fixtures/team.hrf` ggf. um `[arena]` ergänzen und eine
  kleine `tophatt-data.json`-Fixture mit `arenaMatches` anlegen.
- `npm test` und `npm run build` müssen grün bleiben; die Exporter-Änderung bleibt rein lesend.

## Entscheidungen nach dem Builder-Check (Claudes Entscheidungen, vom Nutzer zu prüfen)

- **Pokal- und Freundschaftsspiele:** Wie Hattrick dort die Zuschauereinnahmen aufteilt, deckt HO nicht ab.
  Deshalb fließen in die Amortisation nur Liga-Heimspiele (und Relegation) ein. Pokal und Freundschaftsspiele
  stehen in der Auslastungstabelle, zählen aber nicht zum Ertrag. Diese Rechnung ist vorsichtig.
- **VIP:** Ohne Verkaufsdaten erscheint VIP nur als Hinweis („HOs Schlüssel würde x VIP-Plätze vorsehen“). Die
  Empfehlung und das Urteil „lohnt sich“ berücksichtigen VIP nicht, solange keine VIP-Verkäufe vorliegen.
- **Bauzeit:** Der Amortisationszeitraum beginnt mit der Fertigstellung. Bis dahin gilt die alte Kapazität.
  Die Bauzeit nach Hattrick-Regeln prüft der Builder (Regelseite bzw. `ExpansionDate` echter Ausbauten).
  Bis das geklärt ist, ist sie ein einstellbarer Wert mit gekennzeichnetem Standard.
- **Prognose:** Die Seite rechnet die Kontostand-Prognose über den ganzen Amortisationszeitraum (Standard 32
  Wochen) und nutzt dafür den vorhandenen `weeks`-Parameter von `forecast`/`checkAffordability`. Der
  Mehrertrag wird pro Woche gemittelt (Liga-Heimspiele ÷ 16 × Mehreinnahme je Spiel − Mehrunterhalt).
  `finance.ts` bleibt unverändert.
- **Jar-Workflow:** Er läuft bei Pull Requests, die `sync/src/**` ändern, und per `workflow_dispatch`. Er baut
  die jar und committet sie in den PR-Branch, nie direkt auf `main`. Dass dieser Commit keine weitere CI
  auslöst, ist in Ordnung: Die TS-Tests hängen nicht von der jar ab. Geprüft wird der Exporter durch einen
  lokalen Lauf mit `TopHatt.bat` gegen die echte HO-Datenbank.

## Dem Builder überlassen

- Genaue Schrittweite und Abbruchkriterium der Empfehlungssuche.
- Ob Freundschaftsspiele in die Quote eingehen (Datenlage prüfen).
- Darstellung (Tabelle/Balken) im bestehenden Stil der Finanzen-Seite.
- Genaue Zahl der Liga-Heimspiele pro Saison und Umgang mit Relegation.
