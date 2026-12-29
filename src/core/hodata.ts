// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright © 2026 michelix
// Daten aus der HO-Datenbank, die TopHatt-Sync als tophatt-data.json exportiert:
// Spielplan, Tabelle, Spielerhistorie, Training, Stadion.

import { type MatchRating, parseMatchRatings } from "./opponent";
import type { Seats } from "./arena";
import type { Player, SubSkill } from "./model";
import { parseYouthDb, type YouthDbData } from "./youth";

export interface HoMatch {
  id: number;
  type: number; // 1 Liga, 2 Quali, 3 Pokal, 4/5/8/9 Freundschaft ...
  date: Date;
  homeId: number;
  homeName: string;
  awayId: number;
  awayName: string;
  homeGoals: number;
  awayGoals: number;
  finished: boolean;
  lineupSent: boolean;
  derby: boolean;
  neutral: boolean;
  weatherForecast: number;
  /** Pokalstufe laut HO: 1 = Landespokal, 2 = Herausforderer-Pokal, 3 = Goldene Ananas; 0 = kein Pokal oder unbekannt */
  cupLevel?: number;
}

export interface Fixture {
  leagueId: number;
  season: number;
  round: number;
  date: Date;
  homeId: number;
  homeName: string;
  awayId: number;
  awayName: string;
  homeGoals: number;
  awayGoals: number;
  matchId: number;
}

export interface Standing {
  teamId: number;
  name: string;
  played: number;
  won: number;
  drawn: number;
  lost: number;
  goalsFor: number;
  goalsAgainst: number;
  points: number;
  position: number;
}

export interface SkillSnapshot {
  date: Date;
  age: number;
  ageDays: number;
  keeper: number;
  defending: number;
  playmaking: number;
  winger: number;
  passing: number;
  scoring: number;
  setPieces: number;
  form: number;
  /** HOs Unterstufe der Form (aus der TSI geschätzt, nach HRF-Import 0) */
  formSub: number;
  stamina: number;
  tsi: number;
}

export interface TrainingWeek {
  date: Date;
  type: number;
  intensity: number;
  staminaShare: number;
  coachLevel: number;
  assistantsLevel: number;
  /** Herkunft laut HO: 1 = HRF-Download, 2 = von Hand geplant, 3 = von HO geschätzt */
  source: number;
}

export interface HoData {
  generated: Date;
  teamId: number;
  matches: HoMatch[];
  fixtures: Fixture[];
  currentLeague: { id: number; season: number; name: string } | null;
  /** Historie je Spieler-ID, nach Datum sortiert; Werte mit Unterstufen (z. B. 7.25) */
  history: Map<number, SkillSnapshot[]>;
  training: TrainingWeek[];
  futureTraining: TrainingWeek[];
  /** Bewertungen aus HO-Spielberichten, auch die der Gegner (Gegnercheck), neueste zuerst */
  matchRatings: MatchRating[];
  /** Aufstellungen gespielter Spiele (letzte 120 Tage, auch Gegner), neueste zuerst */
  lineupPlayers: LineupPlayer[];
  /** Spielerbilder aus HO (img/playersAvatar), als data:-URL je Spieler-ID; nur lokal */
  avatars: Map<number, string>;
  /** Transfers des eigenen Vereins aus HOs Tabelle TRANSFER, neueste zuerst; null = ältere tophatt-data.json ohne Transfers */
  transfers: HoTransfer[] | null;
  /** Jugend: Spielbewertungen, Top-3-Fähigkeiten, Scout-Urteil; null = ältere tophatt-data.json */
  youth: YouthDbData | null;
  /** Stadion: Auslastung je Heimspiel, Kapazität und Fanclub über die Zeit; null = ältere tophatt-data.json */
  arena: HoArenaData | null;
  /** Einsätze eigener Spieler mit Sternen (letztes Jahr), neueste zuerst; null = ältere tophatt-data.json */
  playerMatches: PlayerMatchRow[] | null;
  /** Ereignisse eigener Spiele (Tore, Chancen, Wechsel, Karten, Verletzungen, bester Spieler); null = ältere tophatt-data.json */
  matchEvents: MatchEventRow[] | null;
}

/** Ein Eintrag aus HOs MATCHLINEUPPLAYER für die eigene Mannschaft */
export interface PlayerMatchRow {
  matchId: number;
  matchType: number;
  playerId: number;
  /** 100–113 Position am Spielende, 19–21 ausgewechselt */
  roleId: number;
  /** Sterne (höchster Wert im Spiel), -1 = keine */
  rating: number;
  ratingEnd: number;
  /** Position beim Anpfiff, -1 = eingewechselt */
  startPosition: number;
}

/** Ein Ereignis aus HOs MATCHHIGHLIGHTS: playerId ist der Handelnde, objectId der Gegenspieler oder Mitspieler */
export interface MatchEventRow {
  matchId: number;
  index: number;
  minute: number;
  eventId: number;
  teamId: number;
  playerId: number;
  objectId: number;
}

export interface HoArenaMatch {
  id: number;
  type: number;
  date: Date;
  opponent: string;
  spectators: number;
  sold: Seats;
  neutral: boolean;
  /** Fanclubgröße zum Spiel, 0 = unbekannt */
  fanclub: number;
}

export interface HoArenaData {
  matches: HoArenaMatch[];
  capacity: { date: Date; seats: Seats }[];
  fans: { date: Date; fanclub: number }[];
}

export interface HoTransfer {
  id: number;
  date: Date;
  season: number;
  week: number;
  playerId: number;
  playerName: string;
  buyerId: number;
  buyerName: string;
  sellerId: number;
  sellerName: string;
  /** Preis in der Hattrick-Basiseinheit (wie in HO), Umrechnung mit CurrencyRate */
  price: number;
  tsi: number;
}

export interface LineupPlayer {
  matchId: number;
  teamId: number;
  playerId: number;
  roleId: number;
  name: string;
  date: Date;
}

type Row = Record<string, unknown>;
const n = (v: unknown, d = 0) => (typeof v === "number" && Number.isFinite(v) ? v : d);
const s = (v: unknown) => (typeof v === "string" ? v : "");
const b = (v: unknown) => v === true;
/** HO speichert Zeiten ohne Zeitzone in der lokalen Zeit des Nutzers */
export const parseHoDate = (v: unknown): Date => new Date(s(v).replace(" ", "T"));

export function parseHoData(json: string): HoData {
  const raw = JSON.parse(json) as Record<string, Row[] | unknown>;
  const rows = (k: string) => (Array.isArray(raw[k]) ? (raw[k] as Row[]) : []);
  const basics = rows("basics")[0] ?? {};
  const teamId = n(basics.teamid);

  const matches: HoMatch[] = rows("matches").map((r) => ({
    id: n(r.matchid),
    type: n(r.matchtyp),
    date: parseHoDate(r.matchdate),
    homeId: n(r.heimid),
    homeName: s(r.heimname),
    awayId: n(r.gastid),
    awayName: s(r.gastname),
    homeGoals: n(r.heimtore, -1),
    awayGoals: n(r.gasttore, -1),
    finished: n(r.status) === 1,
    lineupSent: b(r.aufstellung),
    derby: b(r.isderby),
    neutral: b(r.isneutral),
    weatherForecast: n(r.weatherforecast, -1),
    cupLevel: n(r.cuplevel),
  }));

  const fixtures: Fixture[] = rows("fixtures").map((r) => ({
    leagueId: n(r.ligaid),
    season: n(r.saison),
    round: n(r.spieltag),
    date: parseHoDate(r.datum),
    homeId: n(r.heimid),
    homeName: s(r.heimname),
    awayId: n(r.gastid),
    awayName: s(r.gastname),
    homeGoals: n(r.heimtore, -1),
    awayGoals: n(r.gasttore, -1),
    matchId: n(r.matchid),
  }));

  const leagues = rows("leagues").map((r) => ({ id: n(r.ligaid), season: n(r.saison), name: s(r.liganame) }));
  const currentSeason = n(basics.saison) || Math.max(0, ...leagues.map((l) => l.season));
  const currentLeague = leagues.find((l) => l.season === currentSeason) ?? leagues.sort((a, z) => z.season - a.season)[0] ?? null;

  const history = new Map<number, SkillSnapshot[]>();
  for (const r of rows("players")) {
    const id = n(r.spielerid);
    const sub = (k: string) => Math.min(0.99, Math.max(0, n(r["sub" + k])));
    const snap: SkillSnapshot = {
      date: parseHoDate(r.datum),
      age: n(r.age),
      ageDays: n(r.agedays),
      keeper: n(r.torwart) + sub("torwart"),
      defending: n(r.verteidigung) + sub("verteidigung"),
      playmaking: n(r.spielaufbau) + sub("spielaufbau"),
      winger: n(r.fluegel) + sub("fluegel"),
      passing: n(r.passpiel) + sub("passpiel"),
      scoring: n(r.torschuss) + sub("torschuss"),
      setPieces: n(r.standards) + sub("standards"),
      form: n(r.form),
      formSub: sub("form"),
      stamina: n(r.kondition),
      tsi: n(r.marktwert),
    };
    const list = history.get(id) ?? [];
    list.push(snap);
    history.set(id, list);
  }
  for (const list of history.values()) list.sort((a, z) => a.date.getTime() - z.date.getTime());

  const training = (k: string): TrainingWeek[] =>
    rows(k)
      .map((r) => ({
        date: parseHoDate(r.training_date),
        type: n(r.training_type, -1),
        intensity: n(r.training_intensity),
        staminaShare: n(r.stamina_share),
        coachLevel: n(r.coach_level),
        assistantsLevel: n(r.training_assistants_level),
        source: n(r.source, 1),
      }))
      .sort((a, z) => a.date.getTime() - z.date.getTime());

  return {
    generated: parseHoDate(raw.generated),
    teamId,
    matches,
    fixtures,
    currentLeague,
    history,
    training: training("training"),
    futureTraining: training("futureTraining"),
    matchRatings: parseMatchRatings(rows("matchRatings")),
    lineupPlayers: rows("lineupPlayers")
      .map((r) => ({
        matchId: n(r.matchid),
        teamId: n(r.teamid),
        playerId: n(r.spielerid),
        roleId: n(r.roleid),
        name: [s(r.vname), s(r.name)].filter(Boolean).join(" "),
        date: parseHoDate(r.spieldatum),
      }))
      .sort((a, z) => z.date.getTime() - a.date.getTime()),
    avatars: new Map(
      rows("avatars")
        .filter((r) => n(r.spielerid) > 0 && typeof r.png === "string" && /^[A-Za-z0-9+/=]+$/.test(r.png as string))
        .map((r) => [n(r.spielerid), `data:image/png;base64,${r.png as string}`]),
    ),
    transfers: Array.isArray(raw.transfers)
      ? rows("transfers")
          .map((r) => ({
            id: n(r.transferid),
            date: parseHoDate(r.date),
            season: n(r.season),
            week: n(r.week),
            playerId: n(r.playerid),
            playerName: s(r.playername),
            buyerId: n(r.buyerid),
            buyerName: s(r.buyername),
            sellerId: n(r.sellerid),
            sellerName: s(r.sellername),
            price: n(r.price),
            tsi: n(r.tsi),
          }))
          .sort((a, z) => z.date.getTime() - a.date.getTime())
      : null,
    youth: parseYouthDb(raw),
    arena: parseArenaDb(raw),
    playerMatches: Array.isArray(raw.playerMatches)
      ? rows("playerMatches").map((r) => ({
          matchId: n(r.matchid),
          matchType: n(r.matchtyp),
          playerId: n(r.spielerid),
          roleId: n(r.roleid),
          rating: n(r.rating, -1),
          ratingEnd: n(r.ratingstarsendofmatch, -1),
          startPosition: n(r.startposition, -1),
        }))
      : null,
    matchEvents: Array.isArray(raw.matchEvents)
      ? rows("matchEvents")
          .map((r) => ({
            matchId: n(r.matchid),
            index: n(r.event_index),
            minute: n(r.minute),
            eventId: n(r.match_event_id),
            teamId: n(r.teamid),
            playerId: n(r.spielerid),
            objectId: n(r.gehilfeid),
          }))
          .sort((a, z) => a.matchId - z.matchId || a.index - z.index)
      : null,
  };
}

export const isOwn = (m: { homeId: number; awayId: number }, teamId: number) => m.homeId === teamId || m.awayId === teamId;

const HOUR_MS = 3600_000;
/** Ein Spiel gilt noch bis so lange nach Anpfiff als kommend (es läuft vielleicht gerade). */
const MATCH_RUNNING_MS = 2 * HOUR_MS;
/** HO-Spielerstand und HRF gelten als derselbe Stand, wenn sie höchstens so weit auseinanderliegen. */
const SAME_DOWNLOAD_MS = 6 * HOUR_MS;

/** Kommende eigene Spiele (Liga und Pokal zuerst relevant), nach Datum */
export function upcomingMatches(d: HoData, now = new Date()): HoMatch[] {
  return d.matches.filter((m) => isOwn(m, d.teamId) && !m.finished && m.date.getTime() > now.getTime() - MATCH_RUNNING_MS).sort((a, z) => a.date.getTime() - z.date.getTime());
}

/** Nächstes eigenes Spiel der ersten Mannschaft: Liga, Relegation, Pokal oder Freundschaftsspiel (ohne Turniere und Duelle) */
export const nextOwnMatch = (d: HoData | null, now = new Date()): HoMatch | null => (d && upcomingMatches(d, now).find((m) => m.type in MATCH_TYPE_DE)) ?? null;

export function recentMatches(d: HoData, count = 5): HoMatch[] {
  return d.matches
    .filter((m) => isOwn(m, d.teamId) && m.finished)
    .sort((a, z) => z.date.getTime() - a.date.getTime())
    .slice(0, count);
}

/** Tabelle aus den gespielten Paarungen der aktuellen Liga */
export function standings(d: HoData): Standing[] {
  if (!d.currentLeague) return [];
  const lg = d.currentLeague;
  const fx = d.fixtures.filter((f) => f.leagueId === lg.id && f.season === lg.season);
  const table = new Map<number, Standing>();
  const row = (id: number, name: string) => {
    let r = table.get(id);
    if (!r) table.set(id, (r = { teamId: id, name, played: 0, won: 0, drawn: 0, lost: 0, goalsFor: 0, goalsAgainst: 0, points: 0, position: 0 }));
    return r;
  };
  for (const f of fx) {
    const h = row(f.homeId, f.homeName);
    const a = row(f.awayId, f.awayName);
    if (f.homeGoals < 0 || f.awayGoals < 0) continue;
    h.played++;
    a.played++;
    h.goalsFor += f.homeGoals;
    h.goalsAgainst += f.awayGoals;
    a.goalsFor += f.awayGoals;
    a.goalsAgainst += f.homeGoals;
    if (f.homeGoals > f.awayGoals) {
      h.won++;
      a.lost++;
      h.points += 3;
    } else if (f.homeGoals < f.awayGoals) {
      a.won++;
      h.lost++;
      a.points += 3;
    } else {
      h.drawn++;
      a.drawn++;
      h.points++;
      a.points++;
    }
  }
  const list = [...table.values()].sort(
    (x, y) => y.points - x.points || y.goalsFor - y.goalsAgainst - (x.goalsFor - x.goalsAgainst) || y.goalsFor - x.goalsFor || x.name.localeCompare(y.name),
  );
  list.forEach((r, i) => (r.position = i + 1));
  return list;
}

/** Spieltag eines Spiels in der aktuellen Liga (0, wenn unbekannt) */
export function roundOf(d: HoData, matchId: number): number {
  return d.fixtures.find((f) => f.matchId === matchId)?.round ?? 0;
}

export const MATCH_TYPE_DE: Record<number, string> = {
  1: "Ligaspiel",
  2: "Relegation",
  3: "Pokalspiel",
  4: "Freundschaftsspiel",
  5: "Freundschaftsspiel",
  8: "Freundschaftsspiel",
  9: "Freundschaftsspiel",
};

export const isFriendly = (m: { type: number } | null | undefined) => !!m && [4, 5, 8, 9].includes(m.type);

export const WEATHER_DE: Record<number, string> = { 0: "Regen", 1: "bewölkt", 2: "heiter", 3: "Sonne" };

/** Spieler eines Teams aus seinen letzten Aufstellungen (für die Manndeckung), häufigste zuerst */
export function teamPlayers(d: HoData, teamId: number): { id: number; name: string; roles: number[]; games: number }[] {
  const by = new Map<number, { id: number; name: string; roles: number[]; games: number }>();
  for (const l of d.lineupPlayers) {
    if (l.teamId !== teamId || !l.playerId) continue;
    let e = by.get(l.playerId);
    if (!e) by.set(l.playerId, (e = { id: l.playerId, name: l.name, roles: [], games: 0 }));
    e.games++;
    e.roles.push(l.roleId);
  }
  return [...by.values()].sort((a, b) => b.games - a.games || a.name.localeCompare(b.name));
}

/**
 * Unterstufen aus HO auf die Spieler der HRF übertragen (Form und Fähigkeiten), damit die Bewertungen
 * mit denselben Werten rechnen wie HO. Genommen wird HOs Stand zur selben Datei (Datum ± 6 Stunden);
 * ohne passenden Stand bleibt alles, wie es ist. Liefert die Zahl der übernommenen Spieler.
 */
export function applyHoSubskills(players: Player[], ho: HoData | null, hrfDate: string): number {
  if (!ho || !hrfDate) return 0;
  const at = parseHoDate(hrfDate).getTime();
  if (!Number.isFinite(at)) return 0;
  const keys: SubSkill[] = ["keeper", "defending", "playmaking", "passing", "winger", "scoring", "setPieces"];
  let n = 0;
  for (const p of players) {
    const list = ho.history.get(p.id);
    if (!list?.length) continue;
    const snap = list.reduce((a, b) => (Math.abs(b.date.getTime() - at) < Math.abs(a.date.getTime() - at) ? b : a));
    if (Math.abs(snap.date.getTime() - at) > SAME_DOWNLOAD_MS) continue;
    const subs: Partial<Record<SubSkill, number>> = {};
    for (const k of keys) {
      const whole = Math.floor(snap[k]);
      // Nur wenn HO dieselbe Stufe kennt; sonst wäre die Unterstufe veraltet
      if (whole === p[k] && snap[k] > whole) subs[k] = snap[k] - whole;
    }
    p.subs = subs;
    // 0 heißt „nicht berechnet“: So speichert HO alle Spieler, wenn man die Aufstellung aus TopHatt importiert, um sie zu
    // senden. Dann gilt der letzte Wert aus einem normalen Download, sonst bleibt die Schätzung.
    if (snap.formSub > 0) {
      if (snap.form === p.form) p.formSub = snap.formSub;
    } else {
      const known = list.filter((x) => x.formSub > 0 && x.date.getTime() <= snap.date.getTime());
      if (known.length) p.formSub = known.reduce((a, b) => (b.date.getTime() >= a.date.getTime() ? b : a)).formSub;
    }
    n++;
  }
  return n;
}

/** Stadion-Abschnitte des Exporters; null, wenn die Datei sie noch nicht kennt. */
function parseArenaDb(raw: Record<string, unknown>): HoArenaData | null {
  if (!Array.isArray(raw.arenaMatches)) return null;
  const rows = (k: string) => (Array.isArray(raw[k]) ? (raw[k] as Row[]) : []);
  const byDate = <T extends { date: Date }>(a: T, z: T) => a.date.getTime() - z.date.getTime();
  return {
    matches: rows("arenaMatches")
      .map((r) => ({
        id: n(r.matchid),
        type: n(r.matchtyp),
        date: parseHoDate(r.spieldatum),
        opponent: s(r.gastname),
        spectators: n(r.zuschauer),
        sold: { terraces: n(r.soldterraces), basic: n(r.soldbasic), roof: n(r.soldroof), vip: n(r.soldvip) },
        neutral: b(r.isneutral),
        fanclub: n(r.fanclubsize),
      }))
      .sort(byDate),
    capacity: rows("arenaHistory")
      .map((r) => ({ date: parseHoDate(r.datum), seats: { terraces: n(r.anzsteh), basic: n(r.anzsitz), roof: n(r.anzdach), vip: n(r.anzlogen) } }))
      .sort(byDate),
    fans: rows("fanHistory")
      .map((r) => ({ date: parseHoDate(r.datum), fanclub: n(r.fans) }))
      .sort(byDate),
  };
}
