// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright © 2026 michelix
// Gemeinsame Helfer für HTML, das als Text zusammengesetzt wird.

const ENTITIES: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };

/** Text für innerHTML und Attribute (in "…" oder '…') unschädlich machen. */
export const esc = (s: string): string => String(s).replace(/[&<>"']/g, (c) => ENTITIES[c]);
