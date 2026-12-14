# „Noch nicht gespielt“ gegen den Gegner (Entwurf)

Stand 2026-12-14. Anfrage: Im Pokal gegen einen bekannten Gegner gewinnen und dabei möglichst viel trainieren.

## Warum
- „Noch nicht gespielt“ stellt nur Spieler ohne Einsatz auf und beachtet den Gegner nicht. Mit den Daten vom 14.12. hat diese Elf rund 15 % Siegchance, die beste Elf gegen denselben Gegner rund 71 %.
- Ein Trainee mit Kurzeinsatz auf anderer Position (22 Minuten IV) gilt als „gespielt“ und fällt heraus, obwohl ihm das ganze Training fehlt.
- Die Warnung „Trainees ohne Training“ auf der Aufstellungsseite rechnet im Pokal mit der Variante der Seite Trainingswoche statt mit der Elf im Editor.

## Regel (mit Gegnercheck)
1. Maßstab ist die beste Elf gegen den Gegner ohne Rücksicht auf Training.
2. Volle Trainingsplätze nur für Spieler unter 95 % Wochentraining, ohne „Nicht trainieren“; Trainees mit Sternen zuerst.
3. Alle anderen Plätze frei nach erwarteten Punkten.
4. Das Training darf höchstens 8 Punkte Siegchance kosten (wie „Sieg + Training“ im Pokalplan).
5. Bank: wer noch nicht gespielt hat. Wechselziel „Sieg“, Trainees auf Trainingsplätzen werden nicht ausgewechselt.

## Ansätze
- **Gewählt:** Platzvorgaben im Optimierer (`placement`), darauf `fitTrainees` mit mehreren Elfen und Auswahl nach Sternen, neu Trainierten, Punkten.
- Verworfen: nur ungespielte Spieler gegen den Gegner optimieren (bleibt bei rund 15 bis 23 % Siegchance). Bleibt als Schalter „Nur wer noch nicht gespielt hat“ erhalten.
- Verworfen: Pokalvariante „Sieg + Training“ übernehmen (tauscht nur einzelne Plätze, ohne Verhalten und Taktik; findet nur einen der beiden Trainees).
