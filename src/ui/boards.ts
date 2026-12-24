// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright © 2026 michelix
// Anzeigetafeln auf allen Seiten, im Stil des Gegner-Checks: oben auf jeder Seite das Wichtigste groß als Punktmatrix,
// darunter eine Zeile mit Einzelheiten, dazu die Kennzahlen der Kacheln als kleine LED-Anzeigen.
// Die Seiten melden nur ihren Inhalt (setBoard); gezeichnet wird hier.

import { LED_AMBER, LED_CYAN, LED_GREEN, LED_RED, LED_WHITE, Led, type LedPart } from "./led";
import { t, translateText } from "./i18n";
import { motionOff } from "./skin";

export interface BoardPart {
  text: string;
  color?: string;
  /** Eigenname: nicht übersetzen */
  raw?: boolean;
}

export interface BoardContent {
  head: BoardPart[];
  /** Einzelheiten der zweiten Zeile (deutsch), leere fallen weg */
  ticker: (string | BoardPart)[];
  /** rechts in der zweiten Zeile: Countdown bis zu diesem Zeitpunkt oder ein fester Text */
  until?: Date | null;
  right?: string;
}

interface Board {
  el: HTMLElement;
  head: Led;
  ticker: Led;
  line: string;
  content: BoardContent;
}

const boards = new Map<string, Board>();
let current = "";
let raf = 0;

const say = (p: BoardPart) => (p.raw ? p.text : translateText(p.text));

/** Restzeit bis zu einem Termin, sekundengenau: „2 Tage 04:54:01“ */
export function countdownLed(d: Date): string {
  const s = Math.floor((d.getTime() - Date.now()) / 1000);
  if (s <= 0) return t("läuft oder ist vorbei");
  const z = (x: number) => String(Math.floor(x)).padStart(2, "0");
  const days = Math.floor(s / 86400);
  const clock = `${z((s % 86400) / 3600)}:${z((s % 3600) / 60)}:${z(s % 60)}`;
  return days ? `${days === 1 ? t("1 Tag") : t("{0} Tage", days)} ${clock}` : clock;
}

/** Inhalt der Tafel einer Seite setzen; null entfernt sie. Ohne `host` steht sie unter der Überschrift der Seite. */
export function setBoard(view: string, content: BoardContent | null, host?: HTMLElement | null) {
  let b = boards.get(view);
  if (!content) {
    b?.el.remove();
    boards.delete(view);
    return;
  }
  if (!b) {
    const el = document.createElement("div");
    el.className = "op-board page-board";
    el.setAttribute("role", "img");
    // Texte kommen schon übersetzt an
    el.setAttribute("data-no-i18n", "");
    const rows = [0, 1, 2].map(() => el.appendChild(document.createElement("div")));
    rows[2].className = "page-board-text";
    b = { el, head: new Led(rows[0], [6, 2.5], true), ticker: new Led(rows[1], [3, 2]), line: "", content };
    boards.set(view, b);
  }
  b.content = content;
  const items = content.ticker.map((x) => (typeof x === "string" ? { text: x } : x)).filter((x) => x.text);
  const line = items.map(say).join(" · ");
  b.head.set(content.head.map((p): LedPart => ({ text: say(p), color: p.color ?? LED_AMBER })));
  b.ticker.set(line, content.right ? { text: translateText(content.right), color: LED_AMBER } : null);
  b.line = line;
  // ohne Bewegung läuft zu langer Text nicht durch: dann steht er noch einmal als Text darunter
  b.el.lastElementChild!.textContent = content.head.map(say).join("");
  b.el.setAttribute("aria-label", `${content.head.map(say).join("")}. ${line}`);
  if (host) {
    if (b.el.parentElement !== host) host.replaceChildren(b.el);
  } else if (!b.el.isConnected) document.querySelector(`#${view} > header`)?.after(b.el);
  schedule();
}

function frame(now: number) {
  raf = 0;
  const b = boards.get(current);
  if (!b || !b.el.isConnected) return;
  if (b.content.until) b.ticker.set(b.line, { text: countdownLed(b.content.until), color: LED_AMBER });
  const moving = !motionOff();
  b.head.draw(now, moving);
  b.ticker.draw(now, moving);
  b.el.classList.toggle("cut", !moving && b.head.overflowing);
  // ohne Uhr und Laufschrift steht das Bild: erst wieder zeichnen, wenn sich etwas ändert
  if (b.content.until || (moving && (b.head.overflowing || b.ticker.overflowing))) schedule();
}

function schedule() {
  if (!raf) raf = requestAnimationFrame(frame);
}

// --- Kennzahlen der Kacheln ---------------------------------------------------------------

const VALUES = ".tile .v, .hkpi b, .tr-kpi .v, .hero .big";
const values = new Map<HTMLElement, { led: Led; src: HTMLElement }>();

/** Farbe nach Aussage der Kachel: grün gut, rot schlecht, sonst Bernstein */
function valueColor(el: HTMLElement): string {
  if (el.closest(".neg")) return LED_RED;
  if (el.closest(".pos")) return LED_GREEN;
  return el.closest(".hero") ? LED_CYAN : LED_AMBER;
}

/** Der Text bleibt für Screenreader und die Übersetzung im DOM, sichtbar ist die LED-Anzeige. */
function drawValues() {
  for (const el of values.keys()) if (!el.isConnected || !el.querySelector(".led")) values.delete(el);
  for (const el of Array.from(document.querySelectorAll<HTMLElement>(VALUES))) {
    if (!el.clientWidth) continue;
    let v = values.get(el);
    if (!v) {
      const src = document.createElement("span");
      src.className = "led-src";
      const label = el.classList.contains("big") ? el.querySelector("small") : null;
      src.append(...Array.from(el.childNodes).filter((n) => n !== label));
      const box = document.createElement("span");
      el.prepend(src, box);
      v = { led: new Led(box, [2.5, 1.5]), src };
      values.set(el, v);
    }
    v.led.set([{ text: (v.src.textContent ?? "").trim(), color: valueColor(el) }]);
    v.led.draw(0, false);
    // passt nicht in eine Zeile: lieber lesbarer Text als abgeschnittene Punkte
    el.classList.toggle("led-long", v.led.overflowing);
  }
}

let pending = false;
function valuesSoon() {
  if (pending) return;
  pending = true;
  requestAnimationFrame(() => {
    pending = false;
    drawValues();
  });
}

// --- Einstieg -----------------------------------------------------------------------------

export function showBoard(view: string) {
  current = view;
  schedule();
  valuesSoon();
}

export function initBoards() {
  new MutationObserver(valuesSoon).observe(document.querySelector("#app")!, { subtree: true, childList: true, characterData: true });
  window.addEventListener("resize", () => {
    schedule();
    valuesSoon();
  });
}

export { LED_AMBER, LED_CYAN, LED_GREEN, LED_RED, LED_WHITE };
