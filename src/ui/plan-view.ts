// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright © 2026 michelix
// Seite Kaderplanung: ganzer Kader mit Rollen, Bedarf je Mannschaftsteil, Schritte, Zeitleiste der Stammbesetzung.

import { ROLE_DE, type SquadPlan, type SquadRole, type PlannedPlayer, B_SIZE, USABLE_BACKUP, TALENT_MAX_AGE, TALENT_SHARE, nextStep } from "../core/squadplan";
import { GROUPS, GROUP_DE, GROUP_SHORT, type GroupPlan, BACKUP_SHARE } from "../core/squad";
import { fixed, loc } from "../core/locale";
import { STAR_MAX_AGE } from "../core/trainees";
import type { SquadTier } from "../core/trainingweek";
import { esc } from "./html";

const euro = (v: number) => `${Math.round(v).toLocaleString(loc())} €`;
const de1 = (x: number) => fixed(x, 1);
const STATUS: Record<string, [string, string, string]> = {
  gap: ["critical", "!", "Lücke"],
  thin: ["warning", "–", "dünn"],
  ok: ["good", "✓", "passt"],
  crowded: ["serious", "+", "zu viele"],
};
const ACTION_ICON: Record<string, string> = { lineup: "⇄", fill: "!", successor: "↻", sell: "€", develop: "↑", coach: "T" };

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
/** Talent, das schon eine andere Rolle hat: Kennzeichen am Namen */
export const talentHint = (x: PlannedPlayer) => (x.talent && x.role !== "talent" ? ` <span class="sp-talent">${ROLE_DE.talent}</span>` : "");
/** … und warum er eines ist */
export const talentWhy = (x: PlannedPlayer) =>
  x.talent && x.role !== "talent"
    ? ` <span>${esc(`${x.talent.withTraining ? "Talent: mit Training in zwei Saisons" : "Talent: in zwei Saisons"} ${Math.round(x.talent.share * 100)} % der Stammspieler (${GROUP_DE[x.talent.group]}).`)}</span>`
    : "";
const trainedNote = (x: PlannedPlayer) => (x.laterTrained !== undefined && x.laterTrained > x.later + 0.005 ? ` <span class="sub">mit Training ${de1(x.laterTrained)}</span>` : "");

const roleChip = (r: SquadRole) => `<span class="sp-role ${r}">${ROLE_DE[r]}${r === "backup" ? ` <span class="sp-b" title="Spielt auch im B-Kader (Freundschaftsspiel)">· B</span>` : ""}</span>`;
type StarFn = (id: number, click?: boolean) => string;
let star: StarFn = () => "";

export interface PlanUi {
  /** Trainee-Sterne am Namen (mit `click` als Knopf) */
  star?: StarFn;
  /** Trainingsplatz in dieser Woche (`where`: in welchem Spiel), null = keiner; fehlt ohne Trainingswoche */
  slot?: (id: number) => { full: boolean; where: string } | null;
  /** Sterne eines Spielers (0–3) */
  stars?: (id: number) => number;
  /** Knöpfe B / – */
  tier?: (id: number, tier: SquadTier) => string;
  /** bei so vielen Spielern hast du Sterne oder B-Kader selbst geändert */
  changed?: number;
  /** Block „Trainingsplätze dieser Woche“ */
  week?: string;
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
  const members = [...g.starters, ...g.backups, ...g.bsquad, ...g.talents, ...g.coaches, ...g.injured, ...g.surplus];
  const max = Math.max(1e-6, ...members.flatMap((m) => [m.now, m.later]));
  const rows = members
    .map(
      (m) => `<li class="${m.role}${m.player.injury > 0 ? " hurt" : ""}">
        ${roleChip(m.role)}
        <span class="sp-name" title="${esc(m.player.name)}">${star(m.player.id)}${nameLink(m.player.id, lastName(m.player.name))} <span class="muted">${m.player.age} J.</span>${talentHint(m)}${m.player.injury > 0 ? ` <span class="down" title="verletzt">✚${m.player.injury}</span>` : ""}${coachHint(m)}${noSlotHint(m)}</span>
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

/** Die Kader in der Reihenfolge der Seite: wozu ist er da, wer gehört hinein? */
const SECTIONS: { key: string; title: string; about: string; tier: SquadTier; roles: SquadRole[] }[] = [
  { key: "a", title: "A-Kader", about: "Spielt das Ligaspiel. Das ist deine Liga-Elf aus der Aufstellung.", tier: "A", roles: ["starter"] },
  { key: "b", title: "B-Kader", about: "Spielt das zweite Spiel der Woche: der Ersatz der Liga-Elf, dann Trainees und Talente.", tier: "B", roles: ["backup", "bsquad"] },
  { key: "wait", title: "Warteliste", about: "Talente, für die im B-Kader kein Platz ist.", tier: "R", roles: ["talent"] },
  { key: "hurt", title: "Länger verletzt", about: "Gerade ohne Platz, aber kein Grund zum Verkaufen.", tier: "R", roles: ["injured"] },
  { key: "coach", title: "Künftiger Trainer", about: "Spielt keine Rolle mehr im Kader, wird aber als Trainer gebraucht.", tier: "R", roles: ["coach"] },
  { key: "sell", title: "Abgeben", about: "Wird weder in der Liga noch im zweiten Spiel gebraucht und ist kein Talent.", tier: "R", roles: ["surplus"] },
];

export function planViewHtml(plan: SquadPlan, timelinePlans: GroupPlan[], basis: string, ui: PlanUi = {}): string {
  star = ui.star ?? (() => "");
  const slot = ui.slot;
  const slotCell = (id: number) => {
    const s = slot?.(id);
    return s ? `<span class="sp-slot ${s.full ? "full" : "half"}" title="${esc(s.where)}">${s.full ? "voll" : "halb"}</span>` : `<span class="muted">–</span>`;
  };
  const byId = new Map(plan.players.map((x) => [x.player.id, x.player.name]));
  const playerName = (id: number): [number, string] | null => (byId.has(id) ? [id, byId.get(id)!] : null);
  const inSection = (roles: SquadRole[]) => plan.players.filter((x) => roles.includes(x.role));
  const surplus = inSection(["surplus"]).length;
  const nB = inSection(["backup", "bsquad"]).length;
  const gaps = plan.groups.filter((g) => g.missing > 0);
  const tile = (k: string, v: string, sub: string, cls = "") => `<div class="tile fin-tile ${cls}"><div class="k">${k}</div><div class="v">${v}</div><div class="sub">${sub}</div></div>`;
  const talents = plan.players.filter((x) => x.talent).sort((a, b) => b.talent!.share - a.talent!.share);
  const changed = ui.changed ?? 0;
  const kpis = `<div class="tiles show sp-kpis">
    ${tile("Kader", `${plan.size} Spieler`, `<span>${plan.places} im A-Kader, ${nB} im B-Kader</span><br><span>Ø ${fixed(plan.averageAge, 1)} Jahre, Gehalt ${euro(plan.salary)} pro Woche</span>`)}
    ${tile("Lücken", String(gaps.reduce((s, g) => s + g.missing, 0)), gaps.length ? gaps.map((g) => esc(g.name)).join(", ") : "alle Mannschaftsteile mit Ersatz", gaps.length ? "neg" : "pos")}
    ${tile("Talente", String(talents.length), talents.length ? talents.map((x) => nameLink(x.player.id, lastName(x.player.name))).join(", ") : "keiner kommt nah genug an die Stammspieler", talents.length ? "pos" : "")}
    ${tile("Abgeben", String(surplus), surplus ? `spart ${euro(plan.surplusSalary)} Gehalt pro Woche` : "jeder wird gebraucht", surplus ? "neg" : "pos")}
  </div>`;

  const noTraining = slot ? talents.filter((x) => !slot(x.player.id)) : [];
  const idle = noTraining.length ? `<span class="sub">${esc(`Diese Woche ohne Training: ${noTraining.map((x) => x.player.name).join(", ")}.`)}</span>` : "";
  const actions = plan.actions.length
    ? `<ol class="sp-actions">${plan.actions
        .map((a) => `<li class="${a.kind}"><i aria-hidden="true">${ACTION_ICON[a.kind]}</i><div><b>${esc(a.title)}</b><span class="sub">${esc(a.text)}</span>${a.kind === "develop" ? idle : ""}${a.players.length ? `<span class="sp-who">${a.players.map((id) => playerName(id)).filter((x): x is [number, string] => !!x).map(([id, n]) => nameLink(id, n)).join(" · ")}</span>` : ""}${a.kind === "fill" ? ` <a class="linkbtn" href="#transfers" data-profile="${a.group ?? ""}">Suchprofil ansehen</a>` : ""}${a.kind === "lineup" ? ` <a class="linkbtn" href="#aufstellung">Zur Aufstellung</a>` : ""}</div></li>`)
        .join("")}</ol>`
    : `<p class="muted">Nichts zu tun: Jeder Mannschaftsteil hat Ersatz, niemand ist überzählig.</p>`;

  const row = (x: PlannedPlayer, tier: SquadTier) => `<tr class="${x.role}"><td><b>${nameLink(x.player.id, x.player.name)}</b>${x.player.injury > 0 ? ` <span class="down" title="verletzt">✚${x.player.injury}</span>` : ""}${talentHint(x)}${coachHint(x)}</td>
        <td class="sp-next">${esc(nextStep(x, slot ? (slot(x.player.id) ?? null) : undefined, ui.stars?.(x.player.id) ?? 0))}</td>
        <td class="sp-st">${star(x.player.id, true)}</td>${slot ? `<td class="sp-slot">${slotCell(x.player.id)}</td>` : ""}<td class="num">${x.player.age}</td><td>${GROUP_SHORT[x.group]}</td>
        <td class="num">${de1(x.now)}</td><td class="num">${de1(x.later)} ${trend(x.now, x.later)}${trainedNote(x)}</td>${ui.tier ? `<td class="sp-kd"><span class="kd-seg">${ui.tier(x.player.id, tier)}</span></td>` : ""}</tr>`;
  const head = `<thead><tr><th>Spieler</th><th>Als Nächstes</th><th>Trainee</th>${slot ? "<th>Training diese Woche</th>" : ""}<th class="num">Alter</th><th>Teil</th><th class="num">Stärke</th><th class="num">In 2 Saisons</th>${ui.tier ? "<th>Kader</th>" : ""}</tr></thead>`;
  const order = (x: PlannedPlayer) => GROUPS.indexOf(x.group);
  const sections = SECTIONS.map((s) => {
    const xs = inSection(s.roles);
    if (!xs.length) return "";
    // A-Kader nach Mannschaftsteil, sonst Trainees und Talente zuerst
    xs.sort((a, b) => (s.key === "a" ? order(a) - order(b) : 0) || (ui.stars?.(b.player.id) ?? 0) - (ui.stars?.(a.player.id) ?? 0) || (b.talent?.share ?? 0) - (a.talent?.share ?? 0) || b.now - a.now);
    const size = s.key === "b" ? `${xs.length} von ${B_SIZE}` : String(xs.length);
    return `<section class="sp-sec ${s.key}"><h3>${s.tier === "R" ? "" : `<span class="kd kd-${s.tier}">${s.tier}</span> `}<span>${s.title}</span> <span class="muted">${size}</span></h3><p class="sub">${s.about}</p><div class="scroll"><table class="sp-table">${head}<tbody>${xs.map((x) => row(x, s.tier)).join("")}</tbody></table></div></section>`;
  }).join("");
  const auto = `<div class="sp-stars card"><div><b>TopHatt teilt alle Spieler automatisch ein.</b> <span class="sub">Die Einteilung gilt in der ganzen App, auch für „B-Kader“ in der Aufstellung und für die Trainingswoche. Willst du es anders: B oder – beim Spieler wählen, oder auf die Sterne klicken. Mehr Sterne heißt: zuerst einen Trainingsplatz.</span></div>${
    changed ? `<div class="sp-starsreset"><span>${changed === 1 ? "1 Spieler von dir geändert" : `${changed} Spieler von dir geändert`}</span> <button type="button" class="btn" data-starreset>Alle auf automatisch</button></div>` : ""
  }</div>`;

  return `${kpis}
    <h3>Was zu tun ist</h3>${actions}
    ${auto}
    ${sections}
    ${ui.week ? `<details class="sp-help sp-week"><summary>Trainingsplätze dieser Woche</summary>${ui.week}</details>` : ""}
    <details class="sp-help sp-need"><summary>Bedarf je Mannschaftsteil</summary>
    <p class="sub">Jeder Spieler steht einmal, dort, wo er gebraucht wird. Balken: heute (voll) und in zwei Saisons (Umriss).</p>
    <div class="sp-groups">${plan.groups.map(groupCard).join("")}</div></details>
    ${timeline(timelinePlans)}
    <details class="sp-help sp-how"><summary>So wird gerechnet</summary>
      <p class="sub">Berechnet nach ${esc(basis)}. Stärke = HO-Positionsstärke, in zwei Saisons mit Training und Altersabbau wie in der Spielerentwicklung.</p>
      <dl>
        <dt>Ersatz</dt><dd>Einer je Mannschaftsteil, mit heute mindestens ${Math.round(USABLE_BACKUP * 100)} % des schwächsten Stammspielers.</dd>
        <dt>B-Kader</dt><dd>${B_SIZE} Spieler fürs zweite Spiel der Woche. Zuerst der Ersatz und ein Torwart, dann Trainees nach Sternen, dann Talente, dann wer vom Training am meisten hat. Wer auf „Nicht trainieren“ oder auf der Transferliste steht, kommt nicht dazu.</dd>
        <dt>Talent</dt><dd>Bis ${TALENT_MAX_AGE} Jahre und mit vollem Training in zwei Saisons mindestens ${Math.round(TALENT_SHARE * 100)} % der Stammspieler. Talent kann auch sein, wer schon Stammspieler, Ersatz oder im B-Kader ist.</dd>
        <dt>Trainee</dt><dd>Bis ${STAR_MAX_AGE} Jahre. Es gibt so viele Trainees wie volle Trainingsplätze pro Woche, gereiht nach der trainierten Fertigkeit in einer Saison: das beste Drittel ★★★, dann ★★, dann ★.</dd>
        <dt>Training diese Woche</dt><dd>voll = spielt auf einer Position mit vollem Training. halb = nur teilweise wirksame Position oder zu wenig Minuten. – = kein Training.</dd>
        <dt>Künftiger Trainer</dt><dd>In der Trainer-Planung gewählt oder auf der Spielerkarte vorgemerkt, nie überzählig. Hast du keinen gewählt, schlägt TopHatt den besten Kandidaten vor.</dd>
        <dt>Überzählig</dt><dd>Hat keine dieser Aufgaben, kostet aber Gehalt.</dd>
      </dl>
    </details>`;
}
