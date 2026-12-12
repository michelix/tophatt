# Spielmodus, neues Aussehen: Stadionblick und Vereinsgelände

Ersetzt das Aussehen aus `2026-12-12-spielmodus-design.md`. Inhalte und Regeln von dort gelten weiter, soweit hier nichts anderes steht.

## Warum
Der erste Spielmodus war dem Nutzer „noch etwas zu kindlich“. Er soll sich weiter wie ein Spiel anfühlen, aber professionell aussehen. Gewählt: Entwurf D als Startseite, Entwurf A als weitere Ansicht.

![D dunkel](2026-12-12-entwurf-D-Stadionblick-nacht.png)
![D hell](2026-12-12-entwurf-D-Stadionblick-tag.png)
![A](2026-12-12-entwurf-A-Flutlicht.png)

## Ansätze
- **D mit A als Ansicht (gewählt):** Mannschaft, Gegner und Aufgaben sofort im Blick, das Gelände bleibt. Zwei Zeichnungen, mehr Arbeit.
- Nur D: schneller, aber das Gelände entfällt.
- Nur A: Aufbauspiel, die Mannschaft kommt auf der Startseite nicht vor.
- C (Stadionheft) und B als eigene Richtung: verworfen. Die hellen Farben von B dienen A im hellen Modus.

## Ziele
1. **Startseite „Stadionblick“**, von oben nach unten:
   - Anzeigetafel: Verein und Spieltag, nächstes Spiel, Knopf „Zum Spieltag“.
   - Stadion in Perspektive. Die eingestellte Elf steht auf ihren Positionen, Trikot mit Nummer und Name; ein Klick öffnet die Spielerkarte. Ohne Elf steht dort ein Link zur Aufstellung.
   - Sieben Werbebanden als Menü mit denselben Texten und Zielen wie bisher die Gebäude. Rot = diese Woche noch etwas zu tun.
   - Wochenziele und Duelle nebeneinander, darunter Trophäenvitrine und das bisherige Feld „Nächstes Spiel“.
2. **Ränge** füllen sich nach der Auslastung des letzten Heimspiels. Ohne diese Daten bleiben sie leer. Zahl der Ränge und Dach folgen den vorhandenen vier Ausbaustufen. Das Wetter bleibt die Prognose.
3. **Ansicht „Vereinsgelände“** (Entwurf A): räumliches Gelände mit denselben sieben Zielen. Erreichbar über die Bande „Stadion“ als eigener Reiter neben Stadion und Spielplan. Nur im Spielmodus; in der klassischen Ansicht führt die Adresse zur Startseite.
4. **Ein Stil auf allen Seiten im Spielmodus:** flache Flächen, feine Linien, kleine Rundungen, Schrift Bahnschrift (sonst Segoe UI). Hell = Tag, dunkel = Flutlicht. Lila für den Verein, Gold als Akzent, Rot nur für Offenes.
5. **Sammelkarten** mit Metallrand statt Strahlen; Umdrehen bleibt. **Spieltag** als TV-Einblendung ohne gezackten Stern; die Elf läuft weiter ein. **Trophäen** als schlichte Metallobjekte in einer Vitrine.
6. **Bewegung:** Beim ersten Öffnen geht das Licht an und die Elf läuft ein, danach steht das Bild. Ist die Woche fertig, leuchtet das Flutlicht einmal auf; kein Konfetti. „Animationen aus“ und die Systemeinstellung gelten für alles.

## Nicht-Ziele
Keine neuen Daten, Berechnungen, Bibliotheken oder Töne. Keine erfundenen Werte.

## Darf nicht passieren
- Klassische Ansicht verändert sich.
- Tabellen und Formulare werden schlechter lesbar.
- Es wirkt wieder verspielt: dicke Konturen, Bonbonfarben, klobige Knöpfe.

## Rahmen
Eine HTML-Datei, offline, fünf Sprachen, ab 320 px Breite. Auf dem Handy steht das Spielfeld hochkant (Torwart oben wie in HO), und die Banden werden zu einer zweispaltigen Liste darunter; kein Text unter 12 px. Alles per Tastatur bedienbar, Text mit Kontrast von mindestens 4,5:1.

## Technik
- Perspektive, Positionen und Füllung der Ränge als reine, getestete Funktionen in `src/core`; Zeichnungen in `src/ui`. Die bisherigen Cartoon-Zeichnungen entfallen.
- Die Publikumspunkte sind fest verteilt, damit das Bild beim Neuberechnen nicht flackert, und werden als wenige Pfade gezeichnet, nicht als tausende Elemente.
- Gebäude, Ziele und Schildtexte kommen weiter aus `clubgrounds.ts`.

## Schritte
1. Stadionblick, neuer Stil auf allen Seiten, Karten, Spieltag, Trophäen. Das alte Gelände entfällt schon hier.
2. Vereinsgelände als Ansicht.

Je ein Pull Request. Danach Version 1.3.0, wenn der Nutzer das Design abnimmt.

## Geprüft wird
Tests; klassische Ansicht vorher/nachher identisch; Spielmodus hell/dunkel, 320 bis 1440 px, alle Sprachen, ohne Daten, unvollständige Elf, Formationen mit drei bis fünf Spielern je Reihe, echte HO-Daten (nur lokal).

## Entscheidungen beim Aufschreiben (nicht vom Nutzer)
Trikots statt Gesichter auf dem Rasen, weil sie klein besser lesbar sind; HO-Bilder auf Karten und im Spieltag. Leere Ränge ohne Daten. „Nächstes Spiel“ bleibt, weil HatStats, Schwachstelle und Termine sonst fehlen. Handy-Feld hochkant.
