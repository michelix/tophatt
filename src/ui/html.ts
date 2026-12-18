// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright © 2026 michelix
// Gemeinsame Helfer für HTML, das als Text zusammengesetzt wird.

import { fixed } from "../core/locale";
import { ratingParts } from "../core/rating";

const ENTITIES: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };

/** Text für innerHTML und Attribute (in "…" oder '…') unschädlich machen. */
export const esc = (s: string): string => String(s).replace(/[&<>"']/g, (c) => ENTITIES[c]);

/** Ampel-Chip (gut, Warnung, ernst, kritisch) mit Symbol und Text */
export const statusChip = (cls: "good" | "warning" | "serious" | "critical", label: string, icon: string) => `<span class="status ${cls}"><i>${icon}</i>${esc(label)}</span>`;

/** Fertiges HTML, das beim Einsetzen in html`…` nicht noch einmal maskiert wird. */
/** Hattrick-Bewertung als Wort, Unterstufe und Zahl klein daneben: „schwach  hoch · 4,50“ */
export const ratingHtml = (value: number) => {
  const { name, sub } = ratingParts(value);
  return `<span class="rword"><b>${name}</b> <small><span>${sub}</span> · ${fixed(value, 2)}</small></span>`;
};

export class Html {
  constructor(readonly value: string) {}
  toString() {
    return this.value;
  }
}

/** Bewusst ungeprüftes HTML (eigene feste Bausteine, nie Text aus Dateien). */
export const raw = (s: string) => new Html(s);

type Part = Html | string | number | boolean | null | undefined | readonly Part[];

function part(v: Part): string {
  if (v === null || v === undefined || v === false || v === true) return "";
  if (v instanceof Html) return v.value;
  if (Array.isArray(v)) return v.map(part).join("");
  return esc(String(v));
}

/**
 * HTML-Vorlage, die eingesetzte Werte selbst maskiert: html`<b>${name}</b>`.
 * Texte und Zahlen werden maskiert, Html bleibt, Listen werden aneinandergehängt,
 * null/undefined/true/false ergeben nichts (für `${cond && html`…`}`).
 */
export function html(strings: TemplateStringsArray, ...values: Part[]): Html {
  let out = strings[0];
  for (let i = 0; i < values.length; i++) out += part(values[i]) + strings[i + 1];
  return new Html(out);
}

/** Liste mit Trenner, z. B. joinHtml(gründe, " · ") */
export const joinHtml = (items: readonly Part[], sep: Part = "") => new Html(items.map(part).join(part(sep)));
