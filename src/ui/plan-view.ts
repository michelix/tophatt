// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright © 2026 michelix
// Seite Kaderplanung: ganzer Kader mit Rollen, Bedarf je Mannschaftsteil, Schritte, Zeitleiste der Stammbesetzung.

import { ROLE_DE, type SquadPlan, type SquadRole, type PlannedPlayer, B_SIZE, USABLE_BACKUP, TALENT_MAX_AGE, TALENT_SHARE } from "../core/squadplan";
import { GROUP_SHORT, type GroupPlan, BACKUP_SHARE } from "../core/squad";
import { fixed, loc } from "../core/locale";
import { STAR_MAX_AGE } from "../core/trainees";
import { esc } from "./html";

export type PlanFilter = SquadRole | "all";

const euro = (v: number) => `${Math.round(v).toLocaleString(loc())} €`;
const de1 = (x: number) => fixed(x, 1);
const ROLE_ORDER: SquadRole[] = ["starter", "backup", "bsquad", "talent", "coach", "surplus"];
/** Die Ersatzleute spielen im Freundschaftsspiel mit, gehören also auch zum B-Kader; künftige Trainer zählen mit jeder Rolle */
const inFilter = (x: PlannedPlayer, f: PlanFilter) => f === "all" || x.role === f || (f === "bsquad" && x.role === "backup") || (f === "coach" && x.futureCoach);
const STATUS: Record<string, [string, string, string]> = {
  gap: ["critical", "!", "Lücke"],
  thin: ["warning", "–", "dünn"],
  ok: ["good", "✓", "passt"],
  crowded: ["serious", "+", "zu viele"],
};
const ACTION_ICON: Record<string, string> = { fill: "!", successor: "↻", sell: "€", develop: "↑", coach: "T" };

/** Name als Link: öffnet die Spielerkarte (globaler Klick auf `data-detail`) */
const nameLink = (id: number, text: string) => `<button type="button" class="linkbtn pname-link" data-detail="${id}">${esc(text)}</button>`;
const lastName = (name: string) => name.split(" ").slice(-1)[0];
/** Talent, das noch keinen Trainingsplatz hat (zählt nur mit vollem Training) */
const needsSlot = (x: PlannedPlayer) => x.role === "talent" && !x.trainingSlot && x.laterTrained !== undefined && x.laterTrained > x.later;
const noSlotHint = (x: PlannedPlayer) => (needsSlot(x) ? ` <span class="sp-noslot" title="${esc("Talent nur mit Training: in den B-Kader nehmen oder ihm einen Stern geben")}">kein Trainingsplatz</span>` : "");
/** Künftiger Trainer, der gerade eine andere Rolle hat: Kennzeichen am Namen */
export const coachHint = (x: PlannedPlayer) => {
  if (x.coachSuggested) return ` <span class="sp-coach sugg" title="Vorschlag von TopHatt: auf der Spielerkarte übernehmen oder ablehnen">Trainer-Vorschlag</span>`;
  return x.futureCoach && x.role !== "coach" ? ` <span class="sp-coach" title="Vorgemerkte Spieler gelten in der Kaderplanung nie als überzählig.">${ROLE_DE.coach}</span>` : "";
};
const trainedNote = (x: PlannedPlayer) => (x.laterTrained !== undefined && x.laterTrained > x.later + 0.005 ? ` <span class="sub">mit Training ${de1(x.laterTrained)}</span>` : "");

const roleChip = (r: SquadRole) => `<span class="sp-role ${r}">${ROLE_DE[r]}${r === "backup" ? ` <span class="sp-b" title="Spielt auch im B-Kader (Freundschaftsspiel)">· B</span>` : ""}</span>`;
type StarFn = (id: number, click?: boolean) => string;
let star: StarFn = () => "";
let slot: (id: number) => string = () => "";

export interface PlanUi {
  /** Trainee-Sterne am Namen (mit `click` als Knopf) */
  star?: StarFn;
  /** Zeichen für einen Trainingsplatz in dieser Woche */
  slot?: (id: number) => string;
  /** Block „Trainingsplätze dieser Woche“ */
  week?: string;
  /** Trainees (Spieler mit Sternen), stärkste zuerst */
  trainees?: { id: number; name: string; stars: number }[];
}

function trend(now: number, later: number): string {
  if (!now) return "";
  const d = later / now - 1;
  if (Math.abs(d) < 0.03) return `<span class="muted">±0 %</span>`;
  return `<span class="${d > 0 ? "up" : "down"}">${d > 0 ? "+" : ""}${Math.round(d * 100)} %</span>`;
}

/** Balken heute (voll) und in zwei Saisons (Umriss), gemessen am Stärksten der Gruppe */
function bar(x: PlannedPlayer, max: number): string {
  const w = (v: number) => `${Math.max(2, Math.min(100, (v / max) * 100)).toFixed(1)}%`;
  return `<span class="sp-bar" title="heute ${de1(x.now)}, in zwei Saisons ${de1(x.later)}"><i class="now" style="width:${w(x.now)}"></i><i class="later" style="width:${w(x.later)}"></i></span>`;
}

function groupCard(g: SquadPlan["groups"][number]): string {
  const [cls, icon, label] = STATUS[g.status];
  const members = [...g.starters, ...g.backups, ...g.bsquad, ...g.talents, ...g.coaches, ...g.surplus];
  const max = Math.max(1e-6, ...members.flatMap((m) => [m.now, m.later]));
  const rows = members
    .map(
      (m) => `<li class="${m.role}${m.player.injury > 0 ? " hurt" : ""}">
        ${roleChip(m.role)}
        <span class="sp-name" title="${esc(m.player.name)}">${star(m.player.id)}${nameLink(m.player.id, lastName(m.player.name))} <span class="muted">${m.player.age} J.</span>${m.player.injury > 0 ? ` <span class="down" title="verletzt">✚${m.player.injury}</span>` : ""}${coachHint(m)}${noSlotHint(m)}</span>
        ${bar(m, max)}
        <span class="sp-val">${de1(m.now)} → ${de1(m.later)}${m.laterTrained !== undefined && m.laterTrained > m.later + 0.005 ? ` <span class="sub" title="mit vollem Training">(${de1(m.laterTrained)})</span>` : ""}</span>
      </li>`,
    )
    .join("");
  return `<article class="sp-group ${g.status}">
    <header><h4>${esc(g.name)}</h4><span class="status ${cls}"><i>${icon}</i>${label}</span></header>
    <div class="sp-count"><b>${members.length} Spieler</b> · ${g.places} ${g.places === 1 ? "Platz" : "Plätze"} · Soll ${g.target}</div>
    <div class="sub">Stammspieler ${de1(g.strengthNow)} → ${de1(g.strengthLater)} in zwei Saisons ${trend(g.strengthNow, g.strengthLater)}</div>
    <ul class="sp-list">${rows}</ul>
  </article>`;
}

function timeline(P: GroupPlan[]): string {
  if (!P.length) return "";
  const backupHtml = (b: GroupPlan["horizons"][number]["backup"]) => {
    if (!b) return `<br><span class="down">Ersatz: keiner</span>`;
    return `<br><span class="${b.share >= BACKUP_SHARE ? "muted" : "down"}">Ersatz: ${esc(b.name.split(" ").slice(-1)[0])} (${de1(b.value)}, ${Math.round(b.share * 100)} %)</span>`;
  };
  const cell = (h: GroupPlan["horizons"][number], base: number, i: number) =>
    `<td class="st"><span class="val">${de1(h.average)}</span>${i ? ` ${trend(base, h.average)}` : ""}<br>${h.starters.map((e) => `${esc(e.name.split(" ").slice(-1)[0])} <span class="muted">${e.age}</span>`).join(", ")}${backupHtml(h.backup)}</td>`;
  return `<details class="sp-timeline"><summary>Stammbesetzung jetzt, in einer und in zwei Saisons</summary>
    <div class="scroll"><table class="plan"><thead><tr><th>Mannschaftsteil</th><th>Jetzt</th><th>In 1 Saison</th><th>In 2 Saisons</th><th>Bewertung</th></tr></thead><tbody>
    ${P.map((g) => `<tr><td><b>${esc(g.name)}</b><br><span class="muted">${g.needed} ${g.needed === 1 ? "Platz" : "Plätze"}</span></td>${g.horizons.map((h, i) => cell(h, g.horizons[0].average, i)).join("")}<td><span class="sub">${esc(g.note)}</span></td></tr>`).join("")}
    </tbody></table></div>
    <p class="sub">Später bleiben die Stammspieler auf ihren Plätzen, bis ein anderer Spieler dort stärker ist und als Nachfolger übernimmt. Ersatz: je Mannschaftsteil einer, Prozent im Vergleich zum schwächsten Stammspieler, gleichwertig ab ${Math.round(BACKUP_SHARE * 100)} %.</p>
  </details>`;
}

export function planViewHtml(plan: SquadPlan, timelinePlans: GroupPlan[], basis: string, filter: PlanFilter, ui: PlanUi = {}): string {
  star = ui.star ?? (() => "");
  slot = ui.slot ?? (() => "");
  const byId = new Map(plan.players.map((x) => [x.player.id, x.player.name]));
  const playerName = (id: number): [number, string] | null => (byId.has(id) ? [id, byId.get(id)!] : null);
  const count = (r: SquadRole) => plan.players.filter((x) => x.role === r).length;
  const inTab = (f: PlanFilter) => plan.players.filter((x) => inFilter(x, f)).length;
  const surplus = count("surplus");
  const gaps = plan.groups.filter((g) => g.missing > 0);
  const tile = (k: string, v: string, sub: string, cls = "") => `<div class="tile fin-tile ${cls}"><div class="k">${k}</div><div class="v">${v}</div><div class="sub">${sub}</div></div>`;
  const trainees = ui.trainees ?? [];
  const kpis = `<div class="tiles show sp-kpis">
    ${tile("Kader", `${plan.size} Spieler`, `Bedarf ${plan.target}: ${plan.places} in der Liga, ${plan.target - plan.places} im B-Kader (Ersatz und Trainees)`, plan.size > plan.target + 2 ? "neg" : "")}
    ${tile("Überzählig", String(surplus), surplus ? `${euro(plan.surplusSalary)} Gehalt pro Woche` : "jeder hat eine Rolle", surplus ? "neg" : "pos")}
    ${tile("Lücken", String(gaps.reduce((s, g) => s + g.missing, 0)), gaps.length ? gaps.map((g) => esc(g.name)).join(", ") : "alle Mannschaftsteile mit Ersatz", gaps.length ? "neg" : "pos")}
    ${tile("Trainees", String(trainees.length), trainees.length ? trainees.map((x) => `${"★".repeat(x.stars)} ${nameLink(x.id, lastName(x.name))}`).join(", ") : "keine Sterne vergeben")}
    ${tile("Ø Alter", `${fixed(plan.averageAge, 1)} J.`, `Gehalt gesamt ${euro(plan.salary)} pro Woche`)}
  </div>`;

  const actions = plan.actions.length
    ? `<ol class="sp-actions">${plan.actions
        .map((a) => `<li class="${a.kind}"><i aria-hidden="true">${ACTION_ICON[a.kind]}</i><div><b>${esc(a.title)}</b><span class="sub">${esc(a.text)}</span>${a.players.length ? `<span class="sp-who">${a.players.map((id) => playerName(id)).filter((x): x is [number, string] => !!x).map(([id, n]) => nameLink(id, n)).join(" · ")}</span>` : ""}${a.kind === "fill" ? ` <a class="linkbtn" href="#transfers" data-profile="${a.group ?? ""}">Suchprofil ansehen</a>` : ""}</div></li>`)
        .join("")}</ol>`
    : `<p class="muted">Nichts zu tun: Jeder Mannschaftsteil hat Ersatz, niemand ist überzählig.</p>`;

  const groups = `<div class="sp-groups">${plan.groups.map(groupCard).join("")}</div>`;

  const tabs = (["all", ...ROLE_ORDER] as PlanFilter[]).filter((f) => f !== "coach" || inTab("coach") > 0);
  const seg = `<div class="seg sp-filter" role="group" aria-label="Rolle">${tabs
    .map((f) => `<button type="button" data-planfilter="${f}" class="${f === filter ? "on" : ""}" aria-pressed="${f === filter}">${f === "all" ? "Alle" : ROLE_DE[f]} (${inTab(f)})</button>`)
    .join("")}</div>`;
  const rows = plan.players
    .filter((x) => inFilter(x, filter))
    .sort((a, b) => ROLE_ORDER.indexOf(a.role) - ROLE_ORDER.indexOf(b.role) || b.later - a.later)
    .map(
      (x) => `<tr class="${x.role}"><td><b>${nameLink(x.player.id, x.player.name)}</b> ${star(x.player.id, true)}${slot(x.player.id)}${coachHint(x)}${noSlotHint(x)}</td><td class="num">${x.player.age}</td><td>${GROUP_SHORT[x.group]}</td><td>${roleChip(x.role)}</td>
        <td class="num">${de1(x.now)}</td><td class="num">${de1(x.later)} ${trend(x.now, x.later)}${trainedNote(x)}</td><td class="num">${euro(x.player.salary)}</td><td class="sub">${esc(x.reason)}</td></tr>`,
    )
    .join("");
  const table = `<div class="scroll"><table class="sp-table"><thead><tr><th>Spieler</th><th class="num">Alter</th><th>Teil</th><th>Rolle</th><th class="num">Stärke</th><th class="num">In 2 Saisons</th><th class="num">Gehalt</th><th>Warum</th></tr></thead><tbody>${rows}</tbody></table></div>`;

  return `${kpis}
    <h3>Was zu tun ist</h3>${actions}
    <h3>Trainingswoche</h3>
    <div class="sp-apply"><button type="button" class="btn primary" data-planapply>Einteilung für die Trainingswoche übernehmen</button><span class="sub">Stammspieler → A, Ersatz und B-Kader → B, alle anderen → –. Eigene Sterne gehen zurück auf den Vorschlag.</span></div>
    ${ui.week ?? ""}
    <h3>Bedarf je Mannschaftsteil</h3>
    <p class="sub">Jeder Spieler steht einmal, dort, wo er gebraucht wird. Balken: heute (voll) und in zwei Saisons (Umriss).</p>
    ${groups}
    <h3>Alle Spieler</h3>${seg}${table}
    ${timeline(timelinePlans)}
    <p class="sub">Berechnet nach ${esc(basis)}. Soll je Mannschaftsteil: Plätze plus ein Ersatz, denn in Hattrick ermüdet niemand, Ersatz braucht es nur bei Verletzung oder Sperre. Ersatz ist, wer heute mindestens ${Math.round(USABLE_BACKUP * 100)} % des schwächsten Stammspielers erreicht, jeder nur einmal. B-Kader: ${B_SIZE} Spieler fürs Freundschaftsspiel (nur in Wochen ohne Pokalspiel), der Ersatz und ein Torwart gehören dazu, die übrigen Plätze bekommen die Spieler mit dem größten Nutzen aus dem aktuellen Training, wie in der Trainingswoche; eigene Zuordnungen und „Nicht trainieren“ von dort gelten auch hier. Talent: bis ${TALENT_MAX_AGE} Jahre und in zwei Saisons mindestens ${Math.round(TALENT_SHARE * 100)} % der Stammspieler. Überzählig: weder Stamm, Ersatz, B-Kader noch Talent. Stärke = HO-Positionsstärke, in zwei Saisons mit Training und Altersabbau wie in der Spielerentwicklung.</p>
    <p class="sub">Talente bis ${TALENT_MAX_AGE} Jahre werden mit vollem Training im aktuellen Vereinstraining gerechnet (außer „Nicht trainieren“). „kein Trainingsplatz“: Er wird nur mit Training so gut, bekommt aber noch keins; nimm ihn in den B-Kader oder gib ihm einen Stern. Zahl in Klammern bzw. „mit Training“: Stärke in zwei Saisons mit vollem Training.</p>
    <p class="sub">Trainee-Sterne: ☆ = Vorschlag. So viele Spieler bis ${STAR_MAX_AGE} Jahre, wie es pro Woche volle Trainingsplätze gibt, gereiht danach, wo die trainierte Fertigkeit nach einer Saison vollem Training steht: das beste Drittel ★★★, dann ★★, dann ★. ★ = von dir gesetzt; ein Klick auf die Sterne schaltet weiter. Mehr Sterne bekommen im Freundschaftsspiel zuerst einen Trainingsplatz. Künftiger Trainer: in der Trainer-Planung als Trainer aus dem Kader gewählt oder auf der Spielerkarte markiert; er ist nie überzählig. Trainer-Vorschlag: Hast du keinen gewählt, schlägt TopHatt den Spieler vor, der eine höhere Trainerstufe erreicht als dein jetziger Trainer; bei gleicher Stufe zählt die bessere Führung.</p>`;
}
