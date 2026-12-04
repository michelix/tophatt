# Spielerkarte aus der Kaderplanung, Talente mit Training – Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Junge Spieler werden in der Kaderplanung mit vollem Training als Talent bewertet, und jeder Name dort öffnet die Spielerkarte mit einem Block „Kaderplanung“.

**Architecture:** Eine zweite Projektion (Trainingsanteil 1) für Spieler ≤ 21 geht als Option in `planWholeSquad`; `PlannedPlayer` trägt beide Werte. Die UI verlinkt Namen über das vorhandene globale `data-detail` und erweitert `renderPlayerCard`.

**Tech Stack:** TypeScript, Vitest, esbuild (build.mjs), Texte über `src/i18n/translations.json` (deutscher Text = Schlüssel).

**Spec:** `docs/superpowers/specs/2026-12-04-kaderplanung-spielerkarte-design.md`

## Global Constraints
- Grenzen bleiben: `TALENT_MAX_AGE = 21`, `TALENT_SHARE = 0.85`, `PLAN_WEEKS = 32`.
- Training = aktuelles Vereinstraining (`hrf.team.trainingType`), Anteil 1.
- Talente werden NICHT auf die Zahl der Trainingsplätze gekürzt.
- Jeder neue feste Text hat Einträge in translations.json (en, es, it, pl); `test/i18n-coverage.test.ts` bleibt grün.
- Ausgaben in HTML immer über `esc()`.

## Review Focus
- Ohne `trainedProjection` (alte Aufrufe, Tests) verhält sich `planWholeSquad` exakt wie bisher → Test in Task 1.
- Spieler > 21 bekommt nie `laterTrained` und wird nie wegen Training Talent → Test in Task 1.
- Junger Spieler, der schon im B-Kader mit Trainingsplatz ist, bleibt B-Kader (Rolle wechselt nicht zu Talent) → Test in Task 1.
- Karte für Spieler, der nicht in `state.squadPlan` ist (z. B. kein Plan berechnet): kein Block, kein Fehler → Task 3.
- Kartenänderung A/B/–/Stern/Trainer aktualisiert die offene Kaderplanung → Prüfung in Task 3.

---

### Task 1: Talent mit Trainings-Prognose (core)

**Files:**
- Modify: `src/core/squadplan.ts` (`SquadPlanOptions`, `PlannedPlayer`, `planWholeSquad`)
- Test: `test/squadplan.test.ts`

**Interfaces:**
- Produces: `SquadPlanOptions.trainedProjection?: (p: Player) => ProjectionPoint[]`; `PlannedPlayer.laterTrained?: number` (Wert in seinem Mannschaftsteil nach PLAN_WEEKS mit vollem Training, nur ≤ 21 und nur wenn Option gesetzt); `PlannedPlayer.trainingSlot: boolean` (im B-Kader mit Trainingsplatz oder Stammspieler auf voll trainierter Position — für den Plan genügt: `trainees.has(id)` oder Starter).

- [ ] **Step 1: Tests schreiben** in `describe("Talente mit Training")`:
  - `"ohne trainedProjection bleibt alles wie bisher"`: `planWholeSquad(..., flat(), {training:t})` und mit `trainedProjection: flat()` ergeben dieselben Rollen; ohne Option ist `laterTrained` überall `undefined`.
  - `"junger Überzähliger wird mit Training zum Talent"`: Spieler `y` = jüngster Nicht-Stammspieler ≤ 21 mit Rolle `surplus` in der Basis (ggf. per `exclude` aus dem B-Kader halten); `trainedProjection: flat({[y.id]: 4})` → Rolle `talent`, `laterTrained > later`, `trainingSlot === false`, `reason` enthält „ohne Trainingsplatz“.
  - `"über 21 zählt nur die normale Prognose"`: ältester Überzähliger > 21 mit `flat({[id]: 4})` als trainedProjection bleibt `surplus`, `laterTrained === undefined`.
  - `"B-Kader mit Trainingsplatz bleibt B-Kader"`: Spieler mit `role==="bsquad"` bleibt `bsquad` bei großem Training-Wachstum.
- [ ] **Step 2:** `npx vitest run test/squadplan.test.ts` → neue Tests FAIL.
- [ ] **Step 3: Implementieren.** Zweite Map `laterTrained` wie `later`, nur für `p.age <= TALENT_MAX_AGE` und gesetzte Option; `isTalent` nutzt `laterTrainedV ?? laterV`. Talent-Grund: mit Platz `"{age} Jahre, in zwei Saisons {pct} der Stammspieler."` (wie bisher), ohne Platz `"{age} Jahre, mit Training in zwei Saisons {pct} der Stammspieler (ohne {pct2}); bekommt noch keinen Trainingsplatz."`.
- [ ] **Step 4:** Tests PASS, `npm run typecheck` grün.
- [ ] **Step 5: Commit** „Kaderplanung: junge Spieler mit Training als Talent bewerten“.

### Task 2: Verdrahtung und Kaderplanung-Seite

**Files:**
- Modify: `src/ui/app-state.ts` (`projectionTrained` im State), `src/ui/main.ts` (`compute`), `src/ui/analysis-view.ts` (`refreshSquadPlan`), `src/ui/plan-view.ts`, `src/i18n/translations.json`

**Interfaces:**
- Consumes: Task 1.
- Produces: `state.projectionTrained: ((p: Player) => ProjectionPoint[]) | null`.

- [ ] **Step 1:** In `compute()` zweite Map `project(startSkills(p), p.age, p.ageDays, state.setup!, 1, 32)` für Spieler ≤ `TALENT_MAX_AGE`; `refreshSquadPlan` reicht sie als `trainedProjection` durch.
- [ ] **Step 2: plan-view.ts:** Namen in `groupCard`, Tabelle und unter Aufgaben (`a.players`, kleine Liste) als `<button type="button" class="linkbtn pname-link" data-detail="{id}">`. Tabelle „In 2 Saisons“: bei `laterTrained` zusätzlich `<span class="sub">mit Training {x}</span>`. Talent ohne Platz: Chip `sp-role talent` plus Hinweis „kein Trainingsplatz“. KPI-Kachel „Trainees“: Anzahl Sterne-Träger, Namen als Links.
- [ ] **Step 3:** Übersetzungen ergänzen; `npx vitest run` (ganze Suite, einmal) grün; `npm run typecheck`.
- [ ] **Step 4: Prüfen im Browser:** `npm run build`, Kaderplanung mit Testdaten rendern (Playwright), Klick auf Namen in Karte/Tabelle/Aufgabe öffnet `#playerCard`.
- [ ] **Step 5: Commit** „Kaderplanung: Namen öffnen die Spielerkarte, Talente mit Training sichtbar“.

### Task 3: Block „Kaderplanung“ auf der Spielerkarte

**Files:**
- Modify: `src/ui/main.ts` (`renderPlayerCard`, `initPlayerCard`, `starsChanged`-Pfad), `src/i18n/translations.json`

- [ ] **Step 1:** In `renderPlayerCard` nach den Kader/Trainee-Zeilen: wenn `state.squadPlan?.players.find(x => x.player.id === p.id)`: `<h3>Kaderplanung</h3>` mit Rollen-Chip, Mannschaftsteil, `reason`, „Stärke heute X · in 2 Saisons Y“ und bei `laterTrained` „mit Training Z“, „Trainee: ★★ / kein Trainee“. Sonst kein Block.
- [ ] **Step 2:** Bei A/B/–, Trainer-Häkchen und Sternen auf der Karte zusätzlich `refreshSquadPlan(); renderPlan(); renderPlayerCard();`.
- [ ] **Step 3:** Übersetzungen; `npx vitest run test/i18n-coverage.test.ts`; typecheck.
- [ ] **Step 4: Prüfen im Browser:** Karte aus der Kaderplanung öffnen, A→– klicken, Rolle/Tabelle aktualisiert sich; Screenshot für den PR.
- [ ] **Step 5: Commit** „Spielerkarte: Block Kaderplanung, Änderungen rechnen die Planung neu“.

### Abschluss
- Ganze Suite + typecheck + build einmal; PR gegen main (keine „Generated with Claude Code“-Zeile im Body, keine „Claude-Session:“-Zeile in Commits).
