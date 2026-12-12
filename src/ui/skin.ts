// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright © 2026 michelix
// Umschalter zwischen der klassischen Ansicht und dem Spielmodus. Der Spielmodus ist nur das Attribut
// data-skin="game" am <html> (Regeln in game.css) und die Startseite aus game-view.ts.

import { readText, writeText } from "./storage";

const SKIN_KEY = "tophatt.skin";
const MOTION_KEY = "tophatt.gameMotion";
const root = () => document.documentElement;

export const isGame = () => root().dataset.skin === "game";
/** Bewegung aus: im Spielmodus abgeschaltet oder vom System gewünscht */
export const motionOff = () => root().dataset.motion === "off" || !!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

export function toggleMotion() {
  const off = root().dataset.motion !== "off";
  if (off) root().dataset.motion = "off";
  else delete root().dataset.motion;
  writeText(MOTION_KEY, off ? "off" : "on");
}

export function initSkin(onChange: () => void) {
  if (readText(MOTION_KEY) === "off") root().dataset.motion = "off";
  // in der Kopfzeile, auf dem Handy im Menü
  const btns = document.querySelectorAll<HTMLButtonElement>(".skin-btn");
  const label = () => {
    btns.forEach((btn) => {
      btn.querySelector("span")!.textContent = isGame() ? "Klassisch" : "Spielmodus";
      btn.title = isGame() ? "Zur klassischen Ansicht wechseln" : "Zum Spielmodus wechseln";
      btn.setAttribute("aria-label", btn.title);
    });
  };
  const toggle = () => {
    if (isGame()) delete root().dataset.skin;
    else root().dataset.skin = "game";
    writeText(SKIN_KEY, isGame() ? "game" : "classic");
    label();
    onChange();
  };
  btns.forEach((btn) => btn.addEventListener("click", toggle));
  label();
}
