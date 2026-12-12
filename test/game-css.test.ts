// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright © 2026 michelix
// Der Spielmodus darf die klassische Ansicht nicht verändern: Jede Regel steht unter data-skin="game".
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const css = readFileSync(new URL("../src/ui/game.css", import.meta.url), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");

/** Blöcke der obersten Ebene als [Kopf, Inhalt] */
function blocks(s: string): [string, string][] {
  const out: [string, string][] = [];
  let depth = 0;
  let head = "";
  let start = 0;
  for (let i = 0, from = 0; i < s.length; i++) {
    if (s[i] === "{" && depth++ === 0) {
      head = s.slice(from, i).trim();
      start = i + 1;
    } else if (s[i] === "}" && --depth === 0) {
      out.push([head, s.slice(start, i)]);
      from = i + 1;
    }
  }
  expect(depth).toBe(0);
  return out;
}

const scoped = ([head, body]: [string, string]): boolean =>
  head.startsWith("@media") ? blocks(body).every(scoped) : head.startsWith("@keyframes g-") || (head.startsWith(':root[data-skin="game"]') && !head.includes(","));

describe("game.css", () => {
  it("gilt nur im Spielmodus", () => {
    const all = blocks(css);
    expect(all.length).toBeGreaterThan(8);
    expect(all.filter((b) => !scoped(b)).map((b) => b[0])).toEqual([]);
  });
  it("lädt nichts von außen", () => {
    expect(css).not.toMatch(/@import|url\(/);
  });
});
