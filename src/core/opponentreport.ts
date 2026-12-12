// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright © 2026 michelix
// Gegner-Analyse für die Aufstellungsseite: Spielweise des Gegners aus dem Gegnercheck (Formation, Taktik,
// Bewertungen), wo er gefährlich und wo er verwundbar ist, gemessen an der eigenen Elf, und was dagegen hilft.
// Die Gegenmittel folgen den Hattrick-Regeln zu Taktiken und Verhalten; die Taktik-Empfehlung kommt aus der
// Spielvorhersage (planMatch), damit Text und Rechnung zusammenpassen.

import { Tactic } from "./model";
import type { OpponentProfile } from "./opponent";
import { TACTIC_DE, duels } from "./opponent";
import type { SectorRatings } from "./rating";
import type { MatchPlan } from "./matchplan";
import { fixed } from "./locale";

export interface OpponentReport {
  /** Spielweise: Formation, Taktik, Angriffsverteilung */
  style: string[];
  /** wo der Gegner gegen deine Elf gefährlich ist */
  dangers: string[];
  /** wo deine Elf gegen ihn Chancen hat */
  chances: string[];
  /** was dagegen hilft (Regeln, Verhalten, Manndeckung) */
  measures: string[];
  /** Taktik mit dieser Elf laut Spielvorhersage */
  tactic: string[];
}

export interface ReportInput {
  profile: OpponentProfile;
  /** Bewertungen der eigenen Elf (Taktik Normal) */
  ours: SectorRatings;
  /** Spielvorhersage der eigenen Elf gegen den Gegner (alle Taktiken), falls gerechnet */
  plan?: MatchPlan | null;
  /** Spieler des Gegners in seinen letzten Spielen: Position (Role-ID) und Name */
  lineups?: { roleId: number; name: string; matchId: number }[];
  /** Spielstil-Spanne (−10 … 10) und Stufe der Taktik-Assistenten */
  styleRange: [number, number];
  tacticalAssistants: number;
}

const num = (x: number) => fixed(x, 1);
const pct = (x: number) => `${Math.round(x * 100)} %`;

/** häufigster Spieler auf diesen Positionen (z. B. rechter Flügel), mit Anzahl Einsätze */
function regular(lineups: ReportInput["lineups"], roles: number[]): { name: string; games: number } | null {
  const c = new Map<string, number>();
  for (const l of lineups ?? []) if (roles.includes(l.roleId)) c.set(l.name, (c.get(l.name) ?? 0) + 1);
  const top = [...c].sort((a, b) => b[1] - a[1])[0];
  return top ? { name: top[0], games: top[1] } : null;
}

export function opponentReport(input: ReportInput): OpponentReport {
  const { profile: P, ours } = input;
  const them = P.average;
  const games = P.matches.length;
  const style: string[] = [];
  const dangers: string[] = [];
  const chances: string[] = [];
  const measures: string[] = [];
  const tactic: string[] = [];

  // --- Spielweise ---
  // Texte als ganze Sätze mit eingesetzten Werten, damit translations.json sie als Muster findet
  const fCount = new Map<string, number>();
  for (const m of P.matches) if (m.formation) fCount.set(m.formation, (fCount.get(m.formation) ?? 0) + 1);
  const formations = [...fCount].sort((a, b) => b[1] - a[1]);
  if (formations.length) {
    const [f, n] = formations[0];
    style.push(`Formation ${f} in ${n} von ${games} Spielen.`);
    if (formations.length > 1) style.push(`Sonst: ${formations.slice(1).map(([g, k]) => `${g} (${k}×)`).join(", ")}.`);
  }
  const tMatches = P.matches.filter((m) => m.tactic === P.tactic);
  const lvls = tMatches.map((m) => m.tacticLevel).filter((x) => x > 0);
  const lvl = lvls.length ? lvls.reduce((a, b) => a + b, 0) / lvls.length : 0;
  const tName = TACTIC_DE[P.tactic] ?? "Normal";
  style.push(
    P.tactic !== Tactic.normal && lvl
      ? `Taktik ${tName} in ${tMatches.length} von ${games} Spielen, Taktikstärke Ø ${num(lvl)}.`
      : `Taktik ${tName} in ${tMatches.length} von ${games} Spielen.`,
  );
  const wings = (them.attackLeft + them.attackRight) / 2;
  const centre = them.attackCentral;
  const wingHeavy = wings >= centre + 1.5;
  const centreHeavy = centre >= wings + 1.5;
  style.push(`Angriff links ${num(them.attackLeft)}, Mitte ${num(centre)}, rechts ${num(them.attackRight)}.`);
  if (wingHeavy) style.push(`Er greift vor allem über die Flügel an.`);
  if (centreHeavy) style.push(`Er greift vor allem durch die Mitte an.`);
  style.push(`Abwehr links ${num(them.defenceLeft)}, Mitte ${num(them.defenceCentral)}, rechts ${num(them.defenceRight)}, Mittelfeld ${num(them.midfield)}.`);
  const weakest = Math.min(them.defenceLeft, them.defenceCentral, them.defenceRight);
  style.push(
    weakest === them.defenceCentral
      ? `Schwächste Stelle: Abwehr Mitte.`
      : weakest === them.defenceLeft
        ? `Schwächste Stelle: Abwehr links.`
        : `Schwächste Stelle: Abwehr rechts.`,
  );

  // --- Duelle gegen die eigene Elf ---
  const d = duels(ours, them);
  const poss = d[0].share;
  style.push(`Ballbesitz: du ${pct(poss)}, er ${pct(1 - poss)} (Mittelfeld ${num(ours.midfield)} gegen ${num(them.midfield)}).`);
  const defend = d.slice(4).sort((a, b) => a.share - b.share);
  for (const x of defend.filter((x) => x.share < 0.45).slice(0, 2)) dangers.push(`${x.label}: ${num(x.theirs)} gegen ${num(x.ours)}.`);
  if (!dangers.length) dangers.push(`Keine Seite, auf der er deiner Abwehr klar überlegen ist.`);
  const attack = d.slice(1, 4).sort((a, b) => b.share - a.share);
  for (const x of attack.filter((x) => x.share >= 0.45).slice(0, 2)) chances.push(`${x.label}: ${num(x.ours)} gegen ${num(x.theirs)}.`);
  if (!chances.length) chances.push(`Am ehesten ${attack[0].label}: ${num(attack[0].ours)} gegen ${num(attack[0].theirs)}.`);

  // --- Gegenmittel ---
  // sein rechter Angriff trifft auf deine linke Abwehr
  const strongRight = them.attackRight >= them.attackLeft;
  const strongWing = num(Math.max(them.attackLeft, them.attackRight));
  if (wingHeavy || P.tactic === Tactic.attackWings) {
    measures.push(
      strongRight
        ? `Flügel dichtmachen: Außenverteidiger „defensiv“ und Innenverteidiger „nach außen“ geben mehr Verteidigung auf die Seite. Vor allem links, dort greift sein stärkerer Flügel (${strongWing}) an.`
        : `Flügel dichtmachen: Außenverteidiger „defensiv“ und Innenverteidiger „nach außen“ geben mehr Verteidigung auf die Seite. Vor allem rechts, dort greift sein stärkerer Flügel (${strongWing}) an.`,
    );
    const w = regular(input.lineups, strongRight ? [106, 111] : [110, 113]);
    if (w) measures.push(`Manndeckung (unter Anweisungen) auf seinen Spieler auf diesem Flügel: zuletzt meist ${w.name} (${w.games}×). Der Manndecker selbst trägt dann viel weniger bei.`);
    measures.push(`„Angriff über die Mitte“ schwächt deine Abwehr auf den Flügeln, also genau dort, wo er angreift. Das lohnt nur, wenn die Rechnung unter „Taktik“ trotzdem mehr Punkte zeigt.`);
  }
  if (centreHeavy || P.tactic === Tactic.attackMiddle) {
    measures.push(`Mitte dichtmachen: Außenverteidiger „zur Mitte“ geben mehr Verteidigung in die Mitte (dafür weniger auf den Flügeln).`);
    const c = regular(input.lineups, [111, 112, 113]);
    if (c) measures.push(`Manndeckung (unter Anweisungen) auf seinen Stürmer: zuletzt meist ${c.name} (${c.games}×).`);
  }
  if (P.tactic === Tactic.attackWings) measures.push(`Seine Taktik „Angriff über die Flügel“ schwächt seine eigene zentrale Abwehr (${num(them.defenceCentral)}): Angriffe durch die Mitte haben bessere Chancen.`);
  if (P.tactic === Tactic.attackMiddle) measures.push(`Seine Taktik „Angriff über die Mitte“ schwächt seine Abwehr auf den Flügeln: Angriffe über außen haben bessere Chancen.`);
  if (P.tactic === Tactic.counter) measures.push(`Er kontert: Er überlässt dir den Ball und kommt nach jedem gescheiterten Angriff schnell. Mehr Mittelfeld bringt dir dann weniger als eine sichere Abwehr.`);
  if (P.tactic === Tactic.pressing) measures.push(`Er presst: Es gibt für beide weniger Chancen, dein Ballbesitz zählt weniger. Seine Spieler verlieren dabei mehr Kondition.`);
  if (P.tactic === Tactic.longShots) measures.push(`Er schießt aus der Distanz: Pressing verhindert einen Teil dieser Chancen.`);
  if (P.tactic === Tactic.creative) measures.push(`Er spielt kreativ: mehr Sonderereignisse auf beiden Seiten, seine Abwehr ist dafür etwas schwächer.`);
  if (poss < 0.45) measures.push(`Er hat mehr Ballbesitz: Kontern kann sich für dich lohnen, wenn deine Abwehr gut passt (Passspiel zählt doppelt, Verteidigung einfach).`);

  // --- Taktik laut Spielvorhersage ---
  const plan = input.plan;
  if (plan) {
    const b = plan.best;
    const pr = b.prediction;
    tactic.push(`Mit dieser Elf am besten: ${b.label}. Sieg ${pct(pr.win)}, Remis ${pct(pr.draw)}, Tore ${fixed(pr.goalsFor, 1)} : ${fixed(pr.goalsAgainst, 1)}.`);
    const n = plan.neutral;
    if (n && n !== b) tactic.push(`Zum Vergleich ${n.label}: Sieg ${pct(n.prediction.win)}, Tore ${fixed(n.prediction.goalsFor, 1)} : ${fixed(n.prediction.goalsAgainst, 1)}.`);
    const press = plan.options.filter((o) => o.settings.tactic === Tactic.pressing).sort((a, b2) => b2.prediction.points - a.prediction.points)[0];
    if (press && press !== b) tactic.push(`Pressing: Sieg ${pct(press.prediction.win)}, Tore ${fixed(press.prediction.goalsFor, 1)} : ${fixed(press.prediction.goalsAgainst, 1)}. Weniger Chancen auf beiden Seiten.`);
  }
  tactic.push(`Taktiken musst du nicht einspielen, nur Formationen. Wie gut eine Taktik wirkt, hängt von den Spielern ab: Passspiel bei Angriff über Mitte oder Flügel, Passspiel und Verteidigung der Abwehr beim Kontern, Verteidigung beim Pressing.`);
  const [lo, hi] = input.styleRange;
  const a = Math.max(0, input.tacticalAssistants);
  if (a > 0) {
    const sp = (x: number) => (x === 0 ? "0 %" : `${x > 0 ? "+" : "−"}${Math.abs(x) * 10} %`);
    tactic.push(`Taktik-Assistent Stufe ${a}: Spielstil zwischen ${sp(lo)} und ${sp(hi)} (−100 % ganz defensiv, +100 % ganz offensiv), ${a} zusätzliche Anweisungen. Neue Taktiken schaltet er nicht frei.`);
  }
  return { style, dangers, chances, measures, tactic };
}
