// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright © 2026 michelix
// TopHatt-Oberfläche: eine einzige HTML-Seite, läuft offline im Browser. Keine Daten verlassen den Rechner.

import { DATA_FILE, type DirHandle, allExports, type ExportKind, askPermission, chooseFolder, exportKind, exportName, fileByName, folderApiAvailable, hasPermission, newestFile, storedFolder } from "./folder";
import { writeLineupToHrf } from "../core/hrf";
import { serverFolder, serverInfo, watchServer } from "./server";
import { type Dataset, type MatchKey, keepEditsOnReload, readDataset, retainPositions } from "./dataset";
import { initHistory, importFile as importHistory, recordHrf, renderHistory, syncFolder as syncHistoryFolder } from "./history-view";
import { Location, Role, styleRange, type Hrf, type Lineup, type MatchSettings, type Player } from "../core/model";
import { HATSTATS_OBJECTIVE, formationLabel, optimizeLineup } from "../core/optimizer";
import { type SectorRatings, lineupSector, playerPositionRating, ratingLabel } from "../core/rating";
import { TRAININGS, type TrainingWindow, type WeekMinutes, planningWindow, planFriendly, playedThisWeek, positionShort, trainingPriority, trainingWindow, weekFactor } from "../core/training";
import { type SquadTier, type WeekRow, type WeekSlots, TIER_NAME, plannedGames, weekRows, weekSlots } from "../core/trainingweek";
import { type HoData, type HoMatch, MATCH_TYPE_DE, WEATHER_DE, applyHoSubskills, parseHoData, isFriendly, nextOwnMatch, roundOf, standings, upcomingMatches } from "../core/hodata";
import { DEV_SKILL_DE, type DevSkill, type TrainingSetup, outlookFor, project } from "../core/development";
import { oddsVerdict, opponentProfile } from "../core/opponent";
import { evaluateSettings, planMatch, type MatchPlan } from "../core/matchplan";
import { GROUPS, GROUP_DE, groupValue } from "../core/squad";
import { formationCode, lineupProblems } from "../core/editor";
import { type BenchSlot, type FieldPosition } from "../core/model";
import { renderTransfers } from "./transfers-view";
import { renderFinance } from "./finance-view";
import { clearOpponentView, initOpponentView, renderOpponentView } from "./opponent-view";
import { renderArena } from "./arena-view";
import { renderLeagueCheck } from "./league-view";
import { parseArena } from "../core/arena";
import { initTrainerPage, renderTrainerPage } from "./trainer";
import { matchLogSection } from "./matchlog-view";
import { levelName, maxTrainerLevelForExperience, weeksInClub } from "../core/staff";
import { playerTraits } from "../core/traits";
import { renderProgress } from "./progress-view";
import { renderYouth } from "./youth-view";
import { hoYouthTraining, parseYouth } from "../core/youth";
import { seasonProgress } from "../core/progress";
import { initOrdersPage, loadOrders, ordersBlocking, ordersSummary, withOrders } from "./orders-view";
import { teamPlayers } from "../core/hodata";
import { ROLE_DE as PLAN_ROLE_DE, TALENT_MAX_AGE, tiersFromPlan } from "../core/squadplan";
import { type PlanFilter, coachHint, talentHint, talentWhy, planViewHtml } from "./plan-view";
import { type Stars, suggestStars } from "../core/trainees";
import { clickStar, coachStaff, dismissCoach, hasOwnStars, isOwnCoach, plannedCoach, resetOwnStars, restoreOwnStars, ownStars, setSuggestedStars, starHtml, starMap, starsOf, suggestedCoach, toggleOwnCoach } from "./stars";
import { avatarHtml, cutoutAvatars } from "./avatar";
import { SETTLED_EXPERIENCE } from "../core/portfolio";
import { loc } from "../core/locale";
import { LANGS, currentLang, setLang, startI18n, translateText, type Lang } from "./i18n";
import { BUILD, buildLabel } from "./build-info";
import { esc, ratingHtml, statusChip } from "./html";
import { $, fmtDate, fmtDateTime, fmtShort, type State, state, bruisedOk, myLineup, playersById, teamState, toast, trainingShare, startSkills, app, deNum, skillName } from "./app-state";
import { ROLE_DE, BENCH_DE, SPECIALTY_DE, SECTOR_NAME } from "./labels";
import { renderDevelopment, renderDevChart } from "./development-view";
import { initGroups, renderGroups } from "./groups-view";
import { forgottenNames, saveOwnSquads, squadTiers, suggestedTiers, tierOf, tierBadge, weekMatches, secondLineup, renderTrainingWeek, initTrainingWeek, set_tierCache } from "./trainingweek-view";
import { bestPerFormation, formationsHrf, scheduleFormations, formationPlans, formationPositions, manualEval, editPitch, kickoffAnimation, drawFlow, renderExplain, planOpponent, protectedStarters, sharedSlots, styleNoteFor, renderLineup, removeRole, initWeakness, set_formationsHrf } from "./lineup-editor";
import { updateAnalysis, refreshSquadPlan, renderWeakness } from "./analysis-view";
import { shirtNo, initEditor } from "./lineup-inspect";
import { onStorageError, readJson, readText, writeJson, writeText } from "./storage";
import { GROUNDS_VIEW } from "../core/clubgrounds";
import { type StepState, type WeekStep, weekSteps } from "../core/weekplan";
import { initSkin, isGame } from "./skin";
import { LED_THEM, LED_US } from "./led";
import { LED_GREEN, LED_RED, LED_WHITE, initBoards, setBoard, showBoard } from "./boards";
import { renderCards } from "./game-cards";
import { initGame, renderGame, renderGrounds, renderRoomBar, renderStage } from "./game-view";


// --- Daten laden ---------------------------------------------------------------

const matchKeyOf = (hrf: Hrf | null, match: HoMatch | null): MatchKey | null => (hrf ? { teamId: hrf.team.teamId, matchId: match?.id ?? 0 } : null);

/**
 * Fertig eingelesenen Datenstand übernehmen. Mit keepEdits (Neuladen desselben Ordners) bleibt die eigene
 * Aufstellung samt Kapitän, Standards und Bank erhalten, solange Team und nächstes Spiel gleich sind.
 */
async function applyDataset(d: Dataset, keepEdits: boolean) {
  if (d.ho) await cutoutAvatars(d.ho.avatars);
  const prev = matchKeyOf(state.hrf, state.match);
  const keep = keepEdits && keepEditsOnReload(prev, matchKeyOf(d.hrf, nextOwnMatch(d.ho))!);
  state.hrf = d.hrf;
  state.hrfName = d.name;
  state.hrfTime = d.time;
  state.finance = d.finance;
  state.financeWeeks = d.financeWeeks;
  state.ho = d.ho;
  recordHrf(d.text);
  afterLoad(!keep);
}

async function loadFiles(files: File[]) {
  $("#error").textContent = "";
  try {
    const hrfs = files.filter((f) => f.name.toLowerCase().endsWith(".hrf")).sort((a, b) => b.lastModified - a.lastModified);
    const isHistory = (f: File) => /verlauf/i.test(f.name);
    for (const f of files) if (f.name.toLowerCase().endsWith(".json") && isHistory(f)) await importHistory(f);
    const json = files.find((f) => f.name.toLowerCase().endsWith(".json") && !isHistory(f)) ?? null;
    if (hrfs[0]) return await applyDataset(await readDataset(hrfs[0], hrfs.length > 1 ? hrfs : [], json), false);
    if (json) {
      const ho = parseHoData(await json.text());
      await cutoutAvatars(ho.avatars);
      state.ho = ho;
    }
    afterLoad(true);
  } catch (e) {
    $("#error").textContent = (e as Error).message;
  }
}

/** Datenordner laden. keepEdits: Neuladen desselben Ordners (Aktualisieren, neue Daten vom Server). */
async function loadFromFolder(h: DirHandle, keepEdits = false) {
  const hrf = await newestFile(h);
  if (!hrf) {
    $("#folderStatus").textContent = `Im Ordner „${h.name}“ liegt keine .hrf-Datei aus HO.`;
    $("#emptyStatus").textContent = $("#folderStatus").textContent;
    return;
  }
  const data = await fileByName(h, DATA_FILE);
  await applyDataset(await readDataset(hrf, await allExports(h), data), keepEdits);
  $("#folderStatus").textContent = `Verbunden mit „${h.name}“. Geladen: ${hrf.name}${data ? ` und ${DATA_FILE}` : ""}.`;
  void syncHistoryFolder(h);
}

async function refresh() {
  const btn = $("#refresh");
  if (!state.folder) {
    openSettings();
    return;
  }
  btn.classList.add("spin");
  try {
    if (!(await hasPermission(state.folder)) && !(await askPermission(state.folder))) {
      toast("Zugriff auf den Ordner wurde nicht erlaubt.");
      return;
    }
    const before = `${state.hrfName}|${state.hrfTime}|${state.ho?.generated.getTime()}`;
    await loadFromFolder(state.folder, true);
    const after = `${state.hrfName}|${state.hrfTime}|${state.ho?.generated.getTime()}`;
    toast(before === after ? "Keine neueren Daten gefunden." : "Daten aktualisiert.");
  } catch (e) {
    $("#error").textContent = (e as Error).message;
  } finally {
    btn.classList.remove("spin");
  }
}

/** Nach dem Laden: nächstes Spiel bestimmen und die Spieleinstellungen daraus übernehmen */
function afterLoad(resetMatch: boolean) {
  const hrf = state.hrf;
  if (!hrf) return;
  // Form- und Fähigkeits-Unterstufen wie in HO, damit HatStats und Bewertungen mit HO übereinstimmen
  applyHoSubskills(hrf.players, state.ho, hrf.team.hrfDate);
  applyStyleRange(hrf);
  if (!resetMatch) {
    // gleiches Spiel: eigene Aufstellung behalten, nur Spieler entfernen, die nicht mehr im Kader sind
    state.match = nextOwnMatch(state.ho) ?? state.match;
    state.manual = retainPositions(state.manual, new Set(hrf.players.map((p) => p.id)));
  } else {
    state.manualEdited = false;
    state.autoOpp = true;
    // neues Spiel: Optionen zurück auf Standard (alle Spieler, gegen den Gegner, Formation automatisch)
    state.pool = "all";
    state.trainPref = false;
    state.vsOpp = true;
    state.formationLocked = false;
    state.formation = "";
    state.fit = null;
    state.choices = {};
    state.match = nextOwnMatch(state.ho);
    const m = state.match;
    const teamId = hrf.team.teamId;
    if (m) {
      const loc = m.neutral ? Location.neutral : m.homeId === teamId ? Location.home : m.derby ? Location.awayDerby : Location.away;
      const sel = $<HTMLSelectElement>("#location");
      sel.value = String(loc === Location.neutral ? Location.away : loc);
      $<HTMLInputElement>("#matchId").value = String(m.id);
      $<HTMLSelectElement>("#matchType").value = m.type === 3 ? "3" : isFriendly(m) ? "4" : "1";
    } else {
      $<HTMLInputElement>("#matchId").value = hrf.lineupMatchId ? String(hrf.lineupMatchId) : "";
      if ([1, 3, 4].includes(hrf.lineupMatchType)) $<HTMLSelectElement>("#matchType").value = String(hrf.lineupMatchType);
    }
  }
  compute();
}

const ALL_STYLES: [number, string][] = [
  [-10, "Defensiv"],
  [-5, "Eher defensiv"],
  [0, "Ausgewogen"],
  [5, "Eher offensiv"],
  [10, "Offensiv"],
];

/** nur Ausrichtungen anbieten, die Trainer und Taktik-Assistenten erlauben (wie HO) */
function applyStyleRange(hrf: Hrf) {
  const [lo, hi] = styleRange(hrf.team);
  const sel = $<HTMLSelectElement>("#style");
  const old = Number(sel.value);
  const allowed = ALL_STYLES.filter(([v]) => v >= lo && v <= hi);
  if (!allowed.length) allowed.push([0, "Ausgewogen"]);
  sel.innerHTML = allowed.map(([v, t]) => `<option value="${v}">${t}</option>`).join("");
  sel.value = String(allowed.some(([v]) => v === old) ? old : allowed.reduce((a, b) => (Math.abs(b[0]) < Math.abs(a[0]) ? b : a))[0]);
  sel.disabled = allowed.length === 1;
  const coach = hrf.team.trainerType === 2 ? "ausgeglichener Trainer" : hrf.team.trainerType === 0 ? "defensiver Trainer" : hrf.team.trainerType === 1 ? "offensiver Trainer" : "";
  sel.title = allowed.length === 1 ? `Nur ${allowed[0][1]} möglich: ${coach}, Taktik-Assistenten Stufe ${hrf.team.tacticalAssistants}` : "";
  const hint = document.querySelector<HTMLElement>("#styleHint");
  if (hint) hint.textContent = lo === -10 && hi === 10 ? "" : styleNoteFor(hrf.team);
}

// --- Berechnung -----------------------------------------------------------------

function readSettings() {
  state.settings = {
    location: Number($<HTMLSelectElement>("#location").value) as MatchSettings["location"],
    tactic: Number($<HTMLSelectElement>("#tactic").value) as MatchSettings["tactic"],
    attitude: Number($<HTMLSelectElement>("#attitude").value) as MatchSettings["attitude"],
    styleOfPlay: Number($<HTMLSelectElement>("#style").value),
    teamSpiritSubIndex: 2,
  };
}

/**
 * Training für die Prognose. Maßgeblich ist das aktuelle Training aus dem HO-Download (HRF). Ein Wochenplan
 * aus HO zählt nur, wenn er dort von Hand eingetragen wurde; die von HO geschätzten Wochen bleiben auf dem
 * Stand, an dem sie angelegt wurden, und würden ein umgestelltes Training überdecken.
 */
function trainingSetup(): TrainingSetup {
  const hrf = state.hrf!;
  const ho = state.ho;
  const manual = ho?.futureTraining.find((t) => t.type >= 0 && t.source === 2);
  const measured = [...(ho?.training ?? [])].reverse().find((t) => t.type >= 0 && t.source === 1 && t.coachLevel > 0);
  return {
    type: manual?.type ?? hrf.team.trainingType,
    intensity: manual?.intensity || hrf.team.trainingLevel || 100,
    staminaShare: manual?.staminaShare ?? hrf.team.staminaTrainingPart ?? 15,
    coachLevel: measured?.coachLevel || 6,
    assistantsLevel: hrf.team.assistantsLevel >= 0 ? hrf.team.assistantsLevel : (measured?.assistantsLevel ?? 0),
  };
}

function compute() {
  const hrf = state.hrf;
  if (!hrf) return render();
  readSettings();
  const team = teamState();
  try {
    state.league = optimizeLineup(hrf.players, state.settings, team, {
      minFormationExperience: Number($<HTMLSelectElement>("#minExp").value),
      formationExperience: hrf.team.formationExperience,
      objective: HATSTATS_OBJECTIVE,
      allowBruised: $<HTMLInputElement>("#bruised").checked,
      tryBehaviours: $<HTMLInputElement>("#behaviours").checked,
    });
    // alte Formationen bis zur Neuberechnung stehen lassen (sonst verschwinden die Kacheln kurz), außer bei neuen Daten
    const fresh = state.formation ? bestPerFormation([state.formation]) : [];
    const keep = formationsHrf === hrf ? state.formations.filter((f) => !fresh.some((x) => x.code === f.code)) : [];
    set_formationsHrf(hrf);
    state.formations = [...keep, ...fresh];
    scheduleFormations();
    if (!state.manualEdited) state.manual = formationPositions();
    state.week = trainingWeekNow();
    state.setup = trainingSetup();
    refreshFriendly();
    state.outlooks = new Map(hrf.players.map((p) => [p.id, outlookFor(p, startSkills(p), state.setup!, trainingShare(p.id))]));
    const projections = new Map(hrf.players.map((p) => [p.id, project(startSkills(p), p.age, p.ageDays, state.setup!, trainingShare(p.id), 32)]));
    state.projection = (p) => projections.get(p.id)!;
    const trained = new Map(hrf.players.filter((p) => p.age <= TALENT_MAX_AGE).map((p) => [p.id, project(startSkills(p), p.age, p.ageDays, state.setup!, 1, 32)]));
    state.projectionTrained = (p) => trained.get(p.id) ?? projections.get(p.id)!;
    updateAnalysis();
    const m = state.match;
    state.opponent = m && state.ho ? opponentProfile(state.ho.matchRatings, m.homeId === hrf.team.teamId ? m.awayId : m.homeId) : null;
    loadOrders(m?.id || hrf.lineupMatchId);
    $("#error").textContent = "";
  } catch (e) {
    $("#error").textContent = (e as Error).message;
  }
  render();
}

/**
 * Trainingswoche des nächsten Spiels (Termine aus HO) und die darin schon gespielten Minuten laut HRF.
 * Nach dem zweiten Spiel der Woche liegt das nächste Spiel hinter dem Trainingsupdate: Dann gilt schon die
 * neue Woche, in der noch niemand gespielt hat.
 */
function trainingWeekNow(): State["week"] {
  const hrf = state.hrf!;
  const t = TRAININGS[hrf.team.trainingType];
  if (!t) return null;
  const dates = [...(state.ho?.training ?? []), ...(state.ho?.futureTraining ?? [])].map((x) => x.date);
  const window = planningWindow(new Date(), dates, state.match?.date);
  return { window, played: playedThisWeek(hrf.players, t, window) };
}

/**
 * Abgeschlossene Trainingswoche: Liegt die geplante Woche schon hinter dem nächsten Update (Liga und zweites Spiel
 * gespielt, Update steht noch aus), die laufende Woche mit den gespielten Minuten laut HRF. Sonst null.
 */
function closedWeek(): { window: TrainingWindow; played: Map<number, WeekMinutes> } | null {
  const hrf = state.hrf!;
  const t = TRAININGS[hrf.team.trainingType];
  const w = state.week?.window;
  if (!t || !w || w.start.getTime() <= Date.now()) return null;
  const dates = [...(state.ho?.training ?? []), ...(state.ho?.futureTraining ?? [])].map((x) => x.date);
  const window = trainingWindow(new Date(), dates);
  if (window.start.getTime() >= w.start.getTime()) return null;
  return { window, played: playedThisWeek(hrf.players, t, window) };
}

/**
 * Freundschaftsspiel neu planen: schon gespielte Minuten der Woche plus die eigene Liga-Aufstellung,
 * solange das Ligaspiel noch vor dem nächsten Trainingsupdate liegt.
 */
function refreshFriendly() {
  const hrf = state.hrf;
  if (!hrf || !state.league) return;
  const w = state.week;
  const m = state.match;
  const leagueInWeek = !isFriendly(m) && (!w || !m || m.date.getTime() < w.window.end.getTime());
  const positions = state.manual.length ? state.manual : state.league.lineup.positions;
  refreshStars();
  try {
    state.friendly = planFriendly(hrf.players, { positions: leagueInWeek ? positions : [] }, hrf.team.trainingType, bruisedOk(), w?.played, hrf.team.formationExperience, state.noTrain, starMap());
  } catch {
    state.friendly = null;
  }
}

/** Trainee-Sterne neu vorschlagen: die besten Kandidaten für die vollen Trainingsplätze des aktuellen Trainings */
function refreshStars() {
  const hrf = state.hrf;
  if (!hrf || !state.setup) return setSuggestedStars(new Map());
  setSuggestedStars(suggestStars(hrf.players, state.setup, startSkills, { own: ownStars(), exclude: state.noTrain }), state.noTrain);
}

/**
 * Trainees mit mindestens zwei Sternen (oder eigener Markierung), die diese Woche in keinem Spiel auf einer
 * Trainingsposition stehen (gespielt oder geplant: Liga-Aufstellung und zweites Spiel)
 */
function untrainedTrainees(editor: boolean): { player: Player; sources: string[] }[] {
  const hrf = state.hrf;
  const t = hrf && TRAININGS[hrf.team.trainingType];
  if (!hrf || !t || !state.week) return [];
  // auf der Aufstellungsseite zählt für das Pokal- oder Freundschaftsspiel die Elf, die dort steht
  const games = plannedGames(editor ? state.match?.type : undefined, !!weekMatches().league, state.manual, secondLineup()?.lineup.positions ?? []);
  // wer zur Halbzeit auf einen Trainingsplatz kommt, bekommt Training
  const sharing = new Set(editor ? sharedSlots(state.manual).map((s) => s.playerIn) : []);
  const rows = weekRows(hrf.players, new Map(), t, state.week.played, games.league, games.second);
  const keeperType = (p: Player) => p.keeper >= Math.max(p.defending, p.playmaking, p.winger, p.scoring, p.passing);
  return rows
    .filter((r) => r.factor === 0 && !sharing.has(r.player.id) && r.player.injury < 1 && !r.player.transferListed && !state.noTrain.has(r.player.id) && starsOf(r.player.id) >= 2 && (t.skill === "keeper" || !keeperType(r.player)))
    .map((r) => ({ player: r.player, sources: r.sources }))
    .sort((a, b) => starsOf(b.player.id) - starsOf(a.player.id) || a.player.age - b.player.age);
}

/** `editor`: auf der Aufstellungsseite, dort gilt die Elf im Editor */
function traineeAlert(editor = false): string {
  const list = untrainedTrainees(editor);
  if (!list.length) return "";
  const t = TRAININGS[state.hrf!.team.trainingType]!;
  return `<div class="tw-alert trainee-alert"><b>Trainees ohne Training:</b> <span>Diese Woche in keinem Spiel auf einer „${esc(t.name)}“-Position.</span> ${list
    .map(({ player: p, sources }) => `${starHtml(p.id)}<button type="button" class="linkbtn pname-link" data-detail="${p.id}">${esc(p.name)}</button> (${p.age})${sources.length ? ` <span class="sub">${sources.map(esc).join(", ")}</span>` : ""}`)
    .join(", ")}</div>`;
}

/** Sterne oder künftiger Trainer geändert: Planung und alle Ansichten mit Namen neu */
function starsChanged() {
  set_tierCache(null);
  refreshFriendly();
  refreshSquadPlan();
  renderLineup();
  renderTrainingWeek();
  renderPlan();
  if (cardPlayer > 0) renderPlayerCard();
}

/** Anteil Training der Trainingsfertigkeit pro Woche: Liga- oder Freundschaftsspiel auf Trainingsposition */
// --- Darstellung ------------------------------------------------------------------

function render() {
  const hrf = state.hrf;
  $("#empty").hidden = !!hrf;
  $("#app").hidden = !hrf;
  $("#sideNav").hidden = !hrf;
  $("#menuBtn").hidden = !hrf;
  document.querySelector(".layout")!.classList.toggle("noapp", !hrf);
  if (!hrf) return;
  $("#teamName").textContent = hrf.team.teamName;
  renderDataChip();
  if (!state.league) renderMatchup();
  renderLineup();
  renderWeakness();
  renderDevelopment();
  renderPlan();
  renderSchedule();
  renderLeagueCheck($("#ligaCheck"));
  renderFriendly();
  renderAdvice();
  renderSquad();
  renderGroups();
  renderFinance($("#finOut"), state.finance, state.financeWeeks);
  renderArena($("#arenaOut"), parseArena(hrf.raw), state.ho?.arena ?? null, state.finance, state.financeWeeks);
  renderTrainerPage($("#trainerOut"), hrf.raw);
  renderProgressPage();
  renderYouthPage();
  renderHistory();
  route();
}

// --- Trainingsfortschritt der Saison ------------------------------------------------

function renderProgressPage() {
  const hrf = state.hrf!;
  const ho = state.ho;
  const setup = state.setup;
  let data = null;
  let why = "";
  if (!ho) why = "Für den Trainingsfortschritt braucht TopHatt die Spielerhistorie aus HO. TopHatt.bat starten (oder tophatt-data.json laden).";
  else if (!setup) why = "Trainingseinstellung unbekannt.";
  else {
    const hrfDate = new Date(hrf.team.hrfDate.replace(" ", "T"));
    data = seasonProgress(ho, hrf.players, setup, isNaN(hrfDate.getTime()) ? new Date() : hrfDate);
    if (!data) why = "Der Spielplan der aktuellen Saison oder die Spielerhistorie fehlt in den HO-Daten. In HO „Daten herunterladen“ (mit Spielplan) und TopHatt.bat neu starten.";
  }
  const done = data?.weeks.filter((w) => w.done) ?? [];
  setBoard("fortschritt", data && {
    head: [{ text: `${data.trainedUps} ${data.trainedUps === 1 ? "Aufstieg" : "Aufstiege"}`, color: data.trainedUps ? LED_GREEN : undefined }],
    ticker: [done.length ? (TRAININGS[done[done.length - 1].type]?.name ?? "") : "", `Saison ${data.season}`, `Trainings diese Saison: ${done.length} von ${data.weeks.length}`],
  });
  renderProgress($("#progressOut"), data, why, {
    tierBadge,
    avatar: (id) => `<span class="pg-av" aria-hidden="true">${avatarHtml(id, ho?.avatars, shirtNo(hrf.players.find((p) => p.id === id)!), false)}</span>`,
  });
}

// --- Jugend ------------------------------------------------------------------------

function renderYouthPage() {
  const hrf = state.hrf!;
  const hrfDate = new Date(hrf.team.hrfDate.replace(" ", "T"));
  const now = isNaN(hrfDate.getTime()) ? new Date() : hrfDate;
  const youth = state.ho?.youth ?? null;
  renderYouth($("#youthOut"), parseYouth(hrf.raw, youth), !!youth, now, hoYouthTraining(youth), openCardHtml);
}

function renderDataChip() {
  const chip = $("#dataChip");
  const hrf = state.hrf!;
  const hrfDate = new Date(hrf.team.hrfDate.replace(" ", "T"));
  const ageDays = (Date.now() - hrfDate.getTime()) / 864e5;
  const parts = [`HO-Download ${isNaN(hrfDate.getTime()) ? hrf.team.hrfDate : fmtShort(hrfDate)}`];
  if (state.ho) parts.push(`Spielplan ${fmtShort(state.ho.generated)}`);
  else parts.push("ohne Spielplan");
  const stale = ageDays > 7 || !state.ho;
  chip.hidden = false;
  chip.classList.toggle("stale", stale);
  chip.innerHTML = `${stale ? `<span class="status warning"><i>!</i></span>` : ""}${esc(parts.join(" · "))}`;
  chip.title = stale
    ? !state.ho
      ? "TopHatt.bat starten, damit Spielplan und Spielerhistorie aus HO kommen."
      : "Die Daten sind älter als eine Woche. In HO herunterladen und TopHatt.bat starten."
    : `Datei: ${state.hrfName}`;
  // Auf dem Handy steht der Datenstand im Menü statt in der Kopfzeile
  const nav = $("#navDataChip");
  nav.hidden = false;
  nav.className = chip.className + " navchip";
  nav.innerHTML = chip.innerHTML;
  nav.title = chip.title;
}

function countdown(d: Date): string {
  const ms = d.getTime() - Date.now();
  if (ms <= 0) return "läuft oder ist vorbei";
  const h = Math.floor(ms / 36e5);
  const days = Math.floor(h / 24);
  return days > 0 ? `in ${days} ${days === 1 ? "Tag" : "Tagen"}, ${h % 24} Std.` : `in ${h} Std.`;
}

function renderHero() {
  const hrf = state.hrf!;
  const m = state.match;
  const L = state.league;
  const teamId = hrf.team.teamId;
  const worst = [...state.weak].sort((a, b) => a.delta - b.delta)[0];
  const ours = L ? ourSide() : null;
  const stats = ours
    ? `<div class="hero-stats">
        <div class="big">${ours.hatStats.toFixed(0)}<small>HatStats erwartet</small></div>
        <div class="big" style="font-size:24px">${formationLabel(ours.formation)}<small>Formation</small></div>
        ${worst ? `<div><small class="kicker" style="font-size:11px">Größte Schwachstelle</small><div style="font-size:18px;font-weight:600">${esc(worst.name)} · ${ratingLabel(worst.rating)}</div></div>` : ""}
      </div>`
    : "";
  if (!m) {
    $("#spiel").innerHTML = `
      <div class="kicker">Nächstes Spiel</div>
      <div class="hero-board"></div>
      <p class="hero-note">Spielplan und Gegner fehlen noch. Starte <b>TopHatt.bat</b> (holt die Daten aus HO) und klicke dann auf „Aktualisieren“.</p>
      ${stats}
      <div class="hero-actions"><a class="btn primary" href="#aufstellung">Zur Aufstellung</a></div>`;
    setBoard(
      "spieltag",
      { head: [{ text: hrf.team.teamName, color: LED_US, raw: true }], ticker: ["Nächstes Spiel", hrf.lineupMatchId ? `Spiel ${hrf.lineupMatchId}` : "Gegner unbekannt"] },
      $("#spiel .hero-board"),
    );
    return;
  }
  const home = m.homeId === teamId;
  const round = state.ho ? roundOf(state.ho, m.id) : 0;
  const later = state.ho ? upcomingMatches(state.ho).filter((x) => x.id !== m.id).slice(0, 4) : [];
  const opp = (x: HoMatch) => (x.homeId === teamId ? `${x.awayName} (H)` : `${x.homeName} (A)`);
  $("#spiel").innerHTML = `
    <div class="kicker">Nächstes Spiel · ${esc(MATCH_TYPE_DE[m.type] ?? "Spiel")}${round ? ` · ${round}. Spieltag` : ""}</div>
    <div class="hero-board"></div>
    <div class="hero-meta">
      <span><b>${fmtDateTime(m.date)}</b></span>
      <span>${countdown(m.date)}</span>
      <span>${home ? "Heimspiel" : m.derby ? "Auswärts-Derby" : "Auswärtsspiel"}</span>
      ${m.weatherForecast >= 0 ? `<span>Wetter-Prognose: ${WEATHER_DE[m.weatherForecast] ?? "?"}</span>` : ""}
      <span>${m.lineupSent ? "Aufstellung ist abgegeben" : "Aufstellung noch nicht abgegeben"}</span>
    </div>
    ${stats}
    <div class="hero-actions">
      <a class="btn primary" href="#aufstellung">Aufstellung ansehen</a>
      <a class="btn" href="#gegner">Gegner-Check</a>
      <span class="hero-note">${heroOpponentNote(home ? m.awayName : m.homeName)}</span>
    </div>
    ${later.length ? `<div class="next-list">${later.map((x) => `<span class="chip">${fmtDate(x.date)} · ${esc(opp(x))}${x.type === 3 ? " · Pokal" : x.type !== 1 ? " · FS" : ""}</span>`).join("")}</div>` : ""}`;
  setBoard(
    "spieltag",
    {
      head: [{ text: m.homeName, color: home ? LED_US : LED_THEM, raw: true }, { text: " - ", color: LED_WHITE, raw: true }, { text: m.awayName, color: home ? LED_THEM : LED_US, raw: true }],
      ticker: [MATCH_TYPE_DE[m.type] ?? "Spiel", round ? `${round}. Spieltag` : "", { text: fmtDateTime(m.date), raw: true }],
      until: m.date,
    },
    $("#spiel .hero-board"),
  );
}

/** Hero, Kacheln und Gegner-Check: alles, was die gerade bearbeitete Aufstellung gegen den Gegner stellt */
function renderMatchup() {
  renderHero();
  renderTiles();
  renderOpponent();
}

/**
 * Unsere Seite im Gegner-Check: die Aufstellung, die gerade im Editor steht (Formation, Spieler, Verhalten,
 * Taktik und Einstellung aus den Einstellungen). Solange dort keine 11 Spieler stehen, der automatische Vorschlag.
 */
function ourSide(basis = "mine"): { ratings: SectorRatings; hatStats: number; formation: string; source: string; positions: FieldPosition[] } {
  const L = state.league!;
  const f = basis !== "mine" ? state.formations.find((x) => x.code === basis) : undefined;
  if (f) return { ratings: f.ratings, hatStats: f.hatStats, formation: f.code, source: "beste Elf", positions: f.positions };
  if (state.manual.length === 11) {
    const e = manualEval();
    return { ...e, formation: formationCode(state.manual), source: state.manualEdited ? "deine Aufstellung" : "Vorschlag", positions: state.manual };
  }
  return { ratings: L.ratings, hatStats: L.hatStats, formation: L.lineup.formation, source: "Vorschlag", positions: L.lineup.positions };
}

let oppPlanCache: { key: string; plan: MatchPlan } | null = null;
/** beste Taktik und Siegchance einer Elf gegen den nächsten Gegner (wie im Matchplan), zwischengespeichert */
function planFor(positions: FieldPosition[]): MatchPlan | null {
  const hrf = state.hrf!;
  const opp = planOpponent();
  if (!opp || positions.length !== 11) return null;
  const key = JSON.stringify([positions.map((p) => [p.playerId, p.role, p.behaviour]), state.settings, opp.label, opp.ratings]);
  if (oppPlanCache?.key !== key)
    oppPlanCache = {
      key,
      plan: planMatch(positions, playersById(), state.settings, teamState(), { ratings: opp.ratings, tactic: opp.tactic, level: 8 }, { cup: state.match?.type === 3, styleRange: styleRange(hrf.team) }),
    };
  return oppPlanCache.plan;
}

let verdictCache: { key: string; text: string } | null = null;
/** Einschätzung der eingestellten Elf gegen den nächsten Gegner, mit demselben Spielmodell wie die Simulation im Gegner-Check */
function matchVerdict(): string {
  const O = state.opponent!;
  const positions = ourSide().positions;
  const key = JSON.stringify([positions.map((p) => [p.playerId, p.role, p.behaviour]), state.settings, teamState(), state.hrfTime, state.hrfName, O.teamId, O.average]);
  if (verdictCache?.key !== key)
    verdictCache = { key, text: oddsVerdict(evaluateSettings(positions, playersById(), state.settings, teamState(), { ratings: O.average, tactic: O.tactic, level: 8 }).prediction).text };
  return verdictCache.text;
}

function heroOpponentNote(name: string): string {
  const O = state.opponent;
  if (!O || !state.league) return `Stärke von ${esc(name)} ist noch nicht bekannt. In HO den Gegnercheck machen und TopHatt.bat starten.`;
  return `Gegen ${esc(name)}: <b>${esc(matchVerdict())}</b> (aus ${O.matches.length} Spielen des Gegners).`;
}

function renderOpponent() {
  const m = state.match;
  const L = state.league;
  const O = state.opponent;
  const teamId = state.hrf!.team.teamId;
  const name = m ? (m.homeId === teamId ? m.awayName : m.homeName) : "";
  $("#oppSub").textContent = name ? `${name} · Bewertungen aus den letzten Pflichtspielen` : "";
  if (!m || !L) {
    clearOpponentView(`<p class="sub">Kein anstehendes Spiel bekannt.</p>`);
    return;
  }
  if (!O) {
    clearOpponentView(`<div class="focus"><b>Noch keine Spiele von ${esc(name)} in HO.</b> In HO unter „Gegnercheck“ die letzten Spiele des Gegners herunterladen, dann TopHatt.bat starten und „Aktualisieren“ klicken.</div>`);
    return;
  }
  if (state.oppBasis !== "mine" && !state.formations.some((x) => x.code === state.oppBasis)) state.oppBasis = "mine";
  const us = ourSide(state.oppBasis);
  const exp = state.hrf!.team.formationExperience;
  const P = formationPlans(state.formations.map((x) => x.code));
  const pct = (x: number) => `${Math.round(x * 100)} %`;
  const mineLabel = state.manual.length === 11 ? `Meine Aufstellung (${formationLabel(formationCode(state.manual))})` : "Vorschlag (Aufstellung unvollständig)";
  const basisOptions = `<option value="mine"${state.oppBasis === "mine" ? " selected" : ""}>${esc(mineLabel)}</option>${[...state.formations]
    .sort((a, b) => b.hatStats - a.hatStats)
    .map((f) => {
      const pl = P.plans.get(f.code);
      return `<option value="${f.code}"${state.oppBasis === f.code ? " selected" : ""}>Formation ${formationLabel(f.code)} · ${f.hatStats.toFixed(0)} HatStats${pl ? ` · Sieg ${pct(pl.best.prediction.win)}` : ""} · Erfahrung ${exp[f.code] ?? 0}${(exp[f.code] ?? 0) < SETTLED_EXPERIENCE ? " ⚠" : ""}</option>`;
    })
    .join("")}`;
  renderOpponentView({ match: m, name, profile: O, us, plan: state.oppBasis === "mine" ? planFor(us.positions) : (P.plans.get(us.formation) ?? null), basisOptions });
}

// --- Spielplan, Freundschaftsspiel, Transfers, Kader ------------------------------------

function renderPlan() {
  const SP = state.squadPlan;
  if (!SP) return;
  const missing = SP.groups.reduce((n, g) => n + g.missing, 0);
  const surplus = SP.players.filter((x) => x.role === "surplus").length;
  setBoard("kaderplanung", {
    head:
      missing || surplus
        ? [
            { text: missing ? `${missing} ${missing === 1 ? "Lücke" : "Lücken"}` : "", color: LED_RED },
            { text: missing && surplus ? " - " : "", color: LED_WHITE, raw: true },
            { text: surplus ? `${surplus} überzählig` : "" },
          ]
        : [{ text: "gut besetzt", color: LED_GREEN }],
    ticker: SP.actions.length ? SP.actions.map((a) => a.title) : ["Kein Spieler ist überzählig."],
    right: `${SP.size} Spieler`,
  });
  const slots = currentWeekSlots();
  const slotOf = new Map<number, { full: boolean; where: string }>();
  for (const r of slots?.full ?? []) slotOf.set(r.player.id, { full: true, where: r.sources.join(", ") });
  for (const r of slots?.half ?? []) slotOf.set(r.player.id, { full: false, where: r.sources.join(", ") });
  // Neuzeichnen nach einem Klick: aufgeklappte Texte und seitliches Scrollen der Tabelle behalten
  const out = $("#planOut");
  const open = Array.from(out.querySelectorAll("details[open]")).map((d) => d.className);
  const left = out.querySelector(".sp-table")?.parentElement?.scrollLeft ?? 0;
  out.innerHTML = planViewHtml(SP, state.plans, state.planBasis || "deiner Aufstellung", state.planFilter, {
    star: starHtml,
    slot: slots ? (id) => slotOf.get(id) ?? null : undefined,
    changedStars: state.hrf!.players.filter((p) => hasOwnStars(p.id) && !state.noTrain.has(p.id)).length,
    week: weekSlotsHtml(slots),
    trainees: state.hrf!.players
      .map((p) => ({ id: p.id, name: p.name, stars: starsOf(p.id) as number }))
      .filter((x) => x.stars > 0)
      .sort((a, b) => b.stars - a.stars || a.name.localeCompare(b.name)),
  });
  out.querySelectorAll("details").forEach((d) => (d.open = open.includes(d.className)));
  const scroll = out.querySelector(".sp-table")?.parentElement;
  if (scroll) scroll.scrollLeft = left;
}

/** Trainingsplätze der laufenden Woche: gespielt laut HRF plus Liga-Aufstellung und zweites Spiel */
function currentWeekSlots(): WeekSlots | null {
  const hrf = state.hrf;
  const t = hrf && TRAININGS[hrf.team.trainingType];
  if (!hrf || !t || !state.week) return null;
  const { league } = weekMatches();
  return weekSlots(weekRows(hrf.players, new Map(), t, state.week.played, league ? state.manual : [], secondLineup()?.lineup.positions ?? []), t);
}

function weekSlotsHtml(s: WeekSlots | null): string {
  if (!s) return "";
  const t = TRAININGS[state.hrf!.team.trainingType]!;
  const list = (rows: WeekRow[]) =>
    rows.length
      ? rows.map((r) => `<span class="ws-p">${starHtml(r.player.id)}<button type="button" class="linkbtn pname-link" data-detail="${r.player.id}">${esc(r.player.name.split(" ").slice(-1)[0])}</button> <span class="muted">${esc(r.sources.join(", "))}</span></span>`).join("")
      : `<span class="muted">noch niemand</span>`;
  // „halb“ zählt auch Spieler mit zu wenig Minuten auf voller Position, daher dort keine Höchstzahl
  const line = (label: string, rows: WeekRow[], max?: number) =>
    `<div class="ws-row"><span class="ws-k">${esc(label)} <b class="${max && rows.length < max ? "warn" : ""}">${max ? `${rows.length} von ${max}` : rows.length}</b></span><span class="ws-list">${list(rows)}</span></div>`;
  return `<div class="ws card">
    <div class="sub">Trainingsplätze dieser Woche · gespielt und geplant (Liga-Aufstellung und zweites Spiel, wie in der Trainingswoche)</div>
    ${line(`${t.name} voll`, s.full, s.maxFull)}${s.maxHalf || s.half.length ? line(`${t.name} halb`, s.half) : ""}
  </div>`;
}

/** Kaderplanung als A/B/–-Einteilung der Trainingswoche übernehmen; eigene Sterne zurück auf die Automatik */
function applyPlanTiers() {
  const plan = state.squadPlan;
  if (!plan) return;
  const prevOwn = { ...state.squadOwn };
  const prevStars = resetOwnStars();
  const target = tiersFromPlan(plan);
  state.squadOwn = {};
  const sugg = squadTiers();
  const own: Record<number, SquadTier> = {};
  for (const [id, tier] of target) if (sugg.get(id) !== tier) own[id] = tier;
  state.squadOwn = own;
  saveOwnSquads();
  starsChanged();
  undoToast("Einteilung übernommen: A, B und – wie in der Kaderplanung.", () => {
    state.squadOwn = prevOwn;
    saveOwnSquads();
    restoreOwnStars(prevStars);
    starsChanged();
  });
}

/** Alle eigenen Sterne verwerfen, mit Rückgängig */
function resetStars() {
  const prev = resetOwnStars();
  starsChanged();
  undoToast("Alle Trainee-Sterne sind wieder automatisch.", () => {
    restoreOwnStars(prev);
    starsChanged();
  });
}

function undoToast(text: string, undo: () => void) {
  const t = document.createElement("div");
  t.className = "toast undo";
  t.innerHTML = `<span>${esc(text)}</span> <button type="button" class="linkbtn">Rückgängig</button>`;
  const remove = () => t.remove();
  t.querySelector("button")!.addEventListener("click", () => {
    undo();
    remove();
  });
  document.body.append(t);
  setTimeout(remove, 8000);
}

function renderSchedule() {
  const ho = state.ho;
  const teamId = state.hrf!.team.teamId;
  if (!ho || !ho.currentLeague) {
    $("#leagueSub").textContent = "";
    $("#fixturesOut").innerHTML = `<p class="muted">Der Spielplan kommt aus HO. Starte TopHatt.bat und klicke auf „Aktualisieren“.</p>`;
    $("#tableOut").innerHTML = "";
    setBoard("spielplan", null);
    return;
  }
  const lg = ho.currentLeague;
  $("#leagueSub").textContent = `Liga ${lg.name}, Saison ${lg.season}`;
  const own = ho.fixtures.filter((f) => f.leagueId === lg.id && f.season === lg.season && (f.homeId === teamId || f.awayId === teamId)).sort((a, b) => a.round - b.round);
  const nextId = state.match?.id;
  $("#fixturesOut").innerHTML = `<h3 style="margin-top:0">Unsere Spiele</h3><div class="scroll"><table class="nowrap"><thead><tr><th class="num">Tag</th><th>Datum</th><th>Gegner</th><th></th><th class="num">Ergebnis</th></tr></thead><tbody>
    ${own
      .map((f) => {
        const home = f.homeId === teamId;
        const played = f.homeGoals >= 0;
        const our = home ? f.homeGoals : f.awayGoals;
        const their = home ? f.awayGoals : f.homeGoals;
        const res = played ? `${our}:${their} ${our > their ? statusChip("good", "S", "✓") : our < their ? statusChip("critical", "N", "✕") : statusChip("warning", "U", "=")}` : "";
        return `<tr class="${f.matchId === nextId ? "me" : ""}"><td class="num">${f.round}</td><td>${fmtDate(f.date)}</td><td>${esc(home ? f.awayName : f.homeName)}</td><td class="muted">${home ? "Heim" : "Auswärts"}</td><td class="num">${res}</td></tr>`;
      })
      .join("")}</tbody></table></div>`;
  const table = standings(ho);
  const me = table.find((r) => r.teamId === teamId);
  const next = state.match;
  setBoard("spielplan", me && me.played ? {
    head: [{ text: `${me.position}. Platz`, color: LED_US }],
    ticker: [
      { text: lg.name, raw: true },
      `${me.points} Punkte, ${me.goalsFor}:${me.goalsAgainst} Tore`,
      ...(next ? ["Nächstes Spiel", { text: `${next.homeId === teamId ? next.awayName : next.homeName} (${next.homeId === teamId ? "H" : "A"})`, raw: true }] : []),
    ],
    until: next?.date,
  } : null);
  $("#tableOut").innerHTML = `<h3 style="margin-top:0">Tabelle</h3><div class="scroll"><table class="nowrap"><thead><tr><th class="num">Pl.</th><th>Team</th><th class="num">Sp.</th><th class="num">Tore</th><th class="num">Pkt.</th></tr></thead><tbody>
    ${table
      .map(
        (r) =>
          `<tr class="${r.teamId === teamId ? "me" : ""} ${r.position === 1 ? "promo" : ""}"><td class="num">${r.position}</td><td>${esc(r.name)}</td><td class="num">${r.played}</td><td class="num">${r.goalsFor}:${r.goalsAgainst}</td><td class="num">${r.points}</td></tr>`,
      )
      .join("")}</tbody></table></div>
    <p class="sub">Grüner Rand: Aufstiegsplatz. Tabelle aus den Ergebnissen, die HO kennt.</p>`;
}

function renderFriendly() {
  renderTrainingWeek();
}

// --- Spielerkarte (Details zu einem Spieler, Seitenleiste) -------------------------------------------

let cardPlayer = 0;
/** Fähigkeitsname wie auf Hattrick (5 durchschnittlich, 6 passabel …) */

function openPlayerCard(id: number) {
  if (!state.hrf?.players.some((p) => p.id === id)) return;
  cardPlayer = id;
  renderPlayerCard();
  $("#playerCard").hidden = false;
  $("#cardScrim").hidden = false;
  requestAnimationFrame(() => $("#playerCard").classList.add("open"));
  $<HTMLButtonElement>("#playerCard .pc-close")?.focus();
}

/** Karte mit fertigem Inhalt (Jugendspieler): gleiche Seitenleiste, aber kein Spieler der A-Mannschaft */
function openCardHtml(html: string) {
  cardPlayer = -1;
  $("#playerCard").innerHTML = html;
  $("#playerCard").hidden = false;
  $("#cardScrim").hidden = false;
  requestAnimationFrame(() => $("#playerCard").classList.add("open"));
  $<HTMLButtonElement>("#playerCard .pc-close")?.focus();
}

function closePlayerCard() {
  cardPlayer = 0;
  $("#playerCard").classList.remove("open");
  $("#playerCard").hidden = true;
  $("#cardScrim").hidden = true;
}

function renderPlayerCard() {
  const hrf = state.hrf;
  const p = hrf?.players.find((x) => x.id === cardPlayer);
  if (!hrf || !p) return;
  set_tierCache(null);
  const t = TRAININGS[hrf.team.trainingType];
  const tier = tierOf(p.id) ?? "R";
  const suggested = suggestedTiers().get(p.id);
  const onField = state.manual.find((x) => x.playerId === p.id);
  const bench = Object.entries(myLineup().bench).find(([, id]) => id === p.id)?.[0] as BenchSlot | undefined;
  const wk = state.week?.played.get(p.id);
  const wf = weekFactor(wk);

  const chips = [
    ...(p.specialtyLabel ? [`Spezialität: ${p.specialtyLabel}`] : []),
  ].map((x) => `<span class="pc-chip">${esc(x)}</span>`);
  if (p.injury > 0) chips.push(`<span class="pc-chip bad">verletzt, ${p.injury} ${p.injury === 1 ? "Woche" : "Wochen"}</span>`);
  else if (p.injury === 0) chips.push(`<span class="pc-chip warn">angeschlagen</span>`);
  if (p.cards >= 3) chips.push(`<span class="pc-chip bad">gesperrt</span>`);
  else if (p.cards > 0) chips.push(`<span class="pc-chip warn">${p.cards} ${p.cards === 1 ? "Gelbe Karte" : "Gelbe Karten"}</span>`);
  if (t && wf >= 1) chips.push(`<span class="pc-chip good" title="${esc(wk!.sources.join(", "))}">✓ diese Woche ${esc(t.name)}</span>`);
  else if (t && wf > 0) chips.push(`<span class="pc-chip warn" title="${esc(wk!.sources.join(", "))}">½ diese Woche ${esc(t.name)}</span>`);

  const seg = (["A", "B", "R"] as SquadTier[])
    .map((x) => `<button type="button" class="kd-btn kd-${x}${tier === x ? " on" : ""}" data-pctier="${x}" title="${TIER_NAME[x]}">${x === "R" ? "–" : x}</button>`)
    .join("");

  const traits = playerTraits(p)
    .map(
      (x) => `<div class="pc-trait ${x.tone}"><div class="pc-sk"><span>${x.label}</span><span class="pc-bar"><i style="width:${Math.min(100, (x.value / x.max) * 100).toFixed(1)}%"></i></span><span class="v"><b>${x.word}</b> <small>${x.value}</small></span></div><div class="sub">${x.note}</div></div>`,
    )
    .join("");

  const hist = state.ho?.history.get(p.id);
  const start = startSkills(p);
  const skills: DevSkill[] = ["keeper", "defending", "playmaking", "winger", "passing", "scoring", "setPieces"];
  const trainedSkill = t?.skill;
  const skillRows = [...skills]
    .sort((a, b) => (a === trainedSkill ? -1 : b === trainedSkill ? 1 : start[b] - start[a]))
    .map((s) => {
      const v = start[s];
      const tr = s === trainedSkill;
      return `<div class="pc-sk${tr ? " tr" : ""}"><span>${tr ? "<b>" : ""}${DEV_SKILL_DE[s]}${tr ? "</b>" : ""}</span><span class="pc-bar"><i style="width:${Math.min(100, (v / 20) * 100).toFixed(1)}%"></i></span><span class="v" title="${hist ? "mit Unterstufe aus der HO-Historie" : ""}"><b>${skillName(v)}</b> <small>${deNum(v, Number.isInteger(v) ? 0 : 1)}</small></span></div>`;
    })
    .join("");

  const groups = GROUPS.map((g) => ({ g, v: groupValue(p, g), top: Math.max(1e-6, ...hrf.players.map((q) => groupValue(q, g))) })).sort((a, b) => b.v - a.v).slice(0, 3);
  const curSector = onField ? lineupSector(onField.role) : undefined;
  const posCards = groups
    .map((x, i) => `<div class="pc-pos${i === 0 ? " best" : ""}"><span>${GROUP_DE[x.g]}</span><b>${Math.round((x.v / x.top) * 100)} %</b><span class="muted">des Kaderbesten</span><span class="muted">${curSector === x.g ? "spielt hier" : i === 0 ? "beste Position" : ""}</span></div>`)
    .join("");

  // Training und Entwicklung
  let trainHtml = "";
  if (t) {
    const benefit = trainingPriority(p, t);
    const lvl = benefit >= 6 ? "hoch" : benefit >= 3 ? "mittel" : "gering";
    const o = state.outlooks.get(p.id);
    const proj = state.projection?.(p) ?? [];
    const sk = (trainedSkill === "setPieces" ? "setPieces" : trainedSkill) as DevSkill;
    const vals = proj.map((x) => x.values[sk]);
    let chart = "";
    if (vals.length > 1) {
      const lo = Math.floor(Math.min(...vals)), hi = Math.ceil(Math.max(...vals) + 0.01);
      const W = 360, H = 90;
      const pts = vals.map((v, i) => `${((i / (vals.length - 1)) * W).toFixed(1)},${(H - 8 - ((v - lo) / Math.max(0.5, hi - lo)) * (H - 20)).toFixed(1)}`).join(" ");
      const next = vals.findIndex((v) => Math.floor(v) > Math.floor(vals[0]));
      chart = `<svg class="pc-chart" viewBox="0 0 ${W} ${H + 14}" role="img" aria-label="Prognose ${esc(DEV_SKILL_DE[sk])}">
        <polyline points="${pts}" fill="none" stroke="var(--good)" stroke-width="2.5"/>
        <text x="0" y="${H + 12}" font-size="11" fill="var(--muted)">jetzt ${deNum(vals[0])}</text>
        <text x="${W}" y="${H + 12}" font-size="11" fill="var(--muted)" text-anchor="end">in ${proj.length - 1} Wochen ${deNum(vals[vals.length - 1])}</text></svg>
        <p class="sub">${next > 0 ? `${esc(DEV_SKILL_DE[sk])} ${Math.floor(vals[0]) + 1} in etwa ${next} ${next === 1 ? "Woche" : "Wochen"}` : `In ${proj.length - 1} Wochen keine ganze Stufe mehr in ${esc(DEV_SKILL_DE[sk])}`}, mit dem Training, das er diese Woche bekommt.</p>`;
    }
    trainHtml = `<div class="pc-train">Trainingsnutzen für „${esc(t.name)}“: <b>${lvl}</b> (${deNum(benefit)} von 10).${o ? ` ${esc(o.text)}` : ""}</div>${chart}`;
  }

  const actions = [
    `<button class="btn primary" data-pcdev>Ganze Entwicklung</button>`,
    onField ? `<button class="btn" data-pcremove="${onField.role}">Vom Feld nehmen</button>` : "",
  ].join("");

  $("#playerCard").innerHTML = `<div class="pc-head">
      <div class="ic-av pc-av tk-${tier}">${avatarHtml(p.id, state.ho?.avatars, shirtNo(p))}</div>
      <div><h2>${esc(p.name)}</h2><div class="sub">${p.age} Jahre, ${p.ageDays} Tage${p.homegrown ? " · Eigengewächs" : ""} · TSI ${p.tsi.toLocaleString(loc())} · Gehalt ${p.salary.toLocaleString(loc())} €</div>
      <div class="sub">${onField ? `auf dem Feld: ${ROLE_DE[onField.role]}` : bench ? `auf der Bank: ${BENCH_DE[bench]}` : "nicht aufgestellt"}</div></div>
      <button class="pc-close" aria-label="Schließen">×</button></div>
    ${chips.length ? `<div class="pc-chips">${chips.join("")}</div>` : ""}
    <div class="pc-setup">
      <span class="pc-lbl">Kader</span><span class="kd-seg">${seg}</span><span class="sub">Vorschlag: ${TIER_NAME[suggested ?? "R"]}</span>
      <span class="pc-lbl">Trainee</span><span>${starHtml(p.id, true)}</span><span class="sub">${hasOwnStars(p.id) ? "von dir geändert" : "automatisch"}</span>
      ${coachRow(p)}
    </div>
    ${planBlock(p.id)}
    <h3>Verfassung und Charakter</h3>${traits}
    <h3>Fertigkeiten</h3>${skillRows}
    <h3>Beste Positionen</h3><div class="pc-poss">${posCards}</div>
    ${trainHtml ? `<h3>Training und Entwicklung</h3>${trainHtml}` : ""}
    ${matchLogSection(p, state.ho)}
    <div class="pc-actions">${actions}</div>`;
}

/**
 * Zeile „Trainer“ der Spielerkarte. Ein eigener Spieler kann Trainer bis Stufe Erfahrung − 3 werden; ohne
 * ausreichende Erfahrung gibt es nichts vorzumerken. Vorgemerkte zählen in der Kaderplanung nie als überzählig.
 */
function coachRow(p: Player): string {
  const label = `<span class="pc-lbl">Trainer</span>`;
  const { level: cur, candidates } = coachStaff(state.hrf!);
  const max = maxTrainerLevelForExperience(p.experience);
  const marked = isOwnCoach(p.id);
  const cmp = !cur || max < 1 ? "" : max > cur ? ` · besser als dein Trainer (Stufe ${cur})` : max === cur ? ` · so gut wie dein Trainer` : ` · schwächer als dein Trainer (Stufe ${cur})`;
  const weeks = weeksInClub(candidates.find((c) => c.id === p.id)?.arrival ?? "", new Date());
  const wait = max >= 1 && weeks !== null && weeks < 16 ? ` <span>Erst ${weeks} von 16 nötigen Wochen im Verein.</span>` : "";
  const hint = max < 1 ? `Erfahrung ${levelName(p.experience)} reicht nicht` : `<span>möglich bis Stufe ${max} · Führung ${levelName(p.leadership)}${cmp}</span>${wait}`;
  if (plannedCoach() === p.id) return `${label}<span class="pc-toggle on static">✓ geplant</span><span class="sub"><span>aus der Trainer-Planung</span><br>${hint}</span>`;
  if (suggestedCoach(state.hrf!)?.id === p.id)
    return `${label}<span class="pc-toggles"><button type="button" class="pc-toggle sugg" data-pccoach aria-pressed="false">übernehmen</button><button type="button" class="pc-toggle" data-pccoachno>ablehnen</button></span><span class="sub"><b>Vorschlag: bester Trainer-Kandidat im Kader</b><br>${hint}</span>`;
  if (max < 1 && !marked) return `${label}<span class="pc-toggle static">nicht geeignet</span><span class="sub">Erfahrung ${levelName(p.experience)} reicht nicht, Trainer ab Erfahrung ${levelName(4)}</span>`;
  // Kandidat nur, wer mindestens die Stufe des jetzigen Trainers erreicht (ohne bekannten Trainer: Stufe 3)
  const need = cur ?? 3;
  if (max >= 1 && max < need && !marked)
    return `${label}<span class="pc-toggle static">kein Kandidat</span><span class="sub">höchstens Stufe ${max}${cur ? `, dein Trainer hat Stufe ${cur}` : ""}; dafür braucht er Erfahrung ${levelName(need + 3)}</span>`;
  const title = "Vorgemerkte Spieler gelten in der Kaderplanung nie als überzählig.";
  return `${label}<button type="button" class="pc-toggle${marked ? " on" : ""}" data-pccoach aria-pressed="${marked}" title="${title}">${marked ? "✓ vorgemerkt" : "vormerken"}</button><span class="sub">${hint}</span>`;
}

/** Block „Kaderplanung“ der Spielerkarte: Rolle, Warum, Stärke heute und in zwei Saisons (mit/ohne Training) */
function planBlock(id: number): string {
  const x = state.squadPlan?.players.find((y) => y.player.id === id);
  if (!x) return "";
  const trained = x.laterTrained !== undefined && x.laterTrained > x.later + 0.005;
  const stars = starsOf(id);
  return `<h3>Kaderplanung</h3>
    <div class="pc-plan">
      <div><span class="sp-role ${x.role}">${esc(PLAN_ROLE_DE[x.role])}</span>${talentHint(x)}${coachHint(x)} <span class="sub">${esc(GROUP_DE[x.group])}</span></div>
      <p class="sub">${esc(x.reason)}${talentWhy(x)}</p>
      <div class="pc-plan-v"><span>Stärke heute <b>${deNum(x.now, 1)}</b></span>${x.role === "starter" ? "" : `<span class="sub">${Math.round(x.share * 100)} % der Stammspieler</span>`}<span>in zwei Saisons <b>${deNum(x.later, 1)}</b></span>${trained ? `<span>mit Training <b>${deNum(x.laterTrained!, 1)}</b></span>` : ""}</div>
      <div class="sub">${stars ? `Trainee ${"★".repeat(stars)}${x.trainingSlot ? ", hat einen Trainingsplatz im B-Kader" : ""}` : "kein Trainee"}</div>
    </div>`;
}

function initPlayerCard() {
  // Capture: vor den Klick-Handlern des Editors, damit ein Detail-Knopf keinen Spieler auswählt
  document.addEventListener(
    "click",
    (e) => {
      const d = (e.target as HTMLElement).closest<HTMLElement>("[data-detail]");
      if (!d) return;
      e.stopPropagation();
      e.preventDefault();
      openPlayerCard(Number(d.dataset.detail));
    },
    true,
  );
  // Trainee-Sterne setzen, wo immer sie als Knopf stehen (Capture: vor Editor und Zeilen-Klicks)
  document.addEventListener(
    "click",
    (e) => {
      const s = (e.target as HTMLElement).closest<HTMLElement>("[data-star]");
      if (!s) return;
      e.stopPropagation();
      e.preventDefault();
      const [id, n] = s.dataset.star!.split(":").map(Number);
      const box = s.closest("#playerCard") ? "#playerCard" : "#planOut, #training";
      clickStar(id, n as Stars);
      starsChanged();
      // Fokus bleibt auf dem Stern (nach ↺ auf dem ersten), die Seite springt nicht
      const again = Array.from(document.querySelectorAll<HTMLElement>(box))
        .flatMap((b) => Array.from(b.querySelectorAll<HTMLElement>(`[data-star="${id}:${n || 1}"]`)))
        .find((b) => b.offsetParent);
      again?.focus({ preventScroll: true });
    },
    true,
  );
  document.addEventListener("dblclick", (e) => {
    const el = (e.target as HTMLElement).closest<HTMLElement>("#aufstellung [data-pid], #kader [data-pid]");
    if (el) openPlayerCard(Number(el.dataset.pid));
  });
  $("#cardScrim").addEventListener("click", closePlayerCard);
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && cardPlayer) closePlayerCard();
  });
  $("#playerCard").addEventListener("click", (e) => {
    const el = e.target as HTMLElement;
    if (el.closest(".pc-close")) return closePlayerCard();
    if (el.closest("[data-pccoachno]")) {
      dismissCoach(cardPlayer);
      starsChanged();
      return;
    }
    if (el.closest("[data-pccoach]")) {
      toggleOwnCoach(cardPlayer);
      starsChanged();
      return;
    }
    const tb = el.closest<HTMLElement>("[data-pctier]");
    if (tb) {
      const tier = tb.dataset.pctier as SquadTier;
      if (suggestedTiers().get(cardPlayer) === tier) delete state.squadOwn[cardPlayer];
      else state.squadOwn[cardPlayer] = tier;
      saveOwnSquads();
      starsChanged();
      return;
    }
    if (el.closest("[data-pcdev]")) {
      state.devPlayer = cardPlayer;
      closePlayerCard();
      renderDevelopment();
      location.hash = "#entwicklung";
      return;
    }
    const rm = el.closest<HTMLElement>("[data-pcremove]");
    if (rm) {
      removeRole(Number(rm.dataset.pcremove));
      renderPlayerCard();
    }
  });
}

function renderAdvice() {
  const A = state.advice;
  const hrf = state.hrf;
  if (!A || !hrf) return;
  renderTransfers($("#adviceOut"), {
    players: hrf.players,
    team: hrf.team,
    finance: state.finance,
    financeHistory: state.financeWeeks,
    profiles: state.profiles,
    advice: A,
    squadPlan: state.squadPlan,
    starters: state.adviceLineup.starters,
    bench: state.adviceLineup.bench,
    transfers: state.ho?.transfers ?? null,
    hoLoaded: !!state.ho,
  });
}

function bestPosition(p: Player): { role: number; value: number } {
  let best = { role: Role.keeper as number, value: -1 };
  for (const role of [Role.keeper, Role.leftBack, Role.leftCentralDefender, Role.leftWinger, Role.leftInnerMidfield, Role.centralForward]) {
    const v = playerPositionRating(p, role);
    if (v > best.value) best = { role, value: v };
  }
  return best;
}

function renderSquad() {
  const hrf = state.hrf!;
  const t = TRAININGS[hrf.team.trainingType];
  const inLeague = new Set(state.league?.lineup.positions.map((p) => p.playerId) ?? []);
  const inFriendly = new Set(state.friendly?.lineup.positions.map((p) => p.playerId) ?? []);
  const onBench = new Set(Object.values(state.league?.lineup.bench ?? {}));
  const injured = hrf.players.filter((p) => p.injury > 0);
  const banned = hrf.players.filter((p) => p.injury <= 0 && p.cards >= 3);
  const bruised = hrf.players.filter((p) => p.injury === 0 && p.cards < 3);
  const names = (label: string, xs: Player[]) => (xs.length ? [label, { text: xs.map((p) => p.name).join(", "), raw: true }] : []);
  const out = injured.length + banned.length;
  setBoard("kader", {
    head: [{ text: `${hrf.players.length - out} von ${hrf.players.length} einsatzbereit`, color: out ? undefined : LED_GREEN }],
    ticker: out + bruised.length ? [...names("verletzt", injured), ...names("gesperrt", banned), ...names("angeschlagen", bruised)] : ["alle fit"],
  });
  const rows = [...hrf.players]
    .map((p) => ({ p, best: bestPosition(p) }))
    .sort((a, b) => b.best.value - a.best.value)
    .map(({ p, best }) => {
      const status = [
        p.injury > 0 ? statusChip("critical", `verletzt ${p.injury} W.`, "+") : p.injury === 0 ? statusChip("warning", "angeschlagen", "!") : "",
        p.cards > 0 ? statusChip("warning", `${p.cards}× Gelb`, "!") : "",
      ].join(" ");
      const role = inLeague.has(p.id) ? "Liga" : onBench.has(p.id) ? "Bank" : "";
      const friendly = inFriendly.has(p.id) ? "FS" : "";
      return `<tr>
        <td><button type="button" class="linkbtn pname-link" data-detail="${p.id}">${esc(p.name)}</button></td><td class="num">${p.age}</td>
        <td class="num">${p.keeper}</td><td class="num">${p.defending}</td><td class="num">${p.playmaking}</td><td class="num">${p.winger}</td>
        <td class="num">${p.passing}</td><td class="num">${p.scoring}</td><td class="num">${p.setPieces}</td>
        <td class="num">${p.form}</td><td class="num">${p.stamina}</td><td class="num">${p.experience}</td>
        <td>${SPECIALTY_DE[p.specialty] ?? ""}</td>
        <td>${SECTOR_NAME[lineupSector(best.role)]} <span class="muted">${best.value.toFixed(1)}</span></td>
        <td class="num">${t ? trainingPriority(p, t).toFixed(1) : ""}</td>
        <td>${[role, friendly].filter(Boolean).join(" + ")}</td>
        <td>${status}</td>
        <td class="num">${Math.round(p.salary).toLocaleString(loc())} €</td>
      </tr>`;
    })
    .join("");
  $("#squadOut").innerHTML = `<div class="scroll"><table class="nowrap"><thead><tr>
    <th>Name</th><th class="num">Alter</th><th class="num">TW</th><th class="num">VE</th><th class="num">SA</th><th class="num">FL</th>
    <th class="num">PS</th><th class="num">TS</th><th class="num">ST</th><th class="num">Form</th><th class="num">Kond.</th><th class="num">Erf.</th>
    <th>Spezialität</th><th>Beste Position</th><th class="num">Trainings-Prio</th><th>Einsatz</th><th>Status</th><th class="num">Gehalt</th>
    </tr></thead><tbody>${rows}</tbody></table></div>`;
}

// --- Navigation ------------------------------------------------------------------------

const VIEWS = ["spieltag", "aufstellung", "gegner", "kader", "schwachstellen", "entwicklung", "kaderplanung", "transfers", "training", "fortschritt", "jugend", "trainer", "spielplan", "finanzen", "stadion", "verlauf", GROUNDS_VIEW];
const VIEW_ALIAS: Record<string, string> = { spiel: "spieltag", "": "spieltag", trainingswoche: "training", freundschaftsspiel: "training", historie: "verlauf", trainingsfortschritt: "fortschritt", anweisungen: "aufstellung", elfmeter: "aufstellung", auswechslungen: "aufstellung" };
let currentView = "";

function route() {
  let v = decodeURIComponent(location.hash.slice(1));
  v = VIEW_ALIAS[v] ?? v;
  if (!VIEWS.includes(v) || (v === GROUNDS_VIEW && !isGame())) v = "spieltag";
  document.querySelectorAll<HTMLElement>("main [data-view]").forEach((el) => el.classList.toggle("show", el.dataset.view === v));
  document.querySelectorAll<HTMLElement>(".sidenav a").forEach((a) => a.classList.toggle("active", a.dataset.view === v));
  if (v !== currentView) {
    window.scrollTo(0, 0);
    if (v === "aufstellung") requestAnimationFrame(kickoffAnimation);
    // eigene Aufstellung kann sich geändert haben
    if (v === "schwachstellen" || v === "transfers" || v === "spieltag" || v === "kaderplanung") {
      updateAnalysis();
      renderWeakness();
      renderAdvice();
      renderTiles();
      renderPlan();
    }
  }
  currentView = v;
  renderRoomBar(v);
  showBoard(v);
  if (v === "spieltag") renderStage();
  if (v === GROUNDS_VIEW) renderGrounds();
  if (v === "kader") renderCards();
  closeMenu();
}

function closeMenu() {
  $("#sideNav").classList.remove("open");
  $("#scrim").hidden = true;
}

function initNav() {
  initBoards();
  window.addEventListener("hashchange", route);
  $("#menuBtn").addEventListener("click", () => {
    const open = !$("#sideNav").classList.contains("open");
    $("#sideNav").classList.toggle("open", open);
    $("#scrim").hidden = !open;
  });
  $("#scrim").addEventListener("click", closeMenu);
  document.addEventListener("click", (e) => {
    const b = (e.target as HTMLElement).closest<HTMLElement>("[data-goto]");
    const target = b ? document.getElementById(b.dataset.goto!) : null;
    if (target instanceof HTMLDetailsElement) target.open = true;
    target?.scrollIntoView({ behavior: "smooth", block: "start" });
  });
  $("#planOut").addEventListener("click", (e) => {
    if ((e.target as HTMLElement).closest("[data-planapply]")) return applyPlanTiers();
    if ((e.target as HTMLElement).closest("[data-starreset]")) return resetStars();
    const b = (e.target as HTMLElement).closest<HTMLElement>("[data-planfilter]");
    if (!b) return;
    state.planFilter = b.dataset.planfilter as PlanFilter;
    renderPlan();
  });
  initGroups();
  document.querySelectorAll<HTMLButtonElement>("[data-kview]").forEach((b) =>
    b.addEventListener("click", () => {
      document.querySelectorAll("[data-kview]").forEach((x) => x.classList.toggle("on", x === b));
      $("#groupsOut").hidden = b.dataset.kview !== "groups";
      $("#squadOut").hidden = b.dataset.kview !== "table";
    }),
  );
}

// --- Übersicht ------------------------------------------------------------------------

function renderTiles() {
  const hrf = state.hrf!;
  const L = state.league;
  const tiles: string[] = [];
  const tile = (href: string, k: string, v: string, sub: string) => `<a class="tile" href="#${href}"><div class="k">${k}</div><div class="v">${v}</div><div class="sub">${sub}</div></a>`;
  if (L) {
    const mine = manualEval();
    tiles.push(tile("aufstellung", "Aufstellung", `${formationLabel(formationCode(state.manual))} · ${mine.hatStats.toFixed(0)} HatStats`, state.manualEdited ? "deine Aufstellung (geändert)" : "automatischer Vorschlag"));
    const O = state.opponent;
    tiles.push(
      O
        ? tile("gegner", "Gegner-Check", esc(matchVerdict()), `aus ${O.matches.length} Spielen des Gegners`)
        : tile("gegner", "Gegner-Check", "keine Daten", "in HO den Gegnercheck machen"),
    );
  }
  const worst = [...state.weak].sort((a, b) => a.delta - b.delta)[0];
  if (worst) tiles.push(tile("schwachstellen", "Größte Schwachstelle", esc(worst.name), esc(ratingLabel(worst.rating))));
  const injured = hrf.players.filter((p) => p.injury > 0).length;
  const bruised = hrf.players.filter((p) => p.injury === 0).length;
  const banned = hrf.players.filter((p) => p.cards >= 3).length;
  tiles.push(tile("kader", "Kader", `${hrf.players.length - injured - banned} von ${hrf.players.length} einsatzbereit`, [injured ? `${injured} verletzt` : "", bruised ? `${bruised} angeschlagen` : "", banned ? `${banned} gesperrt` : ""].filter(Boolean).join(", ") || "alle fit"));
  const SP = state.squadPlan;
  if (SP) {
    const gaps = SP.groups.filter((g) => g.missing > 0);
    const surplus = SP.players.filter((x) => x.role === "surplus").length;
    const v = [gaps.length ? `${gaps.length} ${gaps.length === 1 ? "Lücke" : "Lücken"}` : "", surplus ? `${surplus} überzählig` : ""].filter(Boolean).join(", ") || "gut besetzt";
    tiles.push(tile("kaderplanung", "Kaderplanung", v, gaps.map((g) => esc(g.name)).join(", ") || `${SP.size} Spieler, Bedarf ${SP.target}`));
  }
  if (state.profiles[0]) tiles.push(tile("transfers", "Transfer-Tipp", esc(state.profiles[0].title.split(":")[0]), esc(state.profiles[0].title.split(":")[1] ?? "")));
  $("#tiles").innerHTML = tiles.join("");
  renderWeekPlan();
}

// --- Wochenfahrplan ---------------------------------------------------------------------

const SAVED_KEY = "tophatt.savedForHo";
type SavedForHo = Record<string, { kind: ExportKind; at: number }>;

/** merkt sich „Für HO speichern“ je Spiel-ID; Einträge älter als 30 Tage fallen weg */
function rememberSaved(matchId: number, kind: ExportKind) {
  const all = readJson<SavedForHo>(SAVED_KEY, {});
  const now = Date.now();
  for (const [id, e] of Object.entries(all)) if (!e || now - e.at > 30 * 864e5) delete all[id];
  all[String(matchId)] = { kind, at: now };
  writeJson(SAVED_KEY, all);
}

const STEP_ICON: Record<StepState, string> = { done: "✓", open: "!", info: "i" };

/** Schritte der laufenden Woche mit Zustand aus den Daten */
function weekStepsNow(): WeekStep[] {
  const hrf = state.hrf!;
  const saved = readJson<SavedForHo>(SAVED_KEY, {});
  const teamId = hrf.team.teamId;
  const hrfDate = new Date(hrf.team.hrfDate.replace(" ", "T"));
  // ein eigenes Spiel, das nach dem Download angepfiffen wurde und schon vorbei ist (2 Std. Spieldauer)
  const played = state.ho && !isNaN(hrfDate.getTime())
    ? state.ho.matches
        .filter((m) => (m.homeId === teamId || m.awayId === teamId) && m.date.getTime() > hrfDate.getTime() && m.date.getTime() < Date.now() - 2 * 36e5)
        .sort((a, b) => b.date.getTime() - a.date.getTime())[0]
    : undefined;
  const m = state.match;
  const t = TRAININGS[hrf.team.trainingType];
  const weekStart = state.week?.window.start.getTime() ?? Infinity;
  return weekSteps({
    staleSince: played?.date ?? null,
    match: m ? { date: m.date, lineupSent: m.lineupSent, saved: !!saved[String(m.id)] } : null,
    opponentKnown: !!state.opponent,
    // ist das nächste Spiel selbst das Freundschaftsspiel, steht es schon im Schritt „Aufstellung“
    second: t && state.week && !isFriendly(m)
      ? { kind: weekMatches().cup ? "pokal" : "freundschaft", saved: Object.values(saved).some((e) => e && e.kind !== "liga" && e.at >= weekStart), arranged: !!weekMatches().friendly }
      : null,
    forgotten: forgottenNames,
    gaps: state.squadPlan ? state.squadPlan.groups.filter((g) => g.missing > 0).map((g) => g.name) : null,
  });
}

/** Karte „Diese Woche“ auf der Übersicht; im Spielmodus stehen die Schritte als Wochenziele auf der Startseite */
function renderWeekPlan() {
  if (!state.hrf) return;
  renderStage();
  renderGrounds();
  const out = $("#weekPlan");
  const steps = weekStepsNow();
  const done = steps.filter((s) => s.state === "done").length;
  out.innerHTML = `<header><h3>Diese Woche</h3><span class="sub">${done} von ${steps.length} erledigt</span></header>
    <ol class="wk-steps">${steps
      .map((s) => {
        const body = `<span class="wk-ico" aria-hidden="true">${STEP_ICON[s.state]}</span><span class="wk-txt"><b>${esc(s.title)}</b><span class="sub">${esc(s.detail)}</span></span>`;
        return `<li class="wk-${s.state}">${s.href ? `<a href="${s.href}">${body}</a>` : `<div>${body}</div>`}</li>`;
      })
      .join("")}</ol>`;
}

// --- HRF für HO speichern --------------------------------------------------------------

/** Aufstellung als HRF speichern; `second`: zweites Spiel aus der Trainingswoche, sonst die Aufstellungsseite mit der dort gewählten Spielart */
function download(lineup: Lineup, second?: "pokal" | "freundschaft") {
  if (!state.hrf) return;
  const idInput = $<HTMLInputElement>(second ? "#friendlyMatchId" : "#matchId");
  const matchId = Number(idInput.value);
  if (!matchId) {
    $("#error").textContent = "Bitte zuerst die Spiel-ID eintragen (steht in HO bei „Spiel auswählen“ bzw. auf hattrick.org in der Spieladresse).";
    idInput.focus();
    return;
  }
  // HO-Spieltypen: 1 = Liga, 3 = Pokal, 4 = Freundschaftsspiel
  const matchType = !second ? Number($<HTMLSelectElement>("#matchType").value) : second === "pokal" ? 3 : 4;
  const kind = exportKind(matchType);
  const text = writeLineupToHrf(state.hrf, lineup, matchId, matchType);
  const blob = new Blob([text], { type: "text/plain;charset=utf-8" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = exportName(state.hrf.team.teamId, state.hrf.team.hrfDate, kind);
  a.click();
  rememberSaved(matchId, kind);
  renderWeekPlan();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

// --- Ordner und Einstellungen ------------------------------------------------------------

function openSettings() {
  $<HTMLDialogElement>("#settings").showModal();
}

async function connect() {
  try {
    state.folder = await chooseFolder();
    $<HTMLButtonElement>("#connectFolder").textContent = "Anderen Ordner wählen …";
    await loadFromFolder(state.folder);
    $<HTMLDialogElement>("#settings").close();
  } catch (e) {
    if ((e as Error).name !== "AbortError") $("#error").textContent = (e as Error).message;
  }
}

/** Neue Daten vom Server aus TopHatt.bat laden (ohne Klick). */
let serverLoad: Promise<void> | null = null;
let serverAgain = false;
async function reloadFromServer() {
  if (!state.folder) return;
  if (serverLoad) {
    serverAgain = true;
    return;
  }
  const before = `${state.hrfName}|${state.hrfTime}|${state.ho?.generated.getTime()}`;
  serverLoad = loadFromFolder(state.folder, true).catch((e) => {
    $("#error").textContent = (e as Error).message;
  });
  await serverLoad;
  serverLoad = null;
  const after = `${state.hrfName}|${state.hrfTime}|${state.ho?.generated.getTime()}`;
  if (before !== after) toast("Neue Daten aus HO geladen.");
  if (serverAgain) {
    serverAgain = false;
    void reloadFromServer();
  }
}

/** Seite kommt vom Server aus TopHatt.bat: Datenordner von dort, neue Daten kommen von selbst. */
async function initServer(): Promise<boolean> {
  const info = await serverInfo();
  if (!info) return false;
  state.folder = serverFolder(info.folder);
  for (const id of ["#connectFolder", "#connectEmpty", "#pickFileEmpty"]) {
    const b = document.querySelector<HTMLButtonElement>(id);
    if (b) b.hidden = true;
  }
  $("#serverStatus").hidden = false;
  // zuerst beobachten: Scheitert das erste Laden (Datei kaputt oder halb geschrieben), kommen neue Daten trotzdem von selbst
  watchServer(() => void reloadFromServer(), (online) => {
    const el = $("#serverStatus");
    el.classList.toggle("offline", !online);
    el.textContent = online ? "TopHatt.bat läuft: Neue Daten aus HO erscheinen hier automatisch." : "Keine Verbindung zu TopHatt.bat. Läuft das Fenster noch? Ohne Server kommen keine neuen Daten.";
  });
  try {
    await loadFromFolder(state.folder);
  } catch (e) {
    $("#error").textContent = (e as Error).message;
  }
  return true;
}

async function initFolder() {
  try {
    if (await initServer()) return;
  } catch (e) {
    $("#error").textContent = (e as Error).message;
    return;
  }
  if (!folderApiAvailable()) {
    $<HTMLButtonElement>("#connectFolder").hidden = true;
    $<HTMLButtonElement>("#connectEmpty").hidden = true;
    $("#folderStatus").textContent = "Dieser Browser kann keine Ordner verbinden (geht in Chrome und Edge). Datei unten auswählen.";
    $("#emptyStatus").textContent = "Ordner verbinden geht nur in Chrome oder Edge.";
    return;
  }
  const h = await storedFolder();
  if (!h) return;
  state.folder = h;
  $<HTMLButtonElement>("#connectFolder").textContent = "Anderen Ordner wählen …";
  try {
    if (await hasPermission(h)) await loadFromFolder(h);
    else {
      const msg = `Ordner „${h.name}“ ist verbunden. Klick auf „Aktualisieren“, der Browser fragt einmal nach dem Zugriff.`;
      $("#folderStatus").textContent = msg;
      $("#emptyStatus").textContent = msg;
      $<HTMLButtonElement>("#connectEmpty").textContent = "Daten laden";
      $<HTMLButtonElement>("#connectEmpty").onclick = refresh;
    }
  } catch {
    $("#folderStatus").textContent = `Ordner „${h.name}“ ist nicht mehr erreichbar. Bitte neu verbinden.`;
  }
}

function init() {
  onStorageError(toast);
  const input = $<HTMLInputElement>("#file");
  input.addEventListener("change", () => input.files && loadFiles(Array.from(input.files)).then(() => $<HTMLDialogElement>("#settings").close()));
  const drop = $("#drop");
  drop.addEventListener("dragover", (e) => {
    e.preventDefault();
    drop.classList.add("over");
  });
  drop.addEventListener("dragleave", () => drop.classList.remove("over"));
  drop.addEventListener("drop", (e) => {
    e.preventDefault();
    drop.classList.remove("over");
    const files = Array.from(e.dataTransfer?.files ?? []);
    if (files.length) loadFiles(files).then(() => $<HTMLDialogElement>("#settings").close());
  });
  $("#connectFolder").addEventListener("click", connect);
  $("#connectEmpty").onclick = connect;
  $("#pickFileEmpty").addEventListener("click", (e) => {
    e.preventDefault();
    input.click();
  });
  initTheme();
  initGame();
  initOpponentView();
  initSkin(() => {
    if (currentView === GROUNDS_VIEW) route(); // gibt es nur im Spielmodus
    renderGame(currentView);
  });
  initLang();
  renderBuildTag();
  $("#refresh").addEventListener("click", refresh);
  $("#openSettings").addEventListener("click", openSettings);
  $("#closeSettings").addEventListener("click", () => $<HTMLDialogElement>("#settings").close());
  for (const id of ["#location", "#tactic", "#attitude", "#style", "#minExp", "#bruised", "#behaviours"]) $(id).addEventListener("change", compute);
  $("#devPlayer").addEventListener("change", () => {
    state.devPlayer = Number($<HTMLSelectElement>("#devPlayer").value);
    renderDevChart();
  });
  $("#dlLeague").addEventListener("click", () => {
    if (!state.hrf) return;
    const byId = playersById();
    const lineup = myLineup();
    const problems = [...lineupProblems(state.manual, byId), ...ordersBlocking(lineup, byId, state.hrf.team.tacticalAssistants)];
    $("#error").textContent = "";
    if (problems.length) {
      $("#error").textContent = problems.join(" ");
      $("#error").scrollIntoView({ behavior: "smooth", block: "center" });
      return;
    }
    download(withOrders(lineup, byId));
    if ($("#error").textContent) $("#error").scrollIntoView({ behavior: "smooth", block: "center" });
  });
  initEditor();
  initEditorHint();
  initWeakness();
  initNav();
  initTrainingWeek();
  initPlayerCard();
  initTrainerPage($("#trainerOut"), starsChanged);
  initOrdersPage($("#ordersOut"), {
    lineup: () => myLineup(),
    byId: playersById,
    tacticalAssistants: () => state.hrf?.team.tacticalAssistants ?? 0,
    opponent: () => {
      const m = state.match;
      const hrf = state.hrf;
      if (!m || !hrf || !state.ho) return null;
      const home = m.homeId === hrf.team.teamId;
      return { name: home ? m.awayName : m.homeName, players: teamPlayers(state.ho, home ? m.awayId : m.homeId) };
    },
    subContext: () => ({
      training: state.hrf ? TRAININGS[state.hrf.team.trainingType] : undefined,
      week: state.week?.played,
      matchType: Number($<HTMLSelectElement>("#matchType").value) || 1,
      noTrain: state.noTrain,
      protect: protectedStarters(),
      shares: sharedSlots(state.manual),
    }),
    changed: () => {
      if (state.league) {
        $("#pitchOut").innerHTML = editPitch();
        drawFlow();
        renderExplain();
      }
      const info = document.querySelector("#ordersInfo");
      if (info && state.hrf) info.textContent = ordersSummary(myLineup(), playersById());
    },
  });
  initHistory(() => state.folder);
  $("#dlFriendly").addEventListener("click", () => {
    const x = secondLineup();
    if (x) download(x.lineup, x.kind);
  });
  // Countdown und Datenstand jede Minute auffrischen
  setInterval(() => state.hrf && (renderHero(), renderDataChip()), 60_000);
  initFolder();
}

/** Hell/Dunkel: ohne gespeicherte Wahl folgt die App dem System. */
function initTheme() {
  const KEY = "tophatt.theme";
  const root = document.documentElement;
  const sysDark = () => window.matchMedia?.("(prefers-color-scheme: dark)").matches ?? false;
  const current = () => (root.dataset.theme === "light" || root.dataset.theme === "dark" ? root.dataset.theme : sysDark() ? "dark" : "light");
  const btn = $<HTMLButtonElement>("#themeBtn");
  const label = () => {
    const next = current() === "dark" ? "hellen" : "dunklen";
    btn.title = `Zum ${next} Modus wechseln`;
    btn.setAttribute("aria-label", btn.title);
  };
  btn.addEventListener("click", () => {
    const next = current() === "dark" ? "light" : "dark";
    root.dataset.theme = next;
    writeText(KEY, next);
    label();
  });
  window.matchMedia?.("(prefers-color-scheme: dark)").addEventListener?.("change", label);
  label();
}

/** Build-Stempel neben dem Logo: Version und Commit, Tooltip mit Branch und Zeiten; gelb, wenn nicht von main oder mit lokalen Änderungen gebaut. */
function renderBuildTag() {
  if (!BUILD) return;
  const tag = $("#buildTag");
  const fmt = (d: Date) => d.toLocaleString(loc(), { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });
  const b = buildLabel(BUILD, fmt);
  tag.textContent = b.text;
  tag.title = b.title.map((l) => translateText(l)).join("\n");
  tag.classList.toggle("warn", b.warn);
  tag.hidden = false;
  // Auf dem Handy steht der Stempel im Menü statt in der Kopfzeile
  const nav = $("#navBuildTag");
  nav.textContent = tag.textContent;
  nav.title = tag.title;
  nav.className = tag.className + " navbuild";
  nav.hidden = false;
}

/** Sprachumschalter: Wahl wird gespeichert, ohne Wahl gilt die Browsersprache, sonst Deutsch. */
function initLang() {
  const sel = $<HTMLSelectElement>("#langSel");
  // Auf dem Handy nur das Kürzel (DE, EN …), damit die Kopfzeile in die Breite passt
  const narrow = window.matchMedia?.("(max-width:600px)");
  const label = () => {
    sel.innerHTML = LANGS.map((l) => `<option value="${l.code}" lang="${l.code}">${narrow?.matches ? l.code.toUpperCase() : l.name}</option>`).join("");
    sel.value = currentLang();
  };
  label();
  narrow?.addEventListener?.("change", label);
  sel.addEventListener("change", () => {
    setLang(sel.value as Lang, () => {
      renderBuildTag();
      if (!state.hrf) return;
      render();
      renderPlayerCard();
    });
  });
}

/** Bedienhinweis nur zeigen, bis das Feld einmal bearbeitet wurde. */
function initEditorHint() {
  const KEY = "tophatt.editorHintSeen";
  const hint = $("#editorHint");
  const seen = readText(KEY) === "1";
  hint.hidden = seen;
  if (seen) return;
  const done = () => {
    hint.hidden = true;
    writeText(KEY, "1");
  };
  for (const id of ["#pitchOut", "#poolOut"]) {
    $(id).addEventListener("drop", done, { once: true });
    $(id).addEventListener("click", (e) => { if ((e.target as HTMLElement).closest(".slot,.bslot,.pl,[data-pid]")) done(); });
  }
}

/** Speichern ohne Scrollen: Knopf in der Kopfzeile, auf dem Handy als Leiste unten. */


/** Funktionen aus main.ts, die herausgelöste Seiten über app.… aufrufen */
const forgottenCount = () => forgottenNames?.length ?? null;
/** Einschätzung wie im Banner der Übersicht; null ohne Gegnerdaten */
const opponentVerdict = () => (state.opponent && state.league ? matchVerdict() : null);
const hooks = { closedWeek, compute, countdown, forgottenCount, opponentVerdict, ourSide, weekStepsNow, refreshFriendly, render, renderAdvice, renderFriendly, renderHero, renderMatchup, renderOpponent, renderPlan, renderTiles, renderWeekPlan, traineeAlert };
export type Hooks = typeof hooks;
Object.assign(app, hooks);

startI18n();
init();
