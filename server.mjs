// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright © 2026 michelix
// Kleiner lokaler Server für TopHatt (wird von TopHatt.bat gestartet, braucht nur Node).
// Er liefert dist/tophatt.html aus, stellt den HO-Datenordner (HRF-Dateien, tophatt-data.json)
// unter /api/files bereit und meldet der offenen Seite über /api/events (Server-Sent Events),
// sobald neue Daten da sind. Ändert sich die HO-Datenbank, liest er sie mit TopHattSync neu ein.
// Er lauscht nur auf 127.0.0.1 und schreibt im Datenordner nur tophatt-verlauf.json.

import { spawn } from "node:child_process";
import { createHash, randomBytes } from "node:crypto";
import { existsSync, watch } from "node:fs";
import { mkdtemp, readFile, readdir, rm, stat, writeFile, rename } from "node:fs/promises";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { basename, dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

export const DEFAULT_PORT = 8517;
export const DATA_FILE = "tophatt-data.json";
export const HISTORY_FILE = "tophatt-verlauf.json";
const APP_DIR = dirname(fileURLToPath(import.meta.url));
const MAX_BODY = 50 * 1024 * 1024;

/** Gleiche Regel wie src/ui/folder.ts: HO-Exporte, aber nicht die eigenen …-liga/-pokal/-freundschaft.hrf */
export function isHoExport(name) {
  const n = name.toLowerCase();
  return n.endsWith(".hrf") && !/-(liga|pokal|freundschaft)\.hrf$/.test(n);
}

/** Nur schlichte Dateinamen, keine Pfade. */
export function safeName(name) {
  return typeof name === "string" && name.length > 0 && name.length < 200 && !/[\\/:*?"<>|\0]/.test(name) && name !== "." && name !== "..";
}

/** Schutz gegen DNS-Rebinding: nur Anfragen an localhost/127.0.0.1 auf unserem Port. */
export function hostAllowed(host, port) {
  return host === `127.0.0.1:${port}` || host === `localhost:${port}`;
}

/**
 * Schutz gegen schreibende Anfragen fremder Webseiten (CSRF): Browser schicken bei POST/PUT immer einen
 * Origin-Header mit. Nur die eigene Seite darf schreiben; ohne Origin (Werkzeuge, Tests) ist es erlaubt.
 */
export function originAllowed(origin, port) {
  return origin === undefined || origin === `http://127.0.0.1:${port}` || origin === `http://localhost:${port}`;
}

/** tophatt-data.json ohne den Zeitstempel, damit ein neuer Sync ohne neue Daten nichts auslöst. */
export const dataSignature = (text) => createHash("sha1").update(text.replace(/"generated":"[^"]*"/, "")).digest("hex");

/**
 * Startet den Server.
 * @param {{ daten: string, port?: number, html?: string, db?: string, java?: string, cp?: string,
 *           quietMs?: number, dbQuietMs?: number, log?: (msg: string) => void,
 *           umzugToken?: string, umzugMarker?: string }} opts
 */
export async function startServer(opts) {
  const daten = opts.daten;
  const html = opts.html ?? join(APP_DIR, "dist", "tophatt.html");
  const log = opts.log ?? ((m) => console.log(m));
  const quietMs = opts.quietMs ?? 1500;
  const dbQuietMs = opts.dbQuietMs ?? 5000;
  const clients = new Set();
  let version = 0;
  let port = opts.port ?? DEFAULT_PORT;
  let umzugToken = opts.umzugToken ?? null;

  async function listing() {
    const out = [];
    for (const e of await readdir(daten, { withFileTypes: true })) {
      if (!e.isFile() || !safeName(e.name)) continue;
      try {
        const s = await stat(join(daten, e.name));
        out.push({ name: e.name, lastModified: Math.round(s.mtimeMs), size: s.size });
      } catch {
        /* gerade gelöscht */
      }
    }
    return out;
  }

  /** Fingerabdruck dessen, was die App lädt: HO-Exporte und HO-Daten (ohne Zeitstempel). */
  async function signature() {
    const files = (await listing()).filter((f) => isHoExport(f.name)).map((f) => `${f.name}|${f.lastModified}|${f.size}`).sort();
    let data = "";
    try {
      data = dataSignature(await readFile(join(daten, DATA_FILE), "utf8"));
    } catch {
      /* keine HO-Daten */
    }
    return files.join("\n") + "\n" + data;
  }

  function broadcast() {
    version++;
    const msg = `event: change\ndata: ${JSON.stringify({ version })}\n\n`;
    for (const res of clients) res.write(msg);
  }

  // --- Datenordner beobachten ---------------------------------------------------------
  let lastSig = await signature();
  let timer = null;
  const check = async () => {
    timer = null;
    try {
      const sig = await signature();
      if (sig === lastSig) return;
      lastSig = sig;
      log("Neue Daten im Datenordner, die offene Seite lädt sie.");
      broadcast();
    } catch (e) {
      log(`Datenordner nicht lesbar: ${e.message}`);
    }
  };
  const watchers = [];
  let closed = false;
  /**
   * fs.watch mit Fehlerbehandlung: Ist der Ordner kurz weg (Netzlaufwerk, USB-Stick), stürzt der Server nicht ab,
   * sondern versucht es alle paar Sekunden neu.
   */
  function watchSafe(path, onEvent) {
    const entry = { close() {} };
    const start = () => {
      if (closed) return;
      try {
        const w = watch(path, onEvent);
        entry.close = () => w.close();
        w.on("error", (e) => {
          w.close();
          log(`Ordner ${path} wird nicht mehr beobachtet (${e.message}), neuer Versuch in 5 s.`);
          entry.timer = setTimeout(start, 5000);
        });
        if (entry.failed) {
          entry.failed = false;
          log(`Ordner ${path} wird wieder beobachtet.`);
          onEvent("rename", null);
        }
      } catch (e) {
        if (!entry.failed) log(`Ordner ${path} nicht erreichbar (${e.message}), neuer Versuch in 5 s.`);
        entry.failed = true;
        entry.timer = setTimeout(start, 5000);
      }
    };
    const close = () => {
      clearTimeout(entry.timer);
      entry.close();
    };
    start();
    return { close };
  }
  watchers.push(
    watchSafe(daten, (_ev, name) => {
      if (name && !isHoExport(String(name)) && String(name) !== DATA_FILE) return;
      clearTimeout(timer);
      timer = setTimeout(check, quietMs);
    }),
  );

  // --- HO-Datenbank beobachten und neu einlesen ------------------------------------------
  let dbTimer = null;
  let dbFirst = 0;
  let syncing = false;
  let again = false;
  async function runSync() {
    if (syncing) {
      again = true;
      return;
    }
    syncing = true;
    const tmp = await mkdtemp(join(tmpdir(), "tophatt-sync-"));
    try {
      const out = join(tmp, DATA_FILE);
      const code = await new Promise((resolve) => {
        const p = spawn(opts.java, ["-cp", opts.cp, "TopHattSync", opts.db, out], { stdio: ["ignore", "ignore", "pipe"], windowsHide: true });
        let err = "";
        p.stderr.on("data", (d) => (err += d));
        p.on("error", (e) => resolve(`${e.message}`));
        p.on("close", (c) => resolve(c === 0 ? 0 : err.trim() || `Exit ${c}`));
      });
      if (code !== 0) {
        log(`HO-Daten konnten nicht gelesen werden: ${code}`);
        return;
      }
      const fresh = await readFile(out, "utf8");
      let old = "";
      try {
        old = await readFile(join(daten, DATA_FILE), "utf8");
      } catch {
        /* noch keine */
      }
      if (dataSignature(fresh) === dataSignature(old)) return;
      const target = join(daten, DATA_FILE);
      await writeFile(target + ".tmp", fresh);
      await rename(target + ".tmp", target);
      log("HO-Datenbank geändert, tophatt-data.json neu geschrieben.");
    } catch (e) {
      log(`HO-Daten konnten nicht gelesen werden: ${e.message}`);
    } finally {
      syncing = false;
      await rm(tmp, { recursive: true, force: true }).catch(() => {});
      if (again) {
        again = false;
        void runSync();
      }
    }
  }
  if (opts.db && opts.java && opts.cp && existsSync(opts.db)) {
    watchers.push(
      watchSafe(opts.db, (_ev, name) => {
        if (name && /\.lck$/i.test(String(name))) return;
        // warten, bis HO eine Weile nichts mehr schreibt, aber höchstens 30 s
        const now = Date.now();
        if (!dbTimer) dbFirst = now;
        clearTimeout(dbTimer);
        dbTimer = setTimeout(() => {
          dbTimer = null;
          void runSync();
        }, Math.max(0, Math.min(dbQuietMs, dbFirst + 30000 - now)));
      }),
    );
  }

  // --- HTTP ------------------------------------------------------------------------------
  const send = (res, status, body, type = "text/plain; charset=utf-8") => {
    res.writeHead(status, { "Content-Type": type, "Cache-Control": "no-store" });
    res.end(body);
  };

  const server = createServer(async (req, res) => {
    try {
      if (!hostAllowed(req.headers.host, port)) return send(res, 403, "Nur über 127.0.0.1 erreichbar.");
      if (req.method !== "GET" && req.method !== "HEAD" && !originAllowed(req.headers.origin, port)) return send(res, 403, "Nur die TopHatt-Seite selbst darf schreiben.");
      const url = new URL(req.url, "http://127.0.0.1");
      const path = url.pathname;
      if (req.method === "GET" && (path === "/" || path === "/index.html")) {
        if (!existsSync(html)) return send(res, 500, "dist/tophatt.html fehlt. Im App-Ordner einmal \"npm run build\" ausführen.");
        return send(res, 200, await readFile(html), "text/html; charset=utf-8");
      }
      if (req.method === "GET" && path === "/api/info") {
        return send(res, 200, JSON.stringify({ app: "tophatt", folder: basename(daten), version, sync: watchers.length > 1 }), "application/json");
      }
      if (req.method === "GET" && path === "/api/files") return send(res, 200, JSON.stringify(await listing()), "application/json");
      if (path.startsWith("/api/files/")) {
        const name = decodeURIComponent(path.slice("/api/files/".length));
        if (!safeName(name)) return send(res, 400, "Ungültiger Dateiname.");
        const file = join(daten, name);
        if (req.method === "GET") {
          if (!(await listing()).some((f) => f.name === name)) return send(res, 404, "Nicht gefunden.");
          return send(res, 200, await readFile(file), "application/octet-stream");
        }
        if (req.method === "PUT") {
          if (name !== HISTORY_FILE) return send(res, 403, "Nur der Verlauf darf geschrieben werden.");
          const chunks = [];
          let size = 0;
          for await (const c of req) {
            size += c.length;
            if (size > MAX_BODY) return send(res, 413, "Zu groß.");
            chunks.push(c);
          }
          const body = Buffer.concat(chunks);
          try {
            const parsed = JSON.parse(body.toString("utf8"));
            if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error("kein Objekt");
          } catch {
            return send(res, 400, "Verlauf ist kein gültiges JSON, nicht gespeichert.");
          }
          await writeFile(file + ".tmp", body);
          await rename(file + ".tmp", file);
          return send(res, 204, "");
        }
      }
      if (req.method === "GET" && path === "/api/events") {
        res.writeHead(200, { "Content-Type": "text/event-stream", "Cache-Control": "no-store", Connection: "keep-alive" });
        res.write(`retry: 3000\n\n`);
        clients.add(res);
        req.on("close", () => clients.delete(res));
        return;
      }
      if (req.method === "POST" && path === "/api/umzug") {
        // Nur die Umzugsseite, die dieser Server geschrieben hat, kennt das Einmal-Kennwort. Ein fremder Link
        // mit #umzug=… kann so keine Einstellungen in die Seite schmuggeln.
        let body = "";
        for await (const c of req) {
          body += c;
          if (body.length > 200) break;
        }
        if (!umzugToken || body !== umzugToken) return send(res, 403, "Ungültig.");
        umzugToken = null;
        await writeFile(opts.umzugMarker ?? umzugMarker(), new Date().toISOString());
        return send(res, 204, "");
      }
      send(res, 404, "Nicht gefunden.");
    } catch (e) {
      if (!res.headersSent) send(res, 500, String(e.message));
    }
  });
  const ping = setInterval(() => {
    for (const res of clients) res.write(": ping\n\n");
  }, 25000);

  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(port, "127.0.0.1", () => {
      server.off("error", reject);
      port = server.address().port;
      resolve();
    });
  });

  return {
    port,
    url: `http://127.0.0.1:${port}/`,
    /** nur für Tests */
    runSync,
    async close() {
      closed = true;
      clearInterval(ping);
      clearTimeout(timer);
      clearTimeout(dbTimer);
      for (const w of watchers) w.close();
      for (const res of clients) res.end();
      await new Promise((r) => server.close(() => r()));
    },
  };
}

// --- Umzug der Einstellungen ---------------------------------------------------------------
// Bisher lief TopHatt als Datei (file://). Der Browser trennt deren Speicher (Einstellungen,
// Kader, Sterne, Verlauf) vom Speicher unter http://127.0.0.1. Beim ersten Start mit Server
// öffnet TopHatt deshalb einmal eine kleine Seite als Datei, die die Einstellungen in der
// Adresse (hinter #, geht nicht an den Server) zur neuen Seite mitnimmt.

const umzugMarker = () => join(APP_DIR, ".tophatt-umzug");

/** Einmal-Kennwort für den Umzug (nur diese Server-Sitzung kennt es) */
export const newUmzugToken = () => randomBytes(16).toString("hex");

export function umzugPage(url, token) {
  return `<!doctype html><meta charset="utf-8"><title>TopHatt</title><p>TopHatt übernimmt die Einstellungen …</p>
<script>var d={};try{for(var i=0;i<localStorage.length;i++){var k=localStorage.key(i);if(k&&k.indexOf("tophatt.")===0)d[k]=localStorage.getItem(k)}}catch(e){}
location.replace(${JSON.stringify(url)}+"#umzug="+${JSON.stringify(token)}+"."+encodeURIComponent(JSON.stringify(d)));</script>`;
}

function openBrowser(target) {
  if (process.platform === "win32") spawn("cmd", ["/c", "start", '""', `"${target}"`], { detached: true, stdio: "ignore", windowsVerbatimArguments: true }).unref();
  else spawn(process.platform === "darwin" ? "open" : "xdg-open", [target], { detached: true, stdio: "ignore" }).unref();
}

function parseArgs(argv) {
  const o = {};
  for (let i = 0; i < argv.length; i++) {
    const m = /^--([a-z-]+)$/.exec(argv[i]);
    if (m && m[1] === "no-open") o.noOpen = true;
    else if (m) o[m[1]] = argv[++i];
  }
  return o;
}

async function main() {
  const a = parseArgs(process.argv.slice(2));
  if (!a.daten || !existsSync(a.daten)) {
    console.error(`Datenordner nicht gefunden: ${a.daten ?? "(fehlt, --daten angeben)"}`);
    process.exit(1);
  }
  const port = a.port ? Number(a.port) : DEFAULT_PORT;
  const umzugToken = existsSync(umzugMarker()) ? undefined : newUmzugToken();
  let srv;
  try {
    srv = await startServer({ daten: a.daten, port, db: a.db, java: a.java, cp: a.cp, umzugToken });
  } catch (e) {
    if (e.code !== "EADDRINUSE") throw e;
    // Läuft TopHatt schon (zweites Fenster)? Dann nur die Seite öffnen.
    try {
      const info = await (await fetch(`http://127.0.0.1:${port}/api/info`)).json();
      if (info.app === "tophatt") {
        console.log("TopHatt läuft bereits, die Seite wird geöffnet.");
        if (!a.noOpen) openBrowser(`http://127.0.0.1:${port}/`);
        return;
      }
    } catch {
      /* fremdes Programm auf dem Port */
    }
    console.error(`Port ${port} ist belegt. In TopHatt.local.bat einen anderen eintragen: set "PORT=8518"`);
    process.exit(1);
  }
  console.log(`TopHatt läuft unter ${srv.url}`);
  console.log(`Datenordner: ${a.daten}`);
  console.log("Neue Daten aus HO erscheinen automatisch in der offenen Seite.");
  console.log("Dieses Fenster offen lassen, solange TopHatt benutzt wird. Schließen beendet den Server.");
  if (a.noOpen) return;
  if (existsSync(umzugMarker())) openBrowser(srv.url);
  else {
    const page = join(APP_DIR, "dist", "umzug.html");
    await writeFile(page, umzugPage(srv.url, umzugToken));
    openBrowser(page);
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((e) => {
    console.error(e.message ?? e);
    process.exit(1);
  });
}
