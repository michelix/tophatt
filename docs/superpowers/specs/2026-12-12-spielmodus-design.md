# Spielmodus: TopHatt als Spiel (Entwurf)

Stand 2026-12-12, vom Nutzer freigegeben („Ja, so bauen“).

## Warum
TopHatt soll mehr Bewegung bekommen und sich wie ein Spiel anfühlen können. Die nüchterne Version und die Rechenlogik bleiben, wie sie sind; umgeschaltet wird jederzeit.

## Ziele
1. **Umschalter** in der Kopfzeile, Wahl wird gemerkt. Hell/Dunkel bleibt davon unabhängig: hell = Tag, dunkel = Abend mit Flutlicht.
2. **Vereinsgelände** als Startseite statt Kacheln: Stadion, Kabine, Trainingsplatz, Jugendakademie, Transfermarkt, Büro, Späherturm. Jedes Gebäude führt zu seinen Seiten und zeigt, was dort los ist. Das Stadion wächst mit der echten Platzzahl, das Wetter ist die Prognose fürs nächste Spiel.
3. **Wochenziele** aus „Diese Woche“. Ist nichts mehr offen, gibt es einen Stempel und einmal je Woche Konfetti.
4. **Spieler als Sammelkarten**: Bild, Stärke, Spezialität, Rahmen Bronze/Silber/Gold im Vergleich zum Kader; bei Verbesserung dreht sich die Karte.
5. **Spieltag**: VS-Bildschirm mit Duellbalken, die Elf läuft ein.
6. **Trophäenschrank**: Erfolge nur aus echten Daten.

PR 1 = 1 bis 3, PR 2 = 4 bis 6.

## Nicht-Ziele und Grenzen
- Keine Änderung an Berechnungen, keine erfundenen Punkte oder Werte, kein Ton.
- Die nüchterne Version sieht danach genauso aus wie vorher (bis auf den Umschalter).
- Offline in einer Datei, ohne neue Abhängigkeiten; Handy ab 320 px ohne seitliches Scrollen; alle fünf Sprachen.
- Animationen respektieren die Systemeinstellung und lassen sich zusätzlich abschalten. Tabellen bleiben lesbar.

## Ansätze
- **Gewählt: Spielschicht über der bestehenden App.** Eigene Startseite, Karten und Animationen; alle anderen Seiten werden weiterverwendet. Neue Funktionen sind automatisch in beiden Versionen da.
- Verworfen: nur neue Farben (fühlt sich nicht wie ein Spiel an); eigene Spieloberfläche (zwei Oberflächen dauerhaft pflegen).

## Entscheidungen des Bauenden
- `data-skin="game"` am `<html>`, gespeichert unter `tophatt.skin`; alle Regeln in `src/ui/game.css` beginnen mit `:root[data-skin="game"]`, ein Test wacht darüber.
- Logik als reine Funktionen in `src/core/clubgrounds.ts`, Darstellung in `src/ui/game-view.ts`, Zeichnungen (SVG) in `src/ui/game-art.ts`.
- Im Spielmodus klappt das Menü immer aus; auf jeder Seite steht eine Leiste „Vereinsgelände“ plus die Seiten desselben Gebäudes, damit alle 16 Seiten erreichbar bleiben.
- „Kader: Lücke“ ist ein Hinweis, kein Ziel: Er zählt nicht mit und verhindert den Stempel nicht.
