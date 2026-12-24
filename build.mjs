// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright © 2026 michelix
import { build } from "esbuild";
import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";

/** Build-Stempel für die Kopfzeile: woran man erkennt, welcher Stand in dist/tophatt.html steckt. */
function buildInfo() {
  const git = (...args) => {
    try {
      return execFileSync("git", args, { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();
    } catch {
      return "";
    }
  };
  return {
    version: JSON.parse(readFileSync("package.json", "utf8")).version,
    commit: git("rev-parse", "--short", "HEAD"),
    branch: git("rev-parse", "--abbrev-ref", "HEAD"),
    commitDate: git("log", "-1", "--format=%cI"),
    dirty: git("status", "--porcelain", "--untracked-files=no") !== "",
    builtAt: new Date().toISOString(),
  };
}
const info = buildInfo();

mkdirSync("dist", { recursive: true });
const res = await build({
  entryPoints: ["src/ui/main.ts"],
  bundle: true,
  format: "iife",
  target: "es2020",
  minify: true,
  write: false,
  legalComments: "none",
  define: { __BUILD__: JSON.stringify(info) },
});
const js = res.outputFiles[0].text.replace(/<\/script/g, "<\\/script");
const gameCss = readFileSync("src/ui/game.css", "utf8");
const opponentCss = readFileSync("src/ui/opponent.css", "utf8");
const boardsCss = readFileSync("src/ui/boards.css", "utf8");
const html = readFileSync("src/ui/index.html", "utf8").replace("<style>/*BOARDS*/</style>", () => `<style>${boardsCss}</style>`).replace("<style>/*OPPONENT*/</style>", () => `<style>${opponentCss}</style>`).replace("<style>/*GAME*/</style>", () => `<style>${gameCss}</style>`).replace("<script>/*APP*/</script>", () => `<script>${js}</script>`);
writeFileSync("dist/tophatt.html", html);
console.log("dist/tophatt.html", (html.length / 1024).toFixed(0), "KB", "·", `v${info.version}`, info.branch, info.commit + (info.dirty ? "*" : ""));
