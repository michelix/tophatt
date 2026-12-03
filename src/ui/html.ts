// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright © 2026 michelix
// Gemeinsame Helfer für HTML, das als Text zusammengesetzt wird.

const ENTITIES: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };

/** Text für innerHTML und Attribute (in "…" oder '…') unschädlich machen. */
export const esc = (s: string): string => String(s).replace(/[&<>"']/g, (c) => ENTITIES[c]);

/** Ampel-Chip (gut, Warnung, ernst, kritisch) mit Symbol und Text */
export const statusChip = (cls: "good" | "warning" | "serious" | "critical", label: string, icon: string) => `<span class="status ${cls}"><i>${icon}</i>${esc(label)}</span>`;
