// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright © 2026 michelix
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { cardChanges, cardTier, parseSeen, seenFrom, squadCards } from "../src/core/cards";
import { parseHrf } from "../src/core/hrf";

const { players } = parseHrf(readFileSync(new URL("./fixtures/team.hrf", import.meta.url), "utf8"));

describe("Sammelkarten", () => {
  it("Rahmen nach Anteil am Besten im Mannschaftsteil", () => {
    expect([1, 0.95, 0.949, 0.7, 0.699, 0].map(cardTier)).toEqual(["gold", "gold", "silver", "silver", "bronze", "bronze"]);
  });
  it("eine Karte je Spieler, Gold zuerst, mit Stärke aus dem besten Mannschaftsteil", () => {
    const cards = squadCards(players);
    expect(new Set(cards.map((c) => c.player.id)).size).toBe(players.length);
    const rank = { gold: 0, silver: 1, bronze: 2 };
    expect(cards.map((c) => rank[c.tier])).toEqual(cards.map((c) => rank[c.tier]).sort());
    expect(cards.every((c) => Number.isFinite(c.value) && c.value > 0)).toBe(true);
  });
});

describe("Karten umdrehen", () => {
  const p = players[0];
  const seen = seenFrom(7, players);
  it("beim ersten Mal und ohne Änderung dreht sich nichts", () => {
    expect(cardChanges(null, 7, players).size).toBe(0);
    expect(cardChanges(seen, 7, players).size).toBe(0);
  });
  it("meldet Aufstiege mit alter und neuer Stufe", () => {
    const up = [{ ...p, scoring: p.scoring + 1 }, ...players.slice(1)];
    expect([...cardChanges(seen, 7, up)]).toEqual([[p.id, { isNew: false, ups: [{ skill: "scoring", from: p.scoring, to: p.scoring + 1 }] }]]);
  });
  it("feiert keinen Rückschritt", () => {
    expect(cardChanges(seen, 7, [{ ...p, scoring: p.scoring - 1 }, ...players.slice(1)]).size).toBe(0);
  });
  it("meldet neue Spieler", () => {
    expect(cardChanges(seen, 7, [...players, { ...p, id: 1 }]).get(1)).toEqual({ isNew: true, ups: [] });
  });
  it("anderer Verein: nichts dreht sich", () => {
    expect(cardChanges(seen, 8, players.map((x) => ({ ...x, scoring: x.scoring + 1 }))).size).toBe(0);
  });
  it("kaputte Speicherstände gelten als leer", () => {
    for (const bad of [null, 5, "x", [], {}, { team: 7 }, { team: 7, cards: { 1: "x" } }, { team: 7, cards: { 1: [1, 2] } }, { team: 7, cards: [] }]) expect(parseSeen(bad)).toBeNull();
    expect(parseSeen(JSON.parse(JSON.stringify(seen)))).toEqual(seen);
  });
});
