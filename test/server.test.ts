// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright © 2026 michelix
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { request } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
// @ts-expect-error reines JavaScript ohne Typen
import { dataSignature, hostAllowed, originAllowed, safeName, startServer, umzugPage } from "../server.mjs";

describe("Hilfsfunktionen des Servers", () => {
  it("lässt nur schlichte Dateinamen zu", () => {
    expect(safeName("3470023-2026-12-02.hrf")).toBe(true);
    expect(safeName("../geheim.txt")).toBe(false);
    expect(safeName("a\\b")).toBe(false);
    expect(safeName("C:x")).toBe(false);
    expect(safeName("..")).toBe(false);
  });
  it("nimmt nur Anfragen an 127.0.0.1/localhost auf dem eigenen Port an", () => {
    expect(hostAllowed("127.0.0.1:8517", 8517)).toBe(true);
    expect(hostAllowed("localhost:8517", 8517)).toBe(true);
    expect(hostAllowed("evil.example:8517", 8517)).toBe(false);
    expect(hostAllowed(undefined, 8517)).toBe(false);
  });
  it("erlaubt Schreiben nur von der eigenen Seite (oder ohne Origin, z. B. Tests und Werkzeuge)", () => {
    expect(originAllowed(undefined, 8517)).toBe(true);
    expect(originAllowed("http://127.0.0.1:8517", 8517)).toBe(true);
    expect(originAllowed("http://localhost:8517", 8517)).toBe(true);
    expect(originAllowed("null", 8517)).toBe(false);
    expect(originAllowed("https://evil.example", 8517)).toBe(false);
    expect(originAllowed("http://127.0.0.1:9999", 8517)).toBe(false);
  });
  it("ignoriert den Zeitstempel in tophatt-data.json", () => {
    const a = '{\n"format":1,\n"generated":"2026-12-03T08:00:00",\n"x":1}';
    const b = a.replace("08:00:00", "09:15:00");
    expect(dataSignature(a)).toBe(dataSignature(b));
    expect(dataSignature(a)).not.toBe(dataSignature(a.replace('"x":1', '"x":2')));
  });
  it("Umzugsseite führt zur Server-Adresse", () => {
    expect(umzugPage("http://127.0.0.1:8517/", "ab12")).toContain('"http://127.0.0.1:8517/"+"#umzug="+"ab12"+"."');
  });
});

describe("Server", () => {
  let dir: string;
  let htmlDir: string;
  let srv: { port: number; url: string; close(): Promise<void> };
  const get = (path: string, host?: string) =>
    new Promise<{ status: number; body: string }>((resolve, reject) => {
      const req = request({ host: "127.0.0.1", port: srv.port, path, headers: host ? { host } : {} }, (res) => {
        let body = "";
        res.on("data", (c) => (body += c));
        res.on("end", () => resolve({ status: res.statusCode!, body }));
      });
      req.on("error", reject);
      req.end();
    });

  beforeEach(async () => {
    dir = mkdtempSync(join(tmpdir(), "tophatt-test-"));
    writeFileSync(join(dir, "1-2026-12-01.hrf"), "[basics]\n");
    writeFileSync(join(dir, "tophatt-data.json"), '{"generated":"x"}');
    htmlDir = mkdtempSync(join(tmpdir(), "tophatt-html-"));
    const html = join(htmlDir, "tophatt.html");
    writeFileSync(html, "<!doctype html><p>app</p>");
    srv = await startServer({ daten: dir, port: 0, html, quietMs: 50, log: () => {}, umzugToken: "a".repeat(32), umzugMarker: join(htmlDir, ".tophatt-umzug") });
  });
  afterEach(async () => {
    await srv.close();
    rmSync(dir, { recursive: true, force: true });
    rmSync(htmlDir, { recursive: true, force: true });
  });

  it("liefert Seite, Dateiliste und Dateien", async () => {
    expect((await get("/")).body).toContain("app");
    const list = JSON.parse((await get("/api/files")).body) as { name: string }[];
    expect(list.map((f) => f.name).sort()).toEqual(["1-2026-12-01.hrf", "tophatt-data.json"]);
    expect((await get("/api/files/1-2026-12-01.hrf")).body).toBe("[basics]\n");
    expect((await get("/api/files/fehlt.hrf")).status).toBe(404);
    expect((await get("/api/files/..%2Fx")).status).toBe(400);
    expect(JSON.parse((await get("/api/info")).body).app).toBe("tophatt");
  });

  it("weist fremde Hostnamen ab", async () => {
    expect((await get("/api/files", "evil.example")).status).toBe(403);
  });

  it("schreibt nur den Verlauf", async () => {
    const put = (name: string) => fetch(`${srv.url}api/files/${name}`, { method: "PUT", body: "{}" });
    expect((await put("tophatt-verlauf.json")).status).toBe(204);
    expect(readFileSync(join(dir, "tophatt-verlauf.json"), "utf8")).toBe("{}");
    expect((await put("1-2026-12-01.hrf")).status).toBe(403);
  });

  it("speichert keinen kaputten Verlauf", async () => {
    const put = (body: string) => fetch(`${srv.url}api/files/tophatt-verlauf.json`, { method: "PUT", body });
    expect((await put('{"weeks":[]}')).status).toBe(204);
    expect((await put('{"weeks":[')).status).toBe(400);
    expect((await put("null")).status).toBe(400);
    expect(readFileSync(join(dir, "tophatt-verlauf.json"), "utf8")).toBe('{"weeks":[]}');
  });

  it("weist schreibende Anfragen fremder Webseiten ab", async () => {
    const put = (origin: string) => fetch(`${srv.url}api/files/tophatt-verlauf.json`, { method: "PUT", body: "{}", headers: { origin } });
    expect((await put("https://evil.example")).status).toBe(403);
    expect((await put(srv.url.replace(/\/$/, ""))).status).toBe(204);
    const umzug = await fetch(`${srv.url}api/umzug`, { method: "POST", headers: { origin: "https://evil.example" } });
    expect(umzug.status).toBe(403);
  });

  it("übernimmt Einstellungen nur mit dem Einmal-Kennwort des Servers", async () => {
    const post = (body: string) => fetch(`${srv.url}api/umzug`, { method: "POST", body });
    expect((await post("b".repeat(32))).status).toBe(403);
    expect((await post("a".repeat(32))).status).toBe(204);
    expect(readFileSync(join(htmlDir, ".tophatt-umzug"), "utf8")).toMatch(/^\d{4}-/);
    expect((await post("a".repeat(32))).status).toBe(403);
  });

  it("meldet eine neue HRF-Datei, aber keinen neuen Zeitstempel und keinen Verlauf", async () => {
    const ctrl = new AbortController();
    const res = await fetch(`${srv.url}api/events`, { signal: ctrl.signal });
    const reader = res.body!.getReader();
    let seen = "";
    const changes = () => (seen.match(/event: change/g) ?? []).length;
    const pump = (async () => {
      try {
        for (;;) {
          const { value, done } = await reader.read();
          if (done) return;
          seen += new TextDecoder().decode(value);
        }
      } catch {
        /* abgebrochen */
      }
    })();
    const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
    await wait(100);
    writeFileSync(join(dir, "tophatt-data.json"), '{"generated":"y"}');
    writeFileSync(join(dir, "tophatt-verlauf.json"), "{}");
    await wait(400);
    expect(changes()).toBe(0);
    writeFileSync(join(dir, "1-2026-12-02.hrf"), "[basics]\n");
    for (let i = 0; i < 40 && changes() === 0; i++) await wait(50);
    expect(changes()).toBe(1);
    ctrl.abort();
    await pump;
  });
});
