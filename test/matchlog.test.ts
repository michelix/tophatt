// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright © 2026 michelix
import { describe, expect, it } from "vitest";
import { parseHoData } from "../src/core/hodata";
import { playerMatchLog, summarizeMatchLog } from "../src/core/matchlog";
import { parseHrf } from "../src/core/hrf";

const OWN = 10;
const OPP = 20;
const KEEPER = 1;
const FW = 2;
const MID = 3;
const SUB = 4;
const OPP_KEEPER = 99;

function data(extra: Record<string, unknown> = {}) {
  return JSON.stringify({
    format: 1,
    generated: "2026-12-09T20:00:00",
    basics: [{ teamid: OWN, saison: 96 }],
    matches: [
      { matchid: 500, matchtyp: 1, matchdate: "2026-12-05 18:15:00", heimid: OWN, heimname: "Wir", gastid: OPP, gastname: "Die", heimtore: 2, gasttore: 1, status: 1 },
      { matchid: 501, matchtyp: 4, matchdate: "2026-12-08 18:00:00", heimid: OPP, heimname: "Die", gastid: OWN, gastname: "Wir", heimtore: 0, gasttore: 0, status: 1 },
    ],
    playerMatches: [
      // Spiel 500: Torwart, Stürmer (ausgewechselt in der 70.), Mittelfeld, Einwechselspieler
      { matchid: 500, matchtyp: 1, spielerid: KEEPER, roleid: 100, rating: 3, ratingstarsendofmatch: 3, startposition: 100 },
      { matchid: 500, matchtyp: 1, spielerid: FW, roleid: 19, rating: 4.5, ratingstarsendofmatch: 4, startposition: 112 },
      { matchid: 500, matchtyp: 1, spielerid: MID, roleid: 108, rating: 3.5, ratingstarsendofmatch: 3.5, startposition: 108 },
      { matchid: 500, matchtyp: 1, spielerid: SUB, roleid: 112, rating: 2.5, ratingstarsendofmatch: 2.5, startposition: -1 },
      // Spiel 501: Stürmer spielt durch
      { matchid: 501, matchtyp: 4, spielerid: FW, roleid: 112, rating: 3, ratingstarsendofmatch: 3, startposition: 112 },
    ],
    matchEvents: [
      { matchid: 500, event_index: 1, minute: 12, match_event_id: 121, teamid: OWN, spielerid: FW, gehilfeid: OPP_KEEPER },
      { matchid: 500, event_index: 2, minute: 30, match_event_id: 138, teamid: OWN, spielerid: FW, gehilfeid: MID },
      { matchid: 500, event_index: 3, minute: 40, match_event_id: 241, teamid: OPP, spielerid: 77, gehilfeid: KEEPER },
      { matchid: 500, event_index: 4, minute: 50, match_event_id: 251, teamid: OPP, spielerid: 77, gehilfeid: KEEPER },
      { matchid: 500, event_index: 5, minute: 60, match_event_id: 153, teamid: OPP, spielerid: 77, gehilfeid: KEEPER },
      { matchid: 500, event_index: 6, minute: 65, match_event_id: 510, teamid: OWN, spielerid: MID, gehilfeid: 0 },
      { matchid: 500, event_index: 7, minute: 70, match_event_id: 352, teamid: OWN, spielerid: FW, gehilfeid: SUB },
      { matchid: 500, event_index: 8, minute: 80, match_event_id: 231, teamid: OWN, spielerid: SUB, gehilfeid: OPP_KEEPER },
      { matchid: 500, event_index: 9, minute: 91, match_event_id: 41, teamid: OWN, spielerid: FW, gehilfeid: 0 },
    ],
    ...extra,
  });
}

describe("Letzte Spiele eines Spielers", () => {
  const ho = parseHoData(data());

  it("Stürmer: Tore, Auswechslung, bester Spieler, neuestes Spiel zuerst", () => {
    const log = playerMatchLog(ho, FW)!;
    expect(log.map((e) => e.matchId)).toEqual([501, 500]);
    const m = log[1];
    expect(m).toMatchObject({ opponent: "Die", home: true, goalsFor: 2, goalsAgainst: 1, position: 112, rating: 4.5, ratingEnd: 4, subOut: 70, minutes: 70, best: true });
    expect(m.goals).toEqual([12, 30]);
    expect(log[0]).toMatchObject({ opponent: "Die", home: false, minutes: 90, goals: [] });
  });

  it("Vorlage nur, wenn ein Mitspieler im Tor-Ereignis steht", () => {
    expect(playerMatchLog(ho, MID)![0]).toMatchObject({ assists: [30], yellow: 1, minutes: 90 });
  });

  it("Torwart: gehaltene Schüsse und Gegentore", () => {
    const k = playerMatchLog(ho, KEEPER)![0];
    expect(k).toMatchObject({ keeper: true, saves: 2, conceded: 1 });
    expect(summarizeMatchLog([k])).toMatchObject({ games: 1, saves: 2, conceded: 1, keeperGames: 1 });
  });

  it("Einwechselspieler: Minuten ab der Einwechslung, vergebene Chance", () => {
    expect(playerMatchLog(ho, SUB)![0]).toMatchObject({ subIn: 70, minutes: 20, missed: 1 });
  });

  it("Zusammenfassung: Schnitt der Sterne, Tore, bester Spieler", () => {
    expect(summarizeMatchLog(playerMatchLog(ho, FW)!)).toMatchObject({ games: 2, avgRating: 3.75, goals: 2, best: 1 });
  });

  it("ältere tophatt-data.json ohne die neuen Abschnitte: null statt leerer Liste", () => {
    const old = JSON.parse(data());
    delete old.playerMatches;
    delete old.matchEvents;
    expect(playerMatchLog(parseHoData(JSON.stringify(old)), FW)).toBeNull();
    expect(playerMatchLog(null, FW)).toBeNull();
    expect(playerMatchLog(ho, 12345)).toEqual([]);
  });
});

describe("Torstatistik aus der HRF", () => {
  it("liest Saison-, Vereins- und Karrieretore", () => {
    const hrf = parseHrf(
      ["[basics]", "teamID=10", "[team]", "[player7]", "name=A B", "gev=12", "gtl=3", "gtc=1", "gtt=2", "hat=1", "GoalsCurrentTeam=5", "MatchesCurrentTeam=20"].join("\n"),
    );
    expect(hrf.players.find((p) => p.id === 7)?.goals).toEqual({ league: 3, cup: 1, friendly: 2, career: 12, hattricks: 1, team: 5, matchesTeam: 20 });
  });
});
