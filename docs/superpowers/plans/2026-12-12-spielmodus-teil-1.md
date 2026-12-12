# Spielmodus Teil 1 Implementation Plan

**Goal:** Umschaltbarer Spielmodus mit Vereinsgelände und Wochenzielen, ohne Änderung der nüchternen Version.

**Architecture:** `core/clubgrounds.ts` (rein, getestet) liefert Gebäude, Räume, Stadionstufe und Ziele. `ui/game-view.ts` sammelt Fakten aus `state` und zeichnet mit `ui/game-art.ts`. `ui/game.css` wird von `build.mjs` nach den bisherigen Styles eingesetzt.

**Spec:** docs/superpowers/specs/2026-12-12-spielmodus-design.md. **Ausführung:** direkt in der Sitzung, Review am Ende.

## Global Constraints
- Jede Regel in `game.css` beginnt mit `:root[data-skin="game"]`.
- Keine neuen Abhängigkeiten, keine externen Dateien. Texte deutsch im Code, EN/ES/IT/PL in `translations.json`.

## Review Focus
- Nur HRF, keine HO-Daten (kein Spielplan, kein Stadion, keine Jugend): Gelände erscheint trotzdem, Schilder ohne Zahl statt „NaN“.
- Noch keine Daten geladen: Umschalten zeigt den normalen Willkommensbildschirm im neuen Look.
- Gesperrter Browser-Speicher: Umschalten wirkt bis zum Schließen.
- Eine Seite, die es später neu gibt: Test schlägt an, wenn sie keinem Gebäude zugeordnet ist.
- Konfetti nicht bei jedem Neuladen, sondern einmal je Trainingswoche.

## Aufgaben
- [ ] **1. `src/core/clubgrounds.ts`** mit `test/clubgrounds.test.ts`:
  `stadiumTier(seats: number | null): 1|2|3|4` (bis 15.000 / 30.000 / 50.000 / mehr; null = 1),
  `weekGoals(steps: WeekStep[]): { done: number; total: number; complete: boolean }` (info zählt nicht, leer ist nicht fertig),
  `ROOMS: Room[]` und `roomOf(view: string): Room | null`,
  `clubBuildings(f: GroundsFacts): Building[]` mit `{ key, title, href, status, alert }`.
- [ ] **2. Umschalter**: `src/ui/skin.ts` (`isGame`, `initSkin(onChange)`, `motionOff`), Knopf `#skinBtn`, Early-Script, `game.css` über `build.mjs`; `test/game-css.test.ts` prüft den Geltungsbereich.
- [ ] **3. Gelände**: `game-art.ts`, `game-view.ts` (`renderGrounds`, `renderRoomBar`, `initGame`), Anschluss in `main.ts`.
- [ ] **4. Texte**: `translations.json`, README DE/EN.
- [ ] **5. Prüfen**: `npm test`, `npm run typecheck`, Build; Browser hell/dunkel, 1440/390/320 px, EN, nur HRF, nüchterne Version gegen `main` verglichen.
