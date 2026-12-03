// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright © 2026 michelix
// Deutsche Bezeichnungen und Spielfeld-Raster für die Oberfläche (aus main.ts).

import { Role } from "../core/model";
import { type RatingSector } from "../core/rating";

export const ROLE_DE: Record<number, string> = {
  [Role.keeper]: "TW",
  [Role.rightBack]: "RV",
  [Role.rightCentralDefender]: "IV r",
  [Role.middleCentralDefender]: "IV m",
  [Role.leftCentralDefender]: "IV l",
  [Role.leftBack]: "LV",
  [Role.rightWinger]: "RF",
  [Role.rightInnerMidfield]: "ZM r",
  [Role.centralInnerMidfield]: "ZM m",
  [Role.leftInnerMidfield]: "ZM l",
  [Role.leftWinger]: "LF",
  [Role.rightForward]: "ST r",
  [Role.centralForward]: "ST m",
  [Role.leftForward]: "ST l",
};
export const BEHAVIOUR_DE = ["", "offensiv", "defensiv", "zur Mitte", "nach außen"];
export const BENCH_DE: Record<string, string> = {
  keeper: "Torwart",
  centralDefender: "Innenverteidiger",
  wingBack: "Außenverteidiger",
  innerMidfield: "Mittelfeld",
  forward: "Sturm",
  winger: "Flügel",
  extra: "Joker",
};
export const SPECIALTY_DE = ["", "Ballzauberer", "schnell", "durchsetzungsstark", "unberechenbar", "Kopfballstark", "Balleroberer", "", "Teamplayer"];
export const SECTOR_NAME: Record<string, string> = {
  goal: "Torwart",
  back: "Außenverteidiger",
  centralDefence: "Innenverteidiger",
  wing: "Flügel",
  innerMidfield: "Mittelfeld",
  forward: "Sturm",
};

// Spielfeld-Raster: Zeile (0 = Sturm oben), Spalte (0 = links aus Sicht des eigenen Tors)
/** Spielfeld wie in HO: Torwart oben, Blick zum gegnerischen Tor nach unten, rechte Seite links */
export const GRID: Record<number, [number, number]> = {
  [Role.keeper]: [0, 2],
  [Role.rightBack]: [1, 0],
  [Role.rightCentralDefender]: [1, 1],
  [Role.middleCentralDefender]: [1, 2],
  [Role.leftCentralDefender]: [1, 3],
  [Role.leftBack]: [1, 4],
  [Role.rightWinger]: [2, 0],
  [Role.rightInnerMidfield]: [2, 1],
  [Role.centralInnerMidfield]: [2, 2],
  [Role.leftInnerMidfield]: [2, 3],
  [Role.leftWinger]: [2, 4],
  [Role.rightForward]: [3, 1],
  [Role.centralForward]: [3, 2],
  [Role.leftForward]: [3, 3],
};
/** Welche Mannschaftsteile eine Position vor allem trägt (für die Markierung auf dem Spielfeld) */
export const ROLE_SECTORS: Record<number, RatingSector[]> = {
  [Role.keeper]: ["defenceCentral"],
  [Role.rightBack]: ["defenceRight"],
  [Role.leftBack]: ["defenceLeft"],
  [Role.rightCentralDefender]: ["defenceCentral", "defenceRight"],
  [Role.middleCentralDefender]: ["defenceCentral"],
  [Role.leftCentralDefender]: ["defenceCentral", "defenceLeft"],
  [Role.rightWinger]: ["attackRight", "midfield"],
  [Role.leftWinger]: ["attackLeft", "midfield"],
  [Role.rightInnerMidfield]: ["midfield"],
  [Role.centralInnerMidfield]: ["midfield"],
  [Role.leftInnerMidfield]: ["midfield"],
  [Role.rightForward]: ["attackCentral", "attackRight"],
  [Role.centralForward]: ["attackCentral"],
  [Role.leftForward]: ["attackCentral", "attackLeft"],
};

/** Mannschaftsteile in Trainingstexten */
export const SECTOR_TRAIN_DE: Record<string, string> = {
  goal: "Torwart",
  back: "Außenverteidiger",
  centralDefence: "Innenverteidiger",
  wing: "Flügel",
  innerMidfield: "zentrales Mittelfeld",
  forward: "Sturm",
};
