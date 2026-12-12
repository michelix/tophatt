// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright © 2026 michelix
// Sammelkarten für den Spielmodus: Rahmen im Vergleich zum eigenen Kader und was sich seit dem
// letzten Ansehen verbessert hat. Die Stärke ist die Positionsstärke, die auch auf dem Spielfeld steht.

import type { Player, SubSkill } from "./model";
import type { LineupSector } from "./rating";
import { fitTable, groupValue } from "./squad";

export type CardTier = "gold" | "silver" | "bronze";
const GOLD = 0.95;
const SILVER = 0.7;

/** share = Stärke im Vergleich zum Besten des Kaders im selben Mannschaftsteil */
export const cardTier = (share: number): CardTier => (share >= GOLD ? "gold" : share >= SILVER ? "silver" : "bronze");

export interface SquadCard {
  player: Player;
  group: LineupSector;
  value: number;
  share: number;
  tier: CardTier;
}

/** Eine Karte je Spieler in seinem besten Mannschaftsteil, stärkste zuerst */
export function squadCards(players: Player[]): SquadCard[] {
  const fit = fitTable(players);
  return players
    .map((player) => {
      const group = fit.home(player);
      const share = fit.rel(player, group);
      return { player, group, share, value: groupValue(player, group), tier: cardTier(share) };
    })
    .sort((a, b) => b.share - a.share || b.value - a.value);
}

const CARD_SKILLS: readonly SubSkill[] = ["keeper", "defending", "playmaking", "winger", "passing", "scoring", "setPieces"];
const levels = (p: Player) => CARD_SKILLS.map((k) => Math.floor(p[k]));

/** zuletzt gesehene Stufen je Spieler, für einen Verein */
export interface SeenCards {
  team: number;
  cards: Record<string, number[]>;
}

export const seenFrom = (team: number, players: Player[]): SeenCards => ({ team, cards: Object.fromEntries(players.map((p) => [p.id, levels(p)])) });

/** gespeicherter Stand oder null, wenn er fehlt oder nicht passt */
export function parseSeen(v: unknown): SeenCards | null {
  const x = v as SeenCards | null;
  if (!x || typeof x !== "object" || typeof x.team !== "number" || !x.cards || typeof x.cards !== "object" || Array.isArray(x.cards)) return null;
  const ok = Object.values(x.cards).every((c) => Array.isArray(c) && c.length === CARD_SKILLS.length && c.every((n) => Number.isFinite(n)));
  return ok ? x : null;
}

export interface CardChange {
  isNew: boolean;
  ups: { skill: SubSkill; from: number; to: number }[];
}

/** Neue und verbesserte Spieler seit dem letzten Ansehen; ohne Vergleich (erstes Mal, anderer Verein) leer */
export function cardChanges(seen: SeenCards | null, team: number, players: Player[]): Map<number, CardChange> {
  const out = new Map<number, CardChange>();
  if (!seen || seen.team !== team) return out;
  for (const p of players) {
    const old = seen.cards[p.id];
    if (!old) {
      out.set(p.id, { isNew: true, ups: [] });
      continue;
    }
    const now = levels(p);
    const ups = CARD_SKILLS.flatMap((skill, i) => (now[i] > old[i] ? [{ skill, from: old[i], to: now[i] }] : []));
    if (ups.length) out.set(p.id, { isNew: false, ups });
  }
  return out;
}
