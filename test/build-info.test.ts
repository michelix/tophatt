// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright © 2026 michelix
import { describe, expect, it } from "vitest";
import { BUILD, buildLabel, type BuildInfo } from "../src/ui/build-info";

const base: BuildInfo = { version: "1.1.0", commit: "9a3b021", branch: "main", commitDate: "2026-12-05T13:43:52+01:00", dirty: false, builtAt: "2026-12-06T07:10:00Z" };
const fmt = (d: Date) => d.toISOString().slice(0, 10);

describe("Build-Stempel", () => {
  it("ist in Tests (ohne esbuild) nicht gesetzt", () => {
    expect(BUILD).toBeNull();
  });
  it("zeigt Version und Commit, auf main ohne Warnung", () => {
    const l = buildLabel(base, fmt);
    expect(l.text).toBe("v1.1.0 · 9a3b021");
    expect(l.warn).toBe(false);
    expect(l.title).toEqual(["TopHatt 1.1.0", "Commit 9a3b021 vom 2026-12-05", "Branch main", "Gebaut am 2026-12-06"]);
  });
  it("warnt bei anderem Branch und lokalen Änderungen", () => {
    const l = buildLabel({ ...base, branch: "vip-logen", dirty: true }, fmt);
    expect(l.text).toBe("v1.1.0 · vip-logen · 9a3b021*");
    expect(l.warn).toBe(true);
    expect(l.title).toContain("Branch vip-logen (nicht main)");
    expect(l.title).toContain("Mit nicht eingecheckten Änderungen gebaut");
  });
  it("kommt ohne Git aus", () => {
    const l = buildLabel({ ...base, commit: "", branch: "", commitDate: "" }, fmt);
    expect(l.text).toBe("v1.1.0");
    expect(l.title).toEqual(["TopHatt 1.1.0", "Gebaut am 2026-12-06"]);
  });
});
