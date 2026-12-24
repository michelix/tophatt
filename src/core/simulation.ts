// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright © 2026 michelix
// Spielsimulation für den Gegner-Check, wie der Simulator in HOs Gegnercheck (core/prediction: MatchResult):
// dasselbe Spielmodell wie die Spielvorhersage (matchplan.ts), aber mit allen Einzelheiten: Ergebnisse, Tore je
// Mannschaft, Tordifferenz, Trefferquote je Seite. Dazu Beispielspiele zum Abspielen und die Siegchance je Spielstand.

import { ATTACKS, type AttackKind, type Side, matchEngine, rng } from "./matchplan";

/** Tore ab hier werden zusammengefasst (HO: 4) */
export const MAX_GOALS = 4;
const MAX_LEAD = 6;
const TRACE_POINTS = 90;
const SAMPLES = 40;

export interface Odds {
  win: number;
  draw: number;
  loss: number;
}

export interface LaneStat {
  attacks: number;
  goals: number;
}

export interface SampleAttack {
  slot: number;
  minute: number;
  ours: boolean;
  /** 0 links, 1 Mitte, 2 rechts aus Sicht des Angreifers */
  lane: 0 | 1 | 2;
  goal: boolean;
  kind: AttackKind;
}

export interface Simulation extends Odds {
  games: number;
  /** Tore im Schnitt */
  goalsUs: number;
  goalsThem: number;
  /** Anteil der Spiele je Ergebnis [unsere Tore][ihre Tore], ab 4 zusammengefasst */
  results: number[][];
  /** genaue Ergebnisse, häufigste zuerst */
  exact: ResultLine[];
  /** Anteil der Spiele mit 0, 1, 2, 3, 4+ Toren */
  goalsShareUs: number[];
  goalsShareThem: number[];
  /** Anteil der Spiele je Tordifferenz, von −4 (und schlechter) bis +4 (und besser) */
  difference: number[];
  /** Angriffe und Tore je Seite (links, Mitte, rechts aus Sicht des Angreifers) */
  lanesUs: LaneStat[];
  lanesThem: LaneStat[];
  /** Anteile nach den ersten n Spielen: So pendelt sich die Vorhersage ein */
  trace: (Odds & { games: number })[];
  /** die ersten Spiele der Simulation, Angriff für Angriff */
  samples: { goalsUs: number; goalsThem: number; attacks: SampleAttack[] }[];
  /** Siegchance nach `done` von 10 Angriffen bei diesem Vorsprung (unsere minus ihre Tore) */
  odds: (done: number, lead: number) => Odds;
}

const clamp = (x: number, m: number) => Math.max(-m, Math.min(m, x));

export function simulate(us: Side, them: Side, games = 10_000, seed = 7): Simulation {
  const play = matchEngine(us, them, rng(seed));
  // eigener Zufall für die Spielminuten, damit die Ergebnisse dieselben wie in predict() bleiben
  const clock = rng(seed + 1);
  const cells = Array.from({ length: MAX_GOALS + 1 }, () => new Array<number>(MAX_GOALS + 1).fill(0));
  const exact = new Map<number, number>();
  const goalsUsN = new Array<number>(MAX_GOALS + 1).fill(0);
  const goalsThemN = new Array<number>(MAX_GOALS + 1).fill(0);
  const diffN = new Array<number>(2 * MAX_GOALS + 1).fill(0);
  const lanes = [0, 1].map(() => [0, 1, 2].map((): LaneStat => ({ attacks: 0, goals: 0 })));
  // Zähler [Angriffe gespielt][Vorsprung][Sieg, Remis, Niederlage]
  const width = 2 * MAX_LEAD + 1;
  const states = new Uint32Array((ATTACKS + 1) * width * 3);
  const lead = new Int8Array(ATTACKS + 1);
  const outcomes = [0, 0, 0];
  let gf = 0,
    ga = 0;
  const trace: Simulation["trace"] = [];
  const samples: Simulation["samples"] = [];
  // Messpunkte gleichmäßig auf logarithmischer Achse: am Anfang springt der Wert, später steht er
  const marks = new Set(Array.from({ length: TRACE_POINTS }, (_, i) => Math.round(games ** ((i + 1) / TRACE_POINTS))));

  for (let i = 0; i < games; i++) {
    lead.fill(0);
    const attacks: SampleAttack[] | null = i < SAMPLES ? [] : null;
    let slotMinute = 0,
      slotSeen = -1;
    const [g1, g2] = play((slot, ours, lane, goal, kind) => {
      const l = lanes[ours ? 0 : 1][lane];
      l.attacks++;
      if (goal) {
        l.goals++;
        lead[slot + 1] += ours ? 1 : -1;
      }
      if (!attacks) return;
      if (slot !== slotSeen) {
        slotSeen = slot;
        slotMinute = 9 * slot + 5 + Math.floor(clock() * 2);
      }
      attacks.push({ slot, minute: kind === "counter" ? slotMinute + 3 : slotMinute, ours, lane, goal, kind });
    });
    gf += g1;
    ga += g2;
    const o = g1 > g2 ? 0 : g1 === g2 ? 1 : 2;
    outcomes[o]++;
    cells[Math.min(MAX_GOALS, g1)][Math.min(MAX_GOALS, g2)]++;
    exact.set(g1 * 100 + g2, (exact.get(g1 * 100 + g2) ?? 0) + 1);
    goalsUsN[Math.min(MAX_GOALS, g1)]++;
    goalsThemN[Math.min(MAX_GOALS, g2)]++;
    diffN[clamp(g1 - g2, MAX_GOALS) + MAX_GOALS]++;
    for (let k = 0, d = 0; k <= ATTACKS; k++) {
      d += lead[k];
      states[(k * width + clamp(d, MAX_LEAD) + MAX_LEAD) * 3 + o]++;
    }
    if (attacks) samples.push({ goalsUs: g1, goalsThem: g2, attacks });
    const n = i + 1;
    if (marks.has(n)) trace.push({ games: n, win: outcomes[0] / n, draw: outcomes[1] / n, loss: outcomes[2] / n });
  }

  const share = (xs: number[]) => xs.map((x) => x / games);
  return {
    games,
    win: outcomes[0] / games,
    draw: outcomes[1] / games,
    loss: outcomes[2] / games,
    goalsUs: gf / games,
    goalsThem: ga / games,
    results: cells.map(share),
    exact: [...exact].map(([k, n]) => ({ us: Math.floor(k / 100), them: k % 100, share: n / games })).sort((a, b) => b.share - a.share),
    goalsShareUs: share(goalsUsN),
    goalsShareThem: share(goalsThemN),
    difference: share(diffN),
    lanesUs: lanes[0],
    lanesThem: lanes[1],
    trace,
    samples,
    odds: (done, by) => {
      const at = (Math.max(0, Math.min(ATTACKS, done)) * width + clamp(by, MAX_LEAD) + MAX_LEAD) * 3;
      const n = states[at] + states[at + 1] + states[at + 2];
      if (n) return { win: states[at] / n, draw: states[at + 1] / n, loss: states[at + 2] / n };
      // kam in keinem Spiel vor: der Spielstand entscheidet
      return { win: by > 0 ? 1 : 0, draw: by === 0 ? 1 : 0, loss: by < 0 ? 1 : 0 };
    },
  };
}

export interface ResultLine {
  us: number;
  them: number;
  share: number;
}
