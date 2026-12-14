// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright © 2026 michelix
// Zustand der App und kleine gemeinsame Helfer für die Seiten (aus main.ts).

import { type DirHandle } from "./folder";
import { Attitude, Location, Tactic, type Hrf, type MatchSettings, type Player, type BenchSlot, type FieldPosition } from "../core/model";
import { type OptimizeResult } from "../core/optimizer";
import { type SectorRatings } from "../core/rating";
import { type TrainingWindow, type WeekMinutes, type FriendlyPlan } from "../core/training";
import { type CupPlan, type CupVariant, type SquadTier } from "../core/trainingweek";
import { type Advice } from "../core/advisor";
import { type HoData, type HoMatch } from "../core/hodata";
import { type PlayerOutlook, type ProjectionPoint, type TrainingSetup } from "../core/development";
import { type SectorAssessment } from "../core/weakness";
import { type OpponentProfile } from "../core/opponent";
import { type GroupPlan } from "../core/squad";
import { type LineupChoices, completeLineup } from "../core/editor";
import { type SearchProfile } from "../core/scouting";
import { type FinanceSnapshot, type PastWeek } from "../core/finance";
import { type SquadPlan } from "../core/squadplan";
import { type PlanFilter } from "./plan-view";
import { fixed, loc } from "../core/locale";
import { LEVEL_DE } from "../core/staff";
import { TRAININGS, trainingFor } from "../core/training";
import { skillsOf } from "../core/development";
import type { Hooks } from "./main";

export const $ = <T extends HTMLElement>(sel: string) => document.querySelector(sel) as T;
export const fmtDate = (d: Date) => d.toLocaleDateString(loc(), { weekday: "short", day: "2-digit", month: "2-digit" });
export const fmtDateTime = (d: Date) => d.toLocaleString(loc(), { weekday: "short", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
export const fmtShort = (d: Date) => d.toLocaleString(loc(), { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });

export interface State {
  hrf: Hrf | null;
  /** Finanzen der neuesten HRF und abgeschlossene Wochen aus allen HRF-Dateien */
  finance: FinanceSnapshot | null;
  financeWeeks: PastWeek[];
  hrfName: string;
  hrfTime: number;
  ho: HoData | null;
  folder: DirHandle | null;
  match: HoMatch | null;
  league: OptimizeResult | null;
  friendly: FriendlyPlan | null;
  advice: Advice | null;
  /** Startelf und Bank, auf denen die Transfer-Ratschläge beruhen */
  adviceLineup: { starters: Set<number>; bench: Set<number> };
  weak: SectorAssessment[];
  outlooks: Map<number, PlayerOutlook>;
  setup: TrainingSetup | null;
  devPlayer: number;
  settings: MatchSettings;
  opponent: OpponentProfile | null;
  /** Aufstellung im Editor (manuell oder automatisch) */
  manual: FieldPosition[];
  manualEdited: boolean;
  pick: { kind: "pool"; id: number } | { kind: "slot"; role: number } | { kind: "bench"; slot: BenchSlot } | null;
  /** selbst gewählte Kapitän, Standards und Bankplätze (Rest automatisch) */
  choices: LineupChoices;
  /** gewählte Formation im Editor ("" = beste) und die beste Aufstellung je Formation */
  formation: string;
  formations: { code: string; hatStats: number; experience: number; positions: FieldPosition[]; ratings: SectorRatings }[];
  /** Grundlage der Schwachstellen: "mine" (Aufstellungsseite), "auto" oder ein Formationscode */
  weakBasis: string;
  /** Gegner-Check: unsere Seite aus der eigenen Aufstellung („mine“) oder der besten Elf einer Formation */
  oppBasis: string;
  /** Spieler, für den die Linien zu passenden Positionen gezeigt werden */
  flowPid: number | null;
  /** Spielerkarte: Vorschau beim Darüberfahren (Maus), Reiter rechts (Karte/Liste), beim Ziehen ausgeblendet */
  inspectPreview: number | null;
  inspectTab: "card" | "list";
  inspectSmall: boolean;
  dragging: boolean;
  /** Aufstellung: false = nur ansehen (Klick wechselt die Karte), true = ändern (Klick setzt/tauscht) */
  editMode: boolean;
  plans: GroupPlan[];
  /** Kaderplanung für den ganzen Kader (Rollen, Bedarf, Schritte) und der Rollenfilter der Tabelle */
  squadPlan: SquadPlan | null;
  planFilter: PlanFilter;
  /** Grundlage der Kaderplanung (wie Schwachstellen), z. B. „deiner Aufstellung“ */
  planBasis: string;
  /** Projektion der Fertigkeiten je Spieler (32 Wochen), einmal je Berechnung */
  projection: ((p: Player) => ProjectionPoint[]) | null;
  /** Projektion mit vollem Training (nur junge Spieler, für „Talent“ in der Kaderplanung) */
  projectionTrained: ((p: Player) => ProjectionPoint[]) | null;
  profiles: SearchProfile[];
  /** laufende Trainingswoche und was darin laut HRF schon gespielt wurde */
  week: { window: TrainingWindow; played: Map<number, WeekMinutes> } | null;
  /** Aufstellung: schon voll trainierte Spieler in der Liste ausblenden */
  hideTrained: boolean;
  /** Aufstellung: Spieler mit Einsatz in dieser Trainingswoche (Liga, Pokal, Freundschaft) ausblenden */
  hidePlayed: boolean;
  /** Trainingself aktiv: Formationswechsel stellt weiter nur noch nicht trainierte Spieler auf */
  trainingMode: boolean;
  /** Noch nicht gespielt: Elf und Bank aus Spielern ohne Einsatz in dieser Woche, Wechsel bringen die Bank */
  unplayed: boolean;
  /** Noch nicht gespielt trotz Gegnercheck nur mit Spielern ohne Einsatz (sonst: gewinnen und trainieren) */
  unplayedOnly: boolean;
  /** Ergebnis von „Noch nicht gespielt“ gegen den Gegner, als Hinweis über dem Feld */
  unplayedNote: string;
  /** Modus „Gegen Gegner“: Formationswechsel sucht weiter die beste Siegchance */
  oppMode: boolean;
  /** neue Daten oder neues Spiel: sobald die Formationen gerechnet sind, einmal gegen den Gegner aufstellen */
  autoOpp: boolean;
  /** zuletzt gegen den Gegner aufgestellte Elf und der Hinweis dazu (gilt, solange genau diese Elf steht) */
  fit: { positions: FieldPosition[]; formation: string; note: string } | null;
  /** Spieler, die nicht mehr trainiert werden sollen (Verkauf, Entlassung), eigene Liste aus der Trainingswoche */
  noTrain: Set<number>;
  /** eigene Kaderzuordnung (A/B/Rest), überschreibt den Vorschlag */
  squadOwn: Record<number, SquadTier>;
  /** Pokalvarianten der Woche (im Hintergrund gerechnet) */
  cup: { key: string; plan: CupPlan; opponent: string; known: boolean } | null;
  cupPick: CupVariant["key"] | null;
}

export const state: State = {
  hrf: null,
  finance: null,
  financeWeeks: [],
  hrfName: "",
  hrfTime: 0,
  ho: null,
  folder: null,
  match: null,
  league: null,
  friendly: null,
  advice: null,
  adviceLineup: { starters: new Set(), bench: new Set() },
  weak: [],
  outlooks: new Map(),
  setup: null,
  devPlayer: 0,
  opponent: null,
  manual: [],
  manualEdited: false,
  pick: null,
  choices: {},
  formation: "",
  formations: [],
  weakBasis: "mine",
  oppBasis: "mine",
  flowPid: null,
  inspectPreview: null,
  inspectTab: "card",
  inspectSmall: false,
  dragging: false,
  editMode: false,
  plans: [],
  planBasis: "",
  squadPlan: null,
  planFilter: "all",
  projection: null,
  projectionTrained: null,
  profiles: [],
  week: null,
  hideTrained: false,
  hidePlayed: false,
  trainingMode: false,
  unplayed: false,
  unplayedOnly: false,
  unplayedNote: "",
  oppMode: false,
  autoOpp: false,
  fit: null,
  noTrain: new Set(),
  squadOwn: {},
  cup: null,
  cupPick: null,
  settings: { location: Location.home, tactic: Tactic.normal, attitude: Attitude.normal, styleOfPlay: 0, teamSpiritSubIndex: 2 },
};

export const bruisedOk = () => $<HTMLInputElement>("#bruised").checked;
/** Aufstellung aus dem Editor samt Kapitän, Standards und Bank (eigene Wahl, sonst automatisch) */
export const myLineup = () => completeLineup(state.manual, state.hrf!.players, state.settings, bruisedOk(), state.choices);
export const playersById = () => new Map((state.hrf?.players ?? []).map((p) => [p.id, p]));
export const teamState = () => ({ teamSpirit: state.hrf!.team.teamSpirit, confidence: state.hrf!.team.confidence });

export function toast(text: string) {
  const t = document.createElement("div");
  t.className = "toast";
  t.textContent = text;
  document.body.append(t);
  setTimeout(() => t.remove(), 2600);
}

/** Anteil am Wochentraining (1 voll, 0,5 halb, 0 keins) laut Freundschaftsplan und Liga-Aufstellung */
export function trainingShare(id: number): number {
  const F = state.friendly;
  const hrf = state.hrf!;
  if (F && (F.trainedInLeague.includes(id) || F.trainedInFriendly.includes(id))) return 1;
  const t = TRAININGS[hrf.team.trainingType];
  const pos = state.league?.lineup.positions.find((p) => p.playerId === id);
  if (t && pos && trainingFor(pos.role, t) === "teilweise") return 0.5;
  return 0;
}

/** Fähigkeiten mit HOs Unterstufen (aus der Spielerhistorie) */
export function startSkills(p: Player) {
  const hist = state.ho?.history.get(p.id);
  return skillsOf(p, hist?.[hist.length - 1]);
}

/** Zahl mit fester Nachkommastelle im Format der gewählten Sprache */
export const de = (x: number, d = 2) => fixed(x, d);

/** Stufe als Wort (z. B. „gut“) */
export const skillName = (v: number) => LEVEL_DE[Math.max(0, Math.min(LEVEL_DE.length - 1, Math.floor(v)))];
export const deNum = (x: number, d = 1) => fixed(x, d);

/** Funktionen aus main.ts für herausgelöste Seiten; main.ts trägt sie beim Start ein (vermeidet Import-Kreise). */
export const app = {} as Hooks;
