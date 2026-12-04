# Spielerkarte aus der Kaderplanung, Talente mit Training

Stand: 2026-12-04 · Größe: kleine Änderung (kurzes Design)

## Warum
Junge Spieler (z. B. ein 17-Jähriger) stehen in der Kaderplanung als „Überzählig“, ohne dass man sieht,
was aus ihnen mit Training würde. Grund: Die Prognose „in zwei Saisons“ rechnet nur mit dem Training, das
ein Spieler diese Woche bekommt. Ohne Trainingsplatz zählt nur das Älterwerden, also wird er nie „Talent“,
und als „Überzählig“ bekommt er keinen Trainingsplatz (Kreis). Außerdem sieht man die Trainees kaum.
Ziel: verkaufen oder behalten und trainieren fundiert entscheiden.

## Ziele
- Spieler bis 21 (TALENT_MAX_AGE) werden für „Talent“ mit vollem Training im aktuellen Vereinstraining bewertet.
- Talent ohne Trainingsplatz wird als solches markiert („Talent, bekommt noch kein Training“).
- Jeder Spielername in der Kaderplanung öffnet die vorhandene Spielerkarte.
- Die Karte zeigt einen Block „Kaderplanung“: Rolle, Warum, Stärke heute, in 2 Saisons mit und ohne Training, Trainee ja/nein (Sterne).
- Änderungen auf der Karte (A/B/–, Sterne, künftiger Trainer) berechnen die Kaderplanung sofort neu.

## Nicht-Ziele
- Keine neue Karte, kein neues Layout: die bestehende Seitenleiste (#playerCard) wird erweitert.
- Trainee-Sterne und B-Kader-Logik bleiben, wie sie sind.
- Spieler über 21 werden weiter nur mit dem Training dieser Woche gerechnet.

## Anti-Ziele
- Talente werden nicht stillschweigend auf die Zahl der Trainingsplätze gekürzt (würde den Kreis zurückbringen).

## Ansätze
1. **Zwei Prognosen für junge Spieler (gewählt).** Zusätzlich zur heutigen Prognose eine mit Trainingsanteil 1.
   Talent = mit Training in zwei Saisons ≥ 85 % der Stammspieler. Kann mehr Talente ergeben als Plätze; die Seite zeigt das offen.
2. Nur Spieler mit Trainee-Stern bekommen die Trainings-Prognose. Nie mehr Talente als Plätze, aber Spieler ohne Stern bleiben im Kreis. Verworfen.

## Umsetzung (Vorschlag für den Builder)
- `compute()` (main.ts): zweite Projektion `projectionTrained` für Spieler ≤ 21 mit `trainingShare = 1`; in `state` ablegen.
- `planWholeSquad` (core/squadplan.ts): neue Option `trainedProjection`; `PlannedPlayer` bekommt `laterTrained?` und `trained` (hat Trainingsplatz). `isTalent` nutzt `laterTrained`. Warum-Text nennt beides.
- plan-view.ts: Namen in Mannschaftsteil-Karten, Tabelle und bei „Was zu tun ist“ als `data-detail`-Links; Tabelle „In 2 Saisons“ zeigt bei Jungen zusätzlich „mit Training Y“.
- Spielerkarte (main.ts `renderPlayerCard`): Block „Kaderplanung“ aus `state.squadPlan`; Klicks auf A/B/–, Sterne, Trainer rufen `refreshSquadPlan()` und `renderPlan()`.
- Tests: squadplan-Test, dass ein junger Spieler ohne Trainingsplatz mit guter Trainings-Prognose „Talent“ wird; Übersetzungstest für neue Texte (alle 5 Sprachen).

## Meine Entscheidungen (bitte prüfen)
- Training = das aktuelle Vereinstraining (bei dir Spielaufbau), nicht das für den Spieler beste.
- Grenze 21 Jahre und 85 % bleiben wie bisher für „Talent“.
- Spieler-Links bei „Was zu tun ist“ als kleine Namensliste unter der jeweiligen Aufgabe.
