# Wochenfahrplan + Handy-Kopfzeile Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Handy-Kopfzeile ohne Überbreite; Karte „Diese Woche“ mit sechs datengetriebenen Schritten auf der Übersicht.
**Architecture:** Reine Funktion `weekSteps` in core, UI sammelt Fakten und rendert in `#weekPlan`; Merkliste „für HO gespeichert“ in localStorage über storage.ts.
**Tech Stack:** TypeScript, esbuild, vitest, Playwright (Sichtprüfung).
**Spec:** docs/superpowers/specs/2026-12-08-wochenfahrplan-handykopf-design.md

## Global Constraints
- Desktop-Kopfzeile unverändert; Umschaltpunkt 600 px wie bestehende Handy-Regeln.
- Jeder neue deutsche UI-Text hat EN/ES/IT/PL in translations.json (test/i18n-coverage.test.ts).
- Keine neuen Abhängigkeiten.

## Review Focus
- Kein nächstes Spiel im Spielplan (keine HO-Daten): Karte zeigt nur Schritte, die ohne Spiel Sinn ergeben, kein Absturz.
- Kein Training eingestellt / keine Trainingswoche: Trainings- und Zweitspiel-Schritt fehlen.
- Pokalwoche: Zweitspiel-Schritt heißt Pokal, Freundschaftsspiel entfällt.
- localStorage gesperrt: Speichern funktioniert, Schritt bleibt offen.
- Sprachwechsel auf dem Handy: Kürzel bleiben Kürzel, Desktop zeigt Namen.

---

### Task 1: Handy-Kopfzeile
**Files:** Modify `src/ui/index.html` (Kopf, Seitenmenü, CSS ≤600 px), `src/ui/main.ts` (renderBuildTag füllt auch `#navBuildTag`; initLang beschriftet Optionen per `matchMedia("(max-width:600px)")` mit Kürzel).
- [ ] Playwright bei 390 px: `scrollWidth === innerWidth` (vorher 736).
- [ ] Desktop 1400 px: Stempel und „English“ sichtbar wie bisher.
- [ ] Commit.

### Task 2: weekSteps (core)
**Files:** Create `src/core/weekplan.ts`, `test/weekplan.test.ts`.
**Interfaces (Produces):**
`type StepState = "done" | "open" | "info"`;
`interface WeekStep { key: "daten"|"gegner"|"aufstellung"|"zweites"|"training"|"kader"; state: StepState; title: string; detail: string; href: string | null }`;
`interface WeekFacts { staleSince: Date | null; match: { date: Date; lineupSent: boolean; saved: boolean } | null; opponentKnown: boolean; second: { kind: "pokal" | "freundschaft"; saved: boolean } | null; forgotten: string[] | null; gaps: string[] | null }`;
`weekSteps(f: WeekFacts): WeekStep[]`.
- [ ] Tests: staleSince gesetzt → daten open; match null → keine Schritte gegner/aufstellung; lineupSent oder saved → aufstellung done; second null → kein zweites; forgotten null → kein training, [] → done, ["A"] → open mit Name; gaps [] → done, ["Flügel"] → info.
- [ ] Implementieren, Tests grün, Commit.

### Task 3: Karte und Merkliste
**Files:** Modify `src/ui/main.ts` (renderWeekPlan in renderTiles; download() merkt `{id: {kind, at}}`), `src/ui/trainingweek-view.ts` (Export `forgottenThisWeek(): Player[] | null`; am Ende von renderTrainingWeek `app.renderTiles()`), `src/ui/index.html` (Section `#weekPlan`, CSS), `src/i18n/translations.json`.
- [ ] `npm test`, `npm run typecheck` grün.
- [ ] Playwright Desktop+Handy: Karte sichtbar, 6 bzw. passende Schritte, Links funktionieren; nach „Für HO speichern“ Schritt Aufstellung ✓.
- [ ] Commit, PR.
