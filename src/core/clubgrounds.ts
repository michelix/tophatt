// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright © 2026 michelix
// Vereinsgelände für den Spielmodus: welche Gebäude es gibt, welche Seiten dazugehören und was
// auf ihren Schildern steht. Alles kommt aus vorhandenen Daten, hier wird nichts neu bewertet.

import { loc } from "./locale";
import type { StepState, WeekStep } from "./weekplan";

export type BuildingKey = "stadion" | "kabine" | "training" | "jugend" | "transfers" | "buero" | "spaeher";

export interface Room {
  key: BuildingKey;
  title: string;
  /** kurzer Name für die Leiste unten auf dem Handy */
  short: string;
  /** Seiten in diesem Gebäude; die erste öffnet sich beim Klick */
  views: { view: string; name: string }[];
}

/** Seite, die es nur im Spielmodus gibt; die klassische Ansicht leitet sie auf die Startseite um */
export const GROUNDS_VIEW = "gelaende";

export const ROOMS: Room[] = [
  { key: "stadion", title: "Stadion", short: "Stadion", views: [{ view: "stadion", name: "Stadion" }, { view: "spielplan", name: "Spielplan & Tabelle" }, { view: GROUNDS_VIEW, name: "Vereinsgelände" }] },
  { key: "kabine", title: "Kabine", short: "Kabine", views: [{ view: "aufstellung", name: "Aufstellung" }, { view: "kader", name: "Kader" }, { view: "schwachstellen", name: "Schwachstellen" }] },
  {
    key: "training",
    title: "Trainingsplatz",
    short: "Training",
    views: [
      { view: "training", name: "Trainingswoche" },
      { view: "fortschritt", name: "Trainingsfortschritt" },
      { view: "entwicklung", name: "Spielerentwicklung" },
      { view: "trainer", name: "Trainer & Effizienz" },
    ],
  },
  { key: "jugend", title: "Jugendakademie", short: "Jugend", views: [{ view: "jugend", name: "Jugend" }] },
  { key: "transfers", title: "Transfermarkt", short: "Transfers", views: [{ view: "transfers", name: "Transfers" }, { view: "kaderplanung", name: "Kaderplanung" }] },
  { key: "buero", title: "Büro", short: "Büro", views: [{ view: "finanzen", name: "Finanzen" }, { view: "verlauf", name: "Verlauf" }] },
  { key: "spaeher", title: "Späherturm", short: "Späher", views: [{ view: "gegner", name: "Gegner-Check" }] },
];

export const roomOf = (view: string): Room | null => ROOMS.find((r) => r.views.some((v) => v.view === view)) ?? null;

/** Ausbaustufe der Zeichnung, nicht mehr: 1 klein … 4 Arena. Ohne Stadiondaten die kleinste. */
export function stadiumTier(seats: number | null): 1 | 2 | 3 | 4 {
  if (!seats || seats <= 15000) return 1;
  return seats <= 30000 ? 2 : seats <= 50000 ? 3 : 4;
}

/** Hinweise („info“) sind keine Ziele: Eine Kaderlücke lässt sich nicht bis zum Spiel abhaken. */
export function weekGoals(steps: WeekStep[]): { done: number; total: number; complete: boolean } {
  const goals = steps.filter((s) => s.state !== "info");
  const done = goals.filter((s) => s.state === "done").length;
  return { done, total: goals.length, complete: goals.length > 0 && done === goals.length };
}

export interface GroundsFacts {
  seats: number | null;
  /** Zustand des Schritts „Aufstellung“; null ohne Spielplan */
  lineup: StepState | null;
  /** verletzt oder gesperrt */
  unavailable: number;
  /** verdeckte Sammelkarten: neue oder verbesserte Spieler */
  newCards: number;
  /** Trainingsart; null, wenn unbekannt */
  training: string | null;
  /** Spieler ohne Trainingsplatz; null ohne Trainingswoche */
  forgotten: number | null;
  youth: number;
  /** Lücken laut Kaderplanung; null ohne Kaderplanung */
  gaps: number | null;
  surplus: number;
  /** Kontostand als fertiger Text */
  cash: string | null;
  /** Einschätzung aus dem Gegner-Check; null ohne Gegnerdaten */
  opponent: string | null;
  hasMatch: boolean;
}

export interface Building {
  key: BuildingKey;
  title: string;
  href: string;
  status: string;
  /** hier ist diese Woche noch etwas zu tun */
  alert: boolean;
}

export function clubBuildings(f: GroundsFacts): Building[] {
  const signs: Record<BuildingKey, [status: string, alert?: boolean]> = {
    stadion: [f.seats ? `${f.seats.toLocaleString(loc())} Plätze` : "Ausbau planen"],
    kabine: f.lineup === "open" ? ["Aufstellung offen", true] : f.newCards ? [f.newCards === 1 ? "1 Karte aufdecken" : `${f.newCards} Karten aufdecken`] : [f.unavailable ? `${f.unavailable} nicht einsatzbereit` : "alle fit"],
    training: f.forgotten ? [`${f.forgotten} ohne Trainingsplatz`, true] : [f.training ?? "Woche planen"],
    jugend: [f.youth ? `${f.youth} Jugendspieler` : "Talente ansehen"],
    transfers: [f.gaps === 1 ? "1 Lücke im Kader" : f.gaps ? `${f.gaps} Lücken im Kader` : f.surplus ? `${f.surplus} überzählig` : f.gaps === 0 ? "gut besetzt" : "Suchprofile ansehen"],
    buero: [f.cash ?? "Finanzen ansehen"],
    spaeher: f.opponent ? [f.opponent] : f.hasMatch ? ["Gegnercheck fehlt", true] : ["kein Gegner bekannt"],
  };
  return ROOMS.map((r) => ({ key: r.key, title: r.title, href: r.key === "kabine" && f.newCards && f.lineup !== "open" ? "#kader" : `#${r.views[0].view}`, status: signs[r.key][0], alert: !!signs[r.key][1] }));
}
