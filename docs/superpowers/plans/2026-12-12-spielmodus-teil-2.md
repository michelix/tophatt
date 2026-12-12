# Spielmodus Teil 2 Implementation Plan

**Goal:** Sammelkarten im Kader, Spieltag-Bildschirm und Trophäenschrank im Spielmodus.

**Architecture:** Reine Logik in `core/cards.ts` und `core/trophies.ts` (getestet), Darstellung in `ui/game-cards.ts`, `ui/game-matchday.ts`, `ui/game-trophies.ts`, Styles in `ui/game.css`. Klassische Ansicht und Berechnungen bleiben unberührt.

**Spec:** docs/superpowers/specs/2026-12-12-spielmodus-design.md (Ziele 4 bis 6). **Ausführung:** direkt in der Sitzung.

## Entscheidungen
- Karten stehen auf der Kader-Seite über den bisherigen Listen. Rahmen: Gold ab 95 %, Silber ab 70 % des Besten in seinem besten Mannschaftsteil, sonst Bronze. Zahl = Positionsstärke wie auf dem Spielfeld.
- Umdrehen: Zuletzt gesehene ganze Stufen liegen unter `tophatt.gameCards` (je Verein). Verbesserte und neue Spieler liegen verdeckt und drehen sich auf der Kader-Seite der Reihe nach um. Beim ersten Mal dreht sich nichts. Die Kabine zeigt die Zahl der verdeckten Karten.
- Spieltag: Dialog, geöffnet über „Zum Spieltag“ auf dem Gelände. Ablauf: Vereine, Einlauf der eingestellten Elf, Duellbalken aus dem Gegner-Check.
- Trophäen stehen auf der Startseite unter den Wochenzielen. Quelle: HO-Spiele, Spielereignisse, Stadion, Verlauf, Kader. Fehlen Daten, steht das dort, statt 0 zu behaupten. Freundschaftsspiele zählen nicht.

## Review Focus
- Gespeicherte Karten kaputt oder von einem anderen Verein: kein Fehler, nichts dreht sich.
- Rückschritt einer Fähigkeit: keine Feier, neuer Stand wird gemerkt.
- Spiel ohne Ergebnis (-1) oder Gegner-Tore im Hattrick: zählt nicht.
- Unvollständige Elf, kein Gegner bekannt, kein nächstes Spiel: Spieltag zeigt einen Hinweis oder der Knopf fehlt.
- Ohne HO-Daten: Karten gehen, Trophäen sagen, was fehlt.
