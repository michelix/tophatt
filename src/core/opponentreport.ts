// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright © 2026 michelix
// Gegner-Analyse für die Aufstellungsseite: Spielweise des Gegners aus dem Gegnercheck (Formation, Taktik,
// Bewertungen), die Duelle gegen die eigene Elf je Seite und was dagegen hilft. Die Gegenmittel folgen den
// Hattrick-Regeln zu Taktiken und Verhalten; der Taktik-Vergleich kommt aus der Spielvorhersage (planMatch),
// damit Grafik und Rechnung zusammenpassen. Die Oberfläche zeichnet daraus Kacheln, Duell-Balken und Karten.

import { Tactic } from "./model";
import type { OpponentProfile } from "./opponent";
import { TACTIC_DE } from "./opponent";
import type { SectorRatings } from "./rating";
import type { MatchPlan } from "./matchplan";
import { fixed } from "./locale";

/** ein Duell: unser Wert gegen seinen, share = unser Anteil (0..1) */
export interface ReportDuel {
  ours: number;
  theirs: number;
  share: number;
}

/** eine Seite aus unserer Sicht: links, Mitte oder rechts */
export interface ReportLane {
  side: "links" | "Mitte" | "rechts";
  /** unser Angriff gegen seine Abwehr auf dieser Seite */
  chance: ReportDuel;
  /** sein Angriff gegen unsere Abwehr auf dieser Seite */
  danger: ReportDuel;
}

export interface ReportMeasure {
  /** defend = Abwehr, attack = Angriff, info = Hinweis */
  kind: "defend" | "attack" | "info";
  title: string;
  text: string;
}

export interface ReportTactic {
  label: string;
  win: number;
  draw: number;
  goalsFor: number;
  goalsAgainst: number;
  best: boolean;
}

export interface OpponentReport {
  /** Kacheln oben: Formation, Taktik, Angriffsweg, schwächste Stelle */
  facts: { label: string; value: string; note: string }[];
  /** Ballbesitz: Mittelfeld gegen Mittelfeld */
  possession: ReportDuel;
  lanes: ReportLane[];
  measures: ReportMeasure[];
  /** Taktiken mit dieser Elf laut Spielvorhersage, beste zuerst */
  tactics: ReportTactic[];
  /** kurze Hinweise unter dem Taktik-Vergleich */
  notes: string[];
  /** Ziel für eine Manndeckung: sein Stammspieler dort, wo er am stärksten angreift (Seite aus unserer Sicht) */
  markTarget: { name: string; playerId: number; games: number; lane: "left" | "centre" | "right" } | null;
}

export interface ReportInput {
  profile: OpponentProfile;
  /** Bewertungen der eigenen Elf mit der eingestellten Taktik */
  ours: SectorRatings;
  /** Spielvorhersage der eigenen Elf gegen den Gegner (alle Taktiken), falls gerechnet */
  plan?: MatchPlan | null;
  /** Spieler des Gegners in seinen letzten Spielen: Position (Role-ID) und Name */
  lineups?: { roleId: number; name: string; matchId: number; playerId?: number }[];
  /** Spielstil-Spanne (−10 … 10) und Stufe der Taktik-Assistenten */
  styleRange: [number, number];
  tacticalAssistants: number;
}

const num = (x: number) => fixed(x, 1);
const ratio = (a: number, b: number) => (a + b > 0 ? a / (a + b) : 0.5);
const duel = (ours: number, theirs: number): ReportDuel => ({ ours, theirs, share: ratio(ours, theirs) });

/** häufigster Spieler auf diesen Positionen (z. B. rechter Flügel), mit Anzahl Einsätze */
function regular(lineups: ReportInput["lineups"], roles: number[]): { name: string; games: number; playerId: number } | null {
  const c = new Map<string, { games: number; playerId: number }>();
  for (const l of lineups ?? []) if (roles.includes(l.roleId)) c.set(l.name, { games: (c.get(l.name)?.games ?? 0) + 1, playerId: l.playerId ?? 0 });
  const top = [...c].sort((a, b) => b[1].games - a[1].games)[0];
  return top ? { name: top[0], ...top[1] } : null;
}

export function opponentReport(input: ReportInput): OpponentReport {
  const { profile: P, ours } = input;
  const them = P.average;
  const games = P.matches.length;

  // --- Kacheln ---
  const facts: OpponentReport["facts"] = [];
  const fCount = new Map<string, number>();
  for (const m of P.matches) if (m.formation) fCount.set(m.formation, (fCount.get(m.formation) ?? 0) + 1);
  const formations = [...fCount].sort((a, b) => b[1] - a[1]);
  if (formations.length) facts.push({ label: "Formation", value: formations[0][0], note: `${formations[0][1]} von ${games} Spielen` });
  const tMatches = P.matches.filter((m) => m.tactic === P.tactic);
  const lvls = tMatches.map((m) => m.tacticLevel).filter((x) => x > 0);
  const lvl = lvls.length ? lvls.reduce((a, b) => a + b, 0) / lvls.length : 0;
  facts.push({
    label: "Taktik",
    value: TACTIC_DE[P.tactic] ?? "Normal",
    note: P.tactic !== Tactic.normal && lvl ? `${tMatches.length} von ${games} Spielen · Stärke ${num(lvl)}` : `${tMatches.length} von ${games} Spielen`,
  });
  const wings = (them.attackLeft + them.attackRight) / 2;
  const centre = them.attackCentral;
  const wingHeavy = wings >= centre + 1.5;
  const centreHeavy = centre >= wings + 1.5;
  facts.push({
    label: "Er greift an",
    value: wingHeavy ? "über die Flügel" : centreHeavy ? "durch die Mitte" : "überall gleich",
    note: `links ${num(them.attackLeft)} · Mitte ${num(centre)} · rechts ${num(them.attackRight)}`,
  });
  const weakest = Math.min(them.defenceLeft, them.defenceCentral, them.defenceRight);
  facts.push({
    label: "Seine schwächste Stelle",
    value: weakest === them.defenceCentral ? "Abwehr Mitte" : weakest === them.defenceLeft ? "Abwehr links" : "Abwehr rechts",
    note: `links ${num(them.defenceLeft)} · Mitte ${num(them.defenceCentral)} · rechts ${num(them.defenceRight)}`,
  });

  // --- Duelle je Seite, aus unserer Sicht: unser linker Angriff trifft auf seine rechte Abwehr ---
  const possession = duel(ours.midfield ** 3, them.midfield ** 3);
  const lanes: ReportLane[] = [
    { side: "links", chance: duel(ours.attackLeft, them.defenceRight), danger: duel(ours.defenceLeft, them.attackRight) },
    { side: "Mitte", chance: duel(ours.attackCentral, them.defenceCentral), danger: duel(ours.defenceCentral, them.attackCentral) },
    { side: "rechts", chance: duel(ours.attackRight, them.defenceLeft), danger: duel(ours.defenceRight, them.attackLeft) },
  ];
  // für die Anzeige die echten Mittelfeldwerte statt der Kuben
  possession.ours = ours.midfield;
  possession.theirs = them.midfield;

  // --- Gegenmittel ---
  const measures: ReportMeasure[] = [];
  let markTarget: OpponentReport["markTarget"] = null;
  const strongRight = them.attackRight >= them.attackLeft;
  if (wingHeavy || P.tactic === Tactic.attackWings) {
    measures.push({
      kind: "defend",
      title: "Flügel dichtmachen",
      text: strongRight
        ? `Außenverteidiger und Flügelspieler „defensiv“, Innenverteidiger links oder rechts „nach außen“. Vor allem links: Dort greift sein stärkerer Flügel an (${num(them.attackRight)}).`
        : `Außenverteidiger und Flügelspieler „defensiv“, Innenverteidiger links oder rechts „nach außen“. Vor allem rechts: Dort greift sein stärkerer Flügel an (${num(them.attackLeft)}).`,
    });
    const w = regular(input.lineups, strongRight ? [106, 111] : [110, 113]);
    if (w) markTarget = { ...w, lane: strongRight ? "left" : "right" };
    if (w) measures.push({ kind: "defend", title: "Manndeckung", text: `Auf ${w.name}, seinen Spieler auf diesem Flügel (zuletzt ${w.games}×). Unter Anweisungen. Der Manndecker selbst trägt dann viel weniger bei.` });
    measures.push({ kind: "info", title: "Angriff über die Mitte?", text: `Schwächt deine Abwehr auf den Flügeln, also genau dort, wo er angreift. Nur wählen, wenn der Vergleich unten trotzdem mehr bringt.` });
  }
  if (centreHeavy || P.tactic === Tactic.attackMiddle) {
    measures.push({ kind: "defend", title: "Mitte dichtmachen", text: `Außenverteidiger „zur Mitte“ geben mehr Verteidigung in die Mitte, dafür weniger auf den Flügeln.` });
    const c = regular(input.lineups, [111, 112, 113]);
    if (c && !markTarget) markTarget = { ...c, lane: "centre" };
    if (c) measures.push({ kind: "defend", title: "Manndeckung", text: `Auf ${c.name}, seinen Stürmer (zuletzt ${c.games}×). Unter Anweisungen.` });
  }
  if (P.tactic === Tactic.attackWings) measures.push({ kind: "attack", title: "Seine Mitte ist offen", text: `Sein Angriff über die Flügel schwächt seine zentrale Abwehr (${num(them.defenceCentral)}). Angriffe durch die Mitte haben bessere Chancen.` });
  if (P.tactic === Tactic.attackMiddle) measures.push({ kind: "attack", title: "Seine Flügel sind offen", text: `Sein Angriff über die Mitte schwächt seine Abwehr auf den Flügeln. Angriffe über außen haben bessere Chancen.` });
  if (P.tactic === Tactic.counter) measures.push({ kind: "info", title: "Er kontert", text: `Er überlässt dir den Ball und kommt nach jedem gescheiterten Angriff schnell. Eine sichere Abwehr bringt mehr als noch mehr Mittelfeld.` });
  if (P.tactic === Tactic.pressing) measures.push({ kind: "info", title: "Er presst", text: `Weniger Chancen auf beiden Seiten, dein Ballbesitz zählt weniger. Seine Spieler verlieren mehr Kondition.` });
  if (P.tactic === Tactic.longShots) measures.push({ kind: "info", title: "Er schießt aus der Distanz", text: `Pressing verhindert einen Teil dieser Chancen.` });
  if (P.tactic === Tactic.creative) measures.push({ kind: "info", title: "Er spielt kreativ", text: `Mehr Sonderereignisse auf beiden Seiten, seine Abwehr ist dafür etwas schwächer.` });
  if (possession.share < 0.45) measures.push({ kind: "attack", title: "Kontern", text: `Er hat mehr Ballbesitz. Kontern kann sich lohnen, wenn deine Abwehr gut passt (Passspiel zählt doppelt).` });

  // --- Taktik laut Spielvorhersage ---
  const plan = input.plan;
  const tactics: ReportTactic[] = plan
    ? plan.options
        .filter((o) => o.settings.styleOfPlay === plan.best.settings.styleOfPlay)
        .map((o) => ({ label: o.label, win: o.prediction.win, draw: o.prediction.draw, goalsFor: o.prediction.goalsFor, goalsAgainst: o.prediction.goalsAgainst, best: o === plan.best }))
    : [];
  const notes: string[] = [`Taktiken musst du nicht einspielen, nur Formationen. Wie gut eine Taktik wirkt, hängt vom Passspiel (Angriff über Mitte oder Flügel, Kontern) und der Verteidigung (Pressing, Kontern) deiner Spieler ab.`];
  const [lo, hi] = input.styleRange;
  const a = Math.max(0, input.tacticalAssistants);
  if (a > 0) {
    const sp = (x: number) => (x === 0 ? "0 %" : `${x > 0 ? "+" : "−"}${Math.abs(x) * 10} %`);
    notes.push(`Taktik-Assistent Stufe ${a}: Spielstil zwischen ${sp(lo)} und ${sp(hi)}, ${a} zusätzliche Anweisungen. Neue Taktiken schaltet er nicht frei.`);
  }
  return { facts, possession, lanes, measures, tactics, notes, markTarget };
}
