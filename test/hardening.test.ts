// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright © 2026 michelix
// Absicherung gegen fremde oder kaputte Daten (Verlauf, HRF, Gegnerbewertungen, CSV).
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { archiveCsv, parseArchive, snapshotFromHrf } from "../src/core/history";
import { parseHrf, writeLineupToHrf } from "../src/core/hrf";
import { isKeeperType, type Player } from "../src/core/model";
import { duels, verdict } from "../src/core/opponent";
import type { SectorRatings } from "../src/core/rating";

const HRF = readFileSync(new URL("./fixtures/team.hrf", import.meta.url), "utf8");

describe("Verlauf aus fremder Datei", () => {
  const good = snapshotFromHrf(HRF)!;
  const archive = (w: unknown) => JSON.stringify({ format: 1, weeks: [w] });

  it("verwirft Wochen mit ungültigem Datum", () => {
    expect(parseArchive(archive({ ...good, week: '2026-12-04"><img src=x onerror=alert(1)>' })).weeks).toHaveLength(0);
    expect(parseArchive(archive({ ...good, hrfDate: 5 })).weeks).toHaveLength(0);
  });

  it("macht aus Text in Zahlenfeldern Zahlen", () => {
    const evil = "<img src=x onerror=alert(1)>";
    const w = parseArchive(archive({ ...good, season: evil, round: "7", training: { ...good.training, intensity: evil }, staff: { ...good.staff, assistants: evil, trainerLevel: null } })).weeks[0];
    expect(w.season).toBe(0);
    expect(w.round).toBe(7);
    expect(w.training.intensity).toBe(0);
    expect(w.staff.assistants).toBe(0);
    expect(w.staff.trainerLevel).toBeNull();
    expect(JSON.stringify(w)).not.toContain("onerror");
  });

  it("lässt echte Texte (Namen, Notiz) und gültige Wochen unverändert", () => {
    const w = parseArchive(archive({ ...good, note: "Training umgestellt" })).weeks[0];
    expect(w.note).toBe("Training umgestellt");
    expect(w.squad[0].name).toBe(good.squad[0].name);
    expect(w.team.leagueName).toBe(good.team.leagueName);
    expect(w.squad.length).toBe(good.squad.length);
  });
});

describe("CSV für Excel", () => {
  it("entschärft Notizen, die Excel als Formel lesen würde", () => {
    const w = { ...snapshotFromHrf(HRF)!, note: "=HYPERLINK(\"http://x\")" };
    const csv = archiveCsv([w]);
    expect(csv).toContain("'=HYPERLINK");
    expect(csv).not.toMatch(/;"?=HYPERLINK/);
  });
});

describe("Aufstellung in HRF schreiben", () => {
  const hrf = parseHrf(HRF);
  const lineup = { formation: "", positions: [], bench: {}, captainId: 0, setPiecesId: 0, tactic: 0, attitude: 0, styleOfPlay: 0 } as never;
  const count = (s: string) => (s.match(/^\[lineup\]/gim) ?? []).length;

  it("ersetzt den Abschnitt auch, wenn er am Ende steht", () => {
    const raw = HRF.replace(/\[lineup\][\s\S]*?(?=^\[)/m, "") + "\n[lineup]\nmatchid=1\n";
    const out = writeLineupToHrf({ ...hrf, raw }, lineup, 99, 1);
    expect(count(out)).toBe(1);
    expect(parseHrf(out).lineupMatchId).toBe(99);
  });
  it("findet auch [LINEUP] in Großbuchstaben", () => {
    const raw = HRF.replace("[lineup]", "[LINEUP]");
    const out = writeLineupToHrf({ ...hrf, raw }, lineup, 99, 1);
    expect(count(out)).toBe(1);
    expect(parseHrf(out).lineupMatchId).toBe(99);
  });
});

describe("Zahlen aus der HRF", () => {
  it("liest Formationserfahrung mit Komma und ohne Wert", () => {
    const raw = HRF.replace(/^(exper433)=.*$/m, "$1=4,5").replace(/^(exper451)=.*$/m, "$1=null");
    const f = parseHrf(raw).team.formationExperience;
    expect(f["433"]).toBe(4.5);
    expect(f["451"]).toBe(0);
  });
});

describe("Gegner ohne Bewertungen", () => {
  const zero = { midfield: 0, defenceLeft: 0, defenceCentral: 0, defenceRight: 0, attackLeft: 0, attackCentral: 0, attackRight: 0 } as SectorRatings;
  it("ergibt ausgeglichen statt NaN", () => {
    const d = duels(zero, zero);
    expect(d.every((x) => Number.isFinite(x.share))).toBe(true);
    const v = verdict(d);
    expect(Number.isFinite(v.edge)).toBe(true);
    expect(v.text).toBe("ausgeglichen");
  });
});

describe("Torwart-Typ überall gleich", () => {
  const p = (keeper: number, best: number) => ({ keeper, defending: best, playmaking: 1, winger: 1, scoring: 1, passing: 1 }) as Player;
  it("zählt Gleichstand als Torwart", () => {
    expect(isKeeperType(p(7, 7))).toBe(true);
    expect(isKeeperType(p(8, 7))).toBe(true);
    expect(isKeeperType(p(5, 7))).toBe(false);
  });
});
