// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright © 2026 michelix
// Wochenfahrplan für die Übersicht: die festen Schritte einer Hattrick-Woche mit TopHatt,
// jeder mit Zustand aus den Daten (nichts wird von Hand abgehakt).

export type StepState = "done" | "open" | "info";
export type StepKey = "daten" | "gegner" | "aufstellung" | "zweites" | "training" | "kader";

export interface WeekStep {
  key: StepKey;
  state: StepState;
  title: string;
  detail: string;
  /** Seite, die den Schritt erledigt; null, wenn er außerhalb von TopHatt passiert */
  href: string | null;
}

export interface WeekFacts {
  /** Anstoß des letzten eigenen Spiels nach dem HO-Download, sonst null */
  staleSince: Date | null;
  /** nächstes Spiel; null ohne Spielplan */
  match: { date: Date; lineupSent: boolean; saved: boolean } | null;
  opponentKnown: boolean;
  /** zweites Spiel der Trainingswoche; null ohne Trainingswoche */
  second: { kind: "pokal" | "freundschaft"; saved: boolean; /** Freundschaftsspiel steht schon im Spielplan */ arranged?: boolean } | null;
  /** Spieler mit spürbarem Trainingsnutzen ohne Trainingsplatz; null ohne Training */
  forgotten: string[] | null;
  /** Mannschaftsteile mit Lücke laut Kaderplanung; null ohne Kaderplanung */
  gaps: string[] | null;
}

export function weekSteps(f: WeekFacts): WeekStep[] {
  const out: WeekStep[] = [];
  out.push(
    f.staleSince
      ? { key: "daten", state: "open", title: "Daten holen", detail: "Seit dem letzten HO-Download wurde gespielt. In HO herunterladen, dann TopHatt aktualisieren.", href: null }
      : { key: "daten", state: "done", title: "Daten aktuell", detail: "Kein Spiel seit dem letzten HO-Download.", href: null },
  );
  if (f.match) {
    out.push(
      f.opponentKnown
        ? { key: "gegner", state: "done", title: "Gegner-Check", detail: "Die Stärke des Gegners ist bekannt.", href: "#gegner" }
        : { key: "gegner", state: "open", title: "Gegner-Check", detail: "In HO den Gegnercheck machen und TopHatt.bat starten.", href: "#gegner" },
    );
    const m = f.match;
    out.push(
      m.lineupSent
        ? { key: "aufstellung", state: "done", title: "Aufstellung", detail: "Laut HO abgegeben.", href: "#aufstellung" }
        : m.saved
          ? { key: "aufstellung", state: "done", title: "Aufstellung", detail: "Für HO gespeichert. In HO mit „Aufstellung senden“ hochladen.", href: "#aufstellung" }
          : { key: "aufstellung", state: "open", title: "Aufstellung", detail: "Prüfen und mit „Für HO speichern“ sichern.", href: "#aufstellung" },
    );
  }
  if (f.second) {
    const title = f.second.kind === "pokal" ? "Pokalspiel" : "Freundschaftsspiel";
    out.push(
      f.second.saved
        ? { key: "zweites", state: "done", title, detail: "Aufstellung für HO gespeichert.", href: "#training" }
        : {
            key: "zweites",
            state: "open",
            title,
            detail: f.second.kind === "pokal" ? "Variante wählen und für HO speichern." : f.second.arranged ? "B-Kader aufstellen und für HO speichern." : "Freundschaftsspiel vereinbaren, B-Kader aufstellen und für HO speichern.",
            href: "#training",
          },
    );
  }
  if (f.forgotten)
    out.push(
      f.forgotten.length
        ? { key: "training", state: "open", title: "Training", detail: `Ohne Trainingsplatz: ${f.forgotten.join(", ")}.`, href: "#training" }
        : { key: "training", state: "done", title: "Training", detail: "Alle mit spürbarem Trainingsnutzen haben einen Platz.", href: "#training" },
    );
  if (f.gaps)
    out.push(
      f.gaps.length
        ? { key: "kader", state: "info", title: "Kader", detail: `Lücke: ${f.gaps.join(", ")}.`, href: "#kaderplanung" }
        : { key: "kader", state: "done", title: "Kader", detail: "Keine Lücke in der Kaderplanung.", href: "#kaderplanung" },
    );
  return out;
}
