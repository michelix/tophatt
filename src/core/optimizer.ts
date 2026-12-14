// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright © 2026 michelix
// Aufstellungs-Optimierer: sucht für jede erlaubte Formation die Spieler-/Positions-/Verhaltens-
// Kombination mit der höchsten Zielbewertung (Standard: HatStats, 90-Minuten-Durchschnitt).
// Vorgehen: gierige Startaufstellung, dann lokale Suche (Tauschen, Einwechseln, Verhalten ändern).

import type { BehaviourId, BenchSlot, FieldPosition, Lineup, MatchSettings, Player, RoleId } from "./model";
import { Behaviour, Role, isKeeperType } from "./model";
import {
  RATING_SECTORS,
  type RatingSector,
  type SectorRatings,
  type TeamState,
  contribution,
  experienceContribution,
  lineupSector,
  playerPositionRating,
  staminaFactor,
  strength,
  sectorFactor,
  SCALE,
} from "./rating";

// --- Formationen ------------------------------------------------------------

const DEF: Record<number, RoleId[][]> = {
  2: [[Role.rightCentralDefender, Role.leftCentralDefender]],
  3: [
    [Role.rightCentralDefender, Role.middleCentralDefender, Role.leftCentralDefender],
    [Role.rightBack, Role.middleCentralDefender, Role.leftBack],
  ],
  4: [[Role.rightBack, Role.rightCentralDefender, Role.leftCentralDefender, Role.leftBack]],
  5: [[Role.rightBack, Role.rightCentralDefender, Role.middleCentralDefender, Role.leftCentralDefender, Role.leftBack]],
};
const MID: Record<number, RoleId[][]> = {
  2: [[Role.rightInnerMidfield, Role.leftInnerMidfield]],
  3: [
    [Role.rightInnerMidfield, Role.centralInnerMidfield, Role.leftInnerMidfield],
    [Role.rightWinger, Role.centralInnerMidfield, Role.leftWinger],
  ],
  4: [[Role.rightWinger, Role.rightInnerMidfield, Role.leftInnerMidfield, Role.leftWinger]],
  5: [[Role.rightWinger, Role.rightInnerMidfield, Role.centralInnerMidfield, Role.leftInnerMidfield, Role.leftWinger]],
};
const FWD: Record<number, RoleId[]> = {
  0: [],
  1: [Role.centralForward],
  2: [Role.rightForward, Role.leftForward],
  3: [Role.rightForward, Role.centralForward, Role.leftForward],
};

export const FORMATIONS = ["550", "541", "532", "523", "451", "442", "433", "352", "343", "253"] as const;

export function formationVariants(code: string): RoleId[][] {
  const d = Number(code[0]),
    m = Number(code[1]),
    f = Number(code[2]);
  const out: RoleId[][] = [];
  for (const dv of DEF[d] ?? []) for (const mv of MID[m] ?? []) out.push([Role.keeper, ...dv, ...mv, ...FWD[f]]);
  return out;
}

export function formationLabel(code: string) {
  return `${code[0]}-${code[1]}-${code[2]}`;
}

/** Erlaubte Verhaltensweisen je Position (wie in Hattrick) */
export function behavioursFor(role: number): BehaviourId[] {
  const { normal: N, offensive: O, defensive: D, towardsMiddle: TM, towardsWing: TW } = Behaviour;
  switch (lineupSector(role)) {
    case "goal":
      return [N];
    case "back":
      return [N, O, D, TM];
    case "centralDefence":
      return role === Role.middleCentralDefender ? [N, O] : [N, O, TW];
    case "wing":
      return [N, O, D, TM];
    case "innerMidfield":
      return role === Role.centralInnerMidfield ? [N, O, D] : [N, O, D, TW];
    case "forward":
      return role === Role.centralForward ? [N, D] : [N, D, TW];
  }
}

// --- Zielfunktion ----------------------------------------------------------------

export interface Objective {
  /** Gewichte je Bereich; HatStats = Mittelfeld 3, alle anderen 1 */
  weights: Record<RatingSector, number>;
}

export const HATSTATS_OBJECTIVE: Objective = {
  weights: {
    midfield: 3,
    defenceLeft: 1,
    defenceCentral: 1,
    defenceRight: 1,
    attackLeft: 1,
    attackCentral: 1,
    attackRight: 1,
  },
};

/** Überzahl-Abschlag je Mannschaftsteil (zwei oder drei Spieler in der Mitte) */
function crowding(ls: string, n: number) {
  if (ls === "centralDefence") return n === 2 ? 0.964 : n === 3 ? 0.9 : 1;
  if (ls === "innerMidfield") return n === 2 ? 0.935 : n === 3 ? 0.825 : 1;
  if (ls === "forward") return n === 2 ? 0.945 : n === 3 ? 0.865 : 1;
  return 1;
}

/**
 * Schneller Bewerter mit Zwischenspeicher für Spielerbeiträge. Die Aufstellungssuche ruft ratings()
 * zehntausendfach auf; deshalb Zahlen statt Text als Schlüssel und Ausdauer je Minute als fertige Liste.
 */
export class Evaluator {
  private cache = new Map<number, Float64Array>();
  private staminaCache = new Map<number, Float64Array>();
  private experienceCache = new Map<number, Float64Array>();
  private factors: Float64Array;
  readonly minutes: number[];
  constructor(
    readonly settings: MatchSettings,
    readonly team: TeamState,
    minutes = 90,
  ) {
    this.minutes = [];
    for (let m = 0; m < minutes; m += 5) this.minutes.push(m);
    this.factors = Float64Array.from(RATING_SECTORS, (s) => sectorFactor(s, settings, team));
  }

  /** Beitrag eines Spielers auf einer Position zu allen sieben Sektoren */
  private contrib(p: Player, role: number, b: BehaviourId) {
    // Spieler-IDs liegen unter 2^31, Rollen unter 1000, Verhalten unter 10: passt in 2^53
    const key = (p.id * 1000 + role) * 10 + b;
    let v = this.cache.get(key);
    if (v === undefined) {
      v = Float64Array.from(RATING_SECTORS, (s) => contribution(p, role, b, s));
      this.cache.set(key, v);
    }
    return v;
  }

  /** Ausdauerfaktor für jede ausgewertete Minute */
  private stamina(stamina: number) {
    let v = this.staminaCache.get(stamina);
    if (v === undefined) {
      v = Float64Array.from(this.minutes, (m) => staminaFactor(stamina, m, 0, this.settings.tactic));
      this.staminaCache.set(stamina, v);
    }
    return v;
  }

  private experience(experience: number) {
    let v = this.experienceCache.get(experience);
    if (v === undefined) {
      v = Float64Array.from(RATING_SECTORS, (s) => experienceContribution(s, experience));
      this.experienceCache.set(experience, v);
    }
    return v;
  }

  ratings(field: { player: Player; role: number; behaviour: BehaviourId }[]): SectorRatings {
    // Eine kleine Kopie der Logik aus rating.ts, aber mit Cache – Ergebnis identisch zu averageRatings()
    const counts: Record<string, number> = {};
    const sectors = field.map((f) => lineupSector(f.role));
    for (const ls of sectors) counts[ls] = (counts[ls] ?? 0) + 1;
    const over = sectors.map((ls) => crowding(ls, counts[ls] ?? 0));
    const contribs = field.map((f) => this.contrib(f.player, f.role, f.behaviour));
    const exps = field.map((f) => this.experience(f.player.experience));
    const stam = field.map((f) => this.stamina(f.player.stamina));
    const out = {} as SectorRatings;
    const nMin = this.minutes.length;
    const values: number[] = [];
    const curves: Float64Array[] = [];
    for (let si = 0; si < RATING_SECTORS.length; si++) {
      const s = RATING_SECTORS[si];
      values.length = 0;
      curves.length = 0;
      for (let i = 0; i < field.length; i++) {
        const cval = contribs[i][si];
        if (cval <= 0) continue;
        values.push(cval * over[i] + exps[i][si]);
        curves.push(stam[i]);
      }
      const factor = this.factors[si];
      let total = 0;
      for (let m = 0; m < nMin; m++) {
        let sum = 0;
        for (let k = 0; k < values.length; k++) sum += values[k] * curves[k][m];
        sum *= factor;
        total += sum <= 0 ? 0.75 : (sum * SCALE[s]) ** 1.2 / 4 + 1;
      }
      out[s] = total / nMin;
    }
    return out;
  }

  score(r: SectorRatings, obj: Objective) {
    let v = 0;
    for (const s of RATING_SECTORS) v += r[s] * obj.weights[s];
    return v;
  }
}

// --- Optimierung -------------------------------------------------------------

export interface OptimizeOptions {
  /** Mindest-Formationserfahrung (Hattrick-Stufe), darunter droht Desorganisation */
  minFormationExperience: number;
  formationExperience: Record<string, number>;
  objective: Objective;
  /** Spieler, die nicht aufgestellt werden dürfen */
  excluded?: Set<number>;
  /** Angeschlagene (Pflaster) erlauben */
  allowBruised: boolean;
  /** Nur diese Formationen prüfen (optional) */
  formations?: string[];
  /** Verhaltensänderungen ausprobieren */
  tryBehaviours: boolean;
  /** Vorgabe, welcher Spieler auf welche Position darf (z. B. Trainingsplätze nur für Trainees) */
  placement?: Placement;
}

/** Vorgaben für einzelne Plätze: `must` spielt sicher, und zwar auf einer der Positionen; `allowed` grenzt je Position ein */
export interface Placement {
  must: ReadonlyMap<number, (role: RoleId) => boolean>;
  allowed: (p: Player, role: RoleId) => boolean;
}

export interface OptimizeResult {
  lineup: Lineup;
  ratings: SectorRatings;
  hatStats: number;
  score: number;
  /** Ergebnisse je Formation zum Vergleich */
  perFormation: { formation: string; hatStats: number; score: number; experience: number }[];
}

/** Darf laut Hattrick spielen (nicht verletzt, nicht gesperrt); so weit geht auch die Wahl von Hand */
export const canPlay = (p: Player) => p.injury <= 0 && p.cards < 3;

/** Kommt für automatische Aufstellungen, Bank und Wechsel in Frage: ohne Spieler auf der Transferliste */
export function isAvailable(p: Player, allowBruised: boolean) {
  return canPlay(p) && !p.transferListed && (allowBruised || p.injury !== 0);
}

/** Eine Auswahl ohne einsatzfähigen Torwart bekommt die Torhüter des Kaders dazu, sonst bleibt sie, wie sie ist */
export function withKeeper(pool: Player[], all: Player[]): Player[] {
  const keeper = (p: Player) => isKeeperType(p) && isAvailable(p, true);
  return pool.some(keeper) ? pool : [...pool, ...all.filter((p) => keeper(p) && !pool.includes(p))];
}

interface Slot {
  role: RoleId;
  player: Player;
  behaviour: BehaviourId;
}

function optimizeVariant(roles: RoleId[], pool: Player[], ev: Evaluator, opt: OptimizeOptions): { slots: Slot[]; score: number; ratings: SectorRatings } | null {
  // 1) Gierig: Positionen nach "Seltenheit" füllen (Torwart zuerst, dann Mittelfeld)
  const used = new Set<number>();
  const slots: Slot[] = [];
  const must = opt.placement?.must;
  const fits = (p: Player, role: RoleId) => !opt.placement || ((must!.get(p.id)?.(role) ?? true) && opt.placement.allowed(p, role));
  // Gesetzte Spieler zuerst, jeder auf seine beste erlaubte Position; passt einer nicht hinein, geht die Variante nicht
  for (const id of must?.keys() ?? []) {
    const player = pool.find((p) => p.id === id);
    const open = player ? roles.filter((role) => fits(player, role) && !slots.some((s) => s.role === role)) : [];
    if (!player || !open.length) return null;
    const role = open.reduce((a, b) => (playerPositionRating(player, b) > playerPositionRating(player, a) ? b : a));
    used.add(id);
    slots.push({ role, player, behaviour: Behaviour.normal });
  }
  const order = roles.filter((role) => !slots.some((s) => s.role === role)).sort((a, b) => prio(a) - prio(b));
  for (const role of order) {
    let best: Player | null = null;
    let bestV = -1;
    for (const p of pool) {
      if (used.has(p.id) || !fits(p, role)) continue;
      const v = playerPositionRating(p, role);
      if (v > bestV) {
        bestV = v;
        best = p;
      }
    }
    if (!best) {
      if (opt.placement) return null;
      break;
    }
    used.add(best.id);
    slots.push({ role, player: best, behaviour: Behaviour.normal });
  }

  const evalSlots = (s: Slot[]) => {
    const r = ev.ratings(s);
    return { r, v: ev.score(r, opt.objective) };
  };
  let cur = evalSlots(slots);

  // 2) Lokale Suche
  let improved = true;
  let rounds = 0;
  while (improved && rounds < 30) {
    improved = false;
    rounds++;
    // a) zwei Feldspieler tauschen
    for (let i = 0; i < slots.length; i++) {
      for (let j = i + 1; j < slots.length; j++) {
        const a = slots[i].player;
        if (!fits(a, slots[j].role) || !fits(slots[j].player, slots[i].role)) continue;
        slots[i].player = slots[j].player;
        slots[j].player = a;
        const n = evalSlots(slots);
        if (n.v > cur.v + 1e-9) {
          cur = n;
          improved = true;
        } else {
          slots[j].player = slots[i].player;
          slots[i].player = a;
        }
      }
    }
    // b) Ersatzspieler einwechseln
    for (let i = 0; i < slots.length; i++) {
      for (const p of pool) {
        if (used.has(p.id) || must?.has(slots[i].player.id) || !fits(p, slots[i].role)) continue;
        const old = slots[i].player;
        slots[i].player = p;
        const n = evalSlots(slots);
        if (n.v > cur.v + 1e-9) {
          used.delete(old.id);
          used.add(p.id);
          cur = n;
          improved = true;
        } else {
          slots[i].player = old;
        }
      }
    }
    // c) Verhalten ändern
    if (opt.tryBehaviours) {
      for (const s of slots) {
        for (const b of behavioursFor(s.role)) {
          if (b === s.behaviour) continue;
          const old = s.behaviour;
          s.behaviour = b;
          const n = evalSlots(slots);
          if (n.v > cur.v + 1e-9) {
            cur = n;
            improved = true;
          } else s.behaviour = old;
        }
      }
    }
  }
  return { slots, score: cur.v, ratings: cur.r };
}

function prio(role: number) {
  switch (lineupSector(role)) {
    case "goal":
      return 0;
    case "innerMidfield":
      return 1;
    case "centralDefence":
      return 2;
    case "forward":
      return 3;
    case "back":
      return 4;
    case "wing":
      return 5;
  }
}

export function optimizeLineup(players: Player[], settings: MatchSettings, team: TeamState, opt: OptimizeOptions): OptimizeResult {
  const pool = players.filter((p) => isAvailable(p, opt.allowBruised) && !opt.excluded?.has(p.id));
  const ev = new Evaluator(settings, team);
  const perFormation: OptimizeResult["perFormation"] = [];
  let best: { slots: Slot[]; score: number; ratings: SectorRatings; formation: string } | null = null;

  const formations = (opt.formations ?? [...FORMATIONS]).filter((f) => (opt.formationExperience[f] ?? 0) >= opt.minFormationExperience);
  if (formations.length === 0) formations.push("442");

  for (const f of formations) {
    let bestF: { slots: Slot[]; score: number; ratings: SectorRatings } | null = null;
    for (const roles of formationVariants(f)) {
      if (pool.length < roles.length) continue;
      const res = optimizeVariant(roles, pool, ev, opt);
      if (res && (!bestF || res.score > bestF.score)) bestF = res;
    }
    if (!bestF) continue;
    perFormation.push({ formation: f, hatStats: hatStatsOf(bestF.ratings), score: bestF.score, experience: opt.formationExperience[f] ?? 0 });
    if (!best || bestF.score > best.score) best = { ...bestF, formation: f };
  }
  if (!best) throw new Error("Zu wenige einsatzfähige Spieler für eine Aufstellung.");

  const field = best.slots;
  const fieldIds = new Set(field.map((s) => s.player.id));
  const rest = pool.filter((p) => !fieldIds.has(p.id));
  const bench = pickBench(rest);
  const lineup: Lineup = {
    formation: best.formation,
    positions: field
      .map<FieldPosition>((s) => ({ role: s.role, playerId: s.player.id, behaviour: s.behaviour }))
      .sort((a, b) => a.role - b.role),
    bench,
    captainId: pickCaptain(field.map((s) => s.player)),
    setPiecesId: pickSetPieces(field.filter((s) => s.role !== Role.keeper).map((s) => s.player)),
    tactic: settings.tactic,
    attitude: settings.attitude,
    styleOfPlay: settings.styleOfPlay,
  };
  perFormation.sort((a, b) => b.score - a.score);
  return { lineup, ratings: best.ratings, hatStats: hatStatsOf(best.ratings), score: best.score, perFormation };
}

export function hatStatsOf(r: SectorRatings) {
  return 4 * (3 * r.midfield + r.defenceLeft + r.defenceCentral + r.defenceRight + r.attackLeft + r.attackCentral + r.attackRight);
}

const BENCH_ROLES: [BenchSlot, number][] = [
  ["keeper", Role.keeper],
  ["centralDefender", Role.leftCentralDefender],
  ["wingBack", Role.leftBack],
  ["innerMidfield", Role.leftInnerMidfield],
  ["forward", Role.centralForward],
  ["winger", Role.leftWinger],
];

/**
 * Ersatzbank aus den übrigen Spielern. `fixed` sind vom Nutzer gewählte Plätze: eine Spieler-ID
 * bleibt stehen, 0 lässt den Platz leer; alle anderen Plätze werden automatisch besetzt.
 */
export function pickBench(rest: Player[], fixed: Partial<Record<BenchSlot, number>> = {}): Lineup["bench"] {
  const bench: Lineup["bench"] = {};
  const used = new Set<number>();
  for (const [slot, id] of Object.entries(fixed) as [BenchSlot, number][]) {
    if (id && rest.some((p) => p.id === id) && !used.has(id)) {
      bench[slot] = id;
      used.add(id);
    }
  }
  const isFixed = (slot: BenchSlot) => slot in fixed && (fixed[slot] === 0 || bench[slot] !== undefined);
  for (const [slot, role] of BENCH_ROLES) {
    if (isFixed(slot)) continue;
    let best: Player | null = null;
    let bestV = -1;
    for (const p of rest) {
      if (used.has(p.id)) continue;
      const v = playerPositionRating(p, role);
      if (v > bestV) {
        bestV = v;
        best = p;
      }
    }
    if (best) {
      bench[slot] = best.id;
      used.add(best.id);
    }
  }
  // Joker: bester verbleibender Feldspieler
  let joker: Player | null = null;
  let jv = -1;
  for (const p of rest) {
    if (used.has(p.id)) continue;
    const v = Math.max(...[Role.leftCentralDefender, Role.leftBack, Role.leftInnerMidfield, Role.leftWinger, Role.centralForward].map((r) => playerPositionRating(p, r)));
    if (v > jv) {
      jv = v;
      joker = p;
    }
  }
  if (joker && !isFixed("extra")) bench.extra = joker.id;
  return bench;
}

/** HO: Lineup.getAverageExperience – Kapitän maximiert (ØErfahrung) * Führungsfaktor */
export function pickCaptain(field: Player[]): number {
  return rankCaptains(field)[0]?.id ?? 0;
}

/** Kapitänskandidaten, bester zuerst; value = Erfahrungswert der Mannschaft mit ihm als Kapitän */
export function rankCaptains(field: Player[]): { id: number; value: number }[] {
  const sumExp = field.reduce((a, p) => a + p.experience, 0);
  return field.map((p) => ({ id: p.id, value: ((sumExp + p.experience) / 12) * (1 - (7 - p.leadership) * 0.05) })).sort((a, b) => b.value - a.value);
}

/** HO: getPlayerSetPiecesStrength (ohne Wetter/Kondition) */
export function setPiecesStrength(p: Player) {
  const loyalty = p.homegrown ? 1.5 : Math.max(0, p.loyalty - 1) / 19;
  const xp = Math.max(0, p.experience - 1);
  return loyalty + strength(p, "setPieces") + (xp > 0 ? (Math.log10(xp) * 4) / 3 : 0);
}

export function pickSetPieces(field: Player[]): number {
  return rankSetPieces(field)[0]?.id ?? 0;
}

/** Standardschützen, bester zuerst (bei Gleichstand die bessere Form) */
export function rankSetPieces(field: Player[]): { id: number; value: number }[] {
  return field
    .map((p) => ({ id: p.id, value: setPiecesStrength(p), form: p.form }))
    .sort((a, b) => b.value - a.value || b.form - a.form)
    .map(({ id, value }) => ({ id, value }));
}
