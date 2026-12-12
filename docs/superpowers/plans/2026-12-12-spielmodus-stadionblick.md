# Stadionblick (Schritt 1) Implementation Plan

**Goal:** Stadionblick als Startseite und ein erwachsener Stil im ganzen Spielmodus.

**Architecture:** `core/stadium.ts` rechnet Perspektive, Plätze der Elf und Publikum (rein, getestet). `ui/stadium-art.ts` zeichnet daraus das SVG, `ui/game-view.ts` setzt Anzeigetafel, Trikots, Banden, Wochenziele und Duelle. `ui/game.css` wird neu geschrieben.

**Spec:** docs/superpowers/specs/2026-12-12-spielmodus-stadionblick-design.md. **Ausführung:** direkt in der Sitzung, ein Pull Request.

## Aufgaben
1. `core/stadium.ts` mit `STAGE` (quer, hoch), `pitchSpot(role)`, `lastCrowd(arena, seats)`, `occupied(seed, share)`; Tests.
2. Startseite `#stage` statt `#grounds`; alte Zeichnungen und Konfetti entfernen.
3. `game.css` neu; Karten, Spieltag, Trophäen.
4. Übersetzungen, README, Browserprüfung, Vergleich mit der klassischen Ansicht.

## Review Focus
- Keine Elf, weniger als elf Spieler, fünf Verteidiger oder Mittelfeldspieler: nichts überlappt, sonst Link zur Aufstellung.
- Kein Heimspiel oder Stadion unbekannt: leere Ränge, kein Fehler.
- Neuberechnung während des Einlaufs: kein Neustart, kein Flackern.
- Fensterbreite wechselt zwischen quer und hoch: Bild wechselt mit.
- Lange Namen und Schilder in allen Sprachen.
