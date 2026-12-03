// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright © 2026 michelix
import { afterEach, describe, expect, it } from "vitest";
import { onStorageError, readJson, readText, resetStorageReport, writeJson, writeText } from "../src/ui/storage";

const g = globalThis as { localStorage?: unknown };
function fake(full = false) {
  const m = new Map<string, string>();
  g.localStorage = {
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => {
      if (full) throw new DOMException("voll", "QuotaExceededError");
      m.set(k, v);
    },
  };
  return m;
}

afterEach(() => {
  delete g.localStorage;
  resetStorageReport();
});

describe("Browser-Speicher", () => {
  it("liest und schreibt Text und JSON", () => {
    fake();
    expect(writeText("a", "1")).toBe(true);
    expect(readText("a")).toBe("1");
    writeJson("b", { x: [1, 2] });
    expect(readJson("b", null)).toEqual({ x: [1, 2] });
  });
  it("liefert den Ersatzwert bei fehlendem oder kaputtem JSON", () => {
    const m = fake();
    m.set("k", "{kaputt");
    expect(readJson("k", 5)).toBe(5);
    expect(readJson("fehlt", [])).toEqual([]);
  });
  it("übersteht einen gesperrten Speicher", () => {
    expect(readText("a")).toBeNull();
    expect(writeText("a", "1")).toBe(false);
  });
  it("meldet einen vollen Speicher genau einmal", () => {
    fake(true);
    const msgs: string[] = [];
    onStorageError((m) => msgs.push(m));
    expect(writeText("a", "1")).toBe(false);
    expect(writeJson("b", {})).toBe(false);
    expect(msgs).toHaveLength(1);
    expect(msgs[0]).toMatch(/nicht im Browser gespeichert/);
  });
});
