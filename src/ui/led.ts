// SPDX-License-Identifier: LGPL-3.0-or-later
// Copyright © 2026 michelix
// Punktmatrix-Anzeige wie auf einer Stadionanzeigetafel: Text als leuchtende Punkte auf dunklem Glas, unbeleuchtete
// Punkte bleiben sichtbar. Zu langer Text läuft durch. Das Glas ist in beiden Farbmodi dunkel, wie im Stadion.

/** 5×7-Zeichen, je fünf Spalten, unterstes Bit = oberste Zeile */
const FONT: Record<string, string> = {
  " ": "0000000000", "!": "00005F0000", '"': "0007000700", "%": "2313086462", "&": "3649562050", "'": "0004030000",
  "(": "001C224100", ")": "0041221C00", "+": "08083E0808", ",": "0050300000", "-": "0808080808", ".": "0060600000",
  "/": "2010080402", ":": "0036360000", "?": "0201510906", "·": "0008080000", "*": "2A1C7F1C2A",
  "€": "143E555541", ">": "0041221408", "<": "0814224100", "=": "1414141414", "~": "0804080402",
  "0": "3E5149453E", "1": "00427F4000", "2": "7249494946", "3": "2141494D33", "4": "1814127F10", "5": "2745454539",
  "6": "3C4A494931", "7": "4121110907", "8": "3649494936", "9": "464949291E",
  A: "7C1211127C", B: "7F49494936", C: "3E41414122", D: "7F4141413E", E: "7F49494941", F: "7F09090901", G: "3E41415173",
  H: "7F0808087F", I: "00417F4100", J: "2040413F01", K: "7F08142241", L: "7F40404040", M: "7F021C027F", N: "7F0408107F",
  O: "3E4141413E", P: "7F09090906", Q: "3E4151215E", R: "7F09192946", S: "2649494932", T: "01017F0101", U: "3F4040403F",
  V: "1F2040201F", W: "3F4038403F", X: "6314081463", Y: "0304780403", Z: "6159494D43",
  Ä: "7815141578", Ö: "3845444538", Ü: "3C4140413C",
};
const SPECIAL: Record<string, string> = { ß: "SS", Ł: "L", Ø: "O", Æ: "AE", Œ: "OE", Đ: "D", "–": "-", "’": "'", "−": "-", "≈": "~", "→": ">", "\u00a0": " ", "\u202f": " " };
const CHAR = 6;
const ROWS = 9;

/** Text auf die Zeichen der Anzeige bringen: Großbuchstaben, Akzente weg (außer Ä, Ö, Ü), Unbekanntes als Leerstelle */
export function ledText(s: string): string {
  let out = "";
  for (const ch of s.replace(/ß/g, "SS").toUpperCase().normalize("NFC")) {
    if (FONT[ch]) out += ch;
    else if (SPECIAL[ch]) out += SPECIAL[ch];
    else {
      const base = ch.normalize("NFD")[0];
      out += FONT[base] ? base : " ";
    }
  }
  return out;
}

export const LED_CYAN = "#3be8ee";
export const LED_US = "#4aa8ff";
export const LED_THEM = "#ff8a3c";
export const LED_AMBER = "#ffc53d";
export const LED_WHITE = "#e8f1f4";
export const LED_GREEN = "#4fe08a";
export const LED_RED = "#ff6b5e";

export interface LedPart {
  text: string;
  color?: string;
}

/** Eine Anzeige in einem Element: links beliebige Teile, rechts optional ein fester Teil. */
export class Led {
  private canvas = document.createElement("canvas");
  private key = "";
  private left: LedPart[] = [];
  private right: LedPart | null = null;
  private width = 0;
  /** letzter Text war breiter als die Anzeige */
  overflowing = false;
  private start = performance.now();
  constructor(
    readonly el: HTMLElement,
    /** Punktabstand in px, [größter, kleinster]: der größte, bei dem der Text passt */
    private pitch: [number, number],
    private center = false,
  ) {
    el.classList.add("led");
    this.canvas.setAttribute("aria-hidden", "true");
    el.replaceChildren(this.canvas);
  }

  set(left: LedPart[] | string, right: LedPart | string | null = null) {
    this.left = (typeof left === "string" ? [{ text: left }] : left).map((p) => ({ ...p, text: ledText(p.text) }));
    const r = typeof right === "string" ? { text: right } : right;
    this.right = r && { ...r, text: ledText(r.text) };
  }

  /** zeichnet nur, wenn sich etwas geändert hat; `moving` = Laufschrift erlaubt */
  draw(now: number, moving: boolean) {
    const w = this.el.clientWidth;
    if (!w) return;
    // schmale Anzeige: der rechte Teil läuft mit durch, statt den linken zu verdrängen
    const merge = !!this.right && this.right.text.length * CHAR * this.pitch[1] > w * 0.45;
    const left = merge ? [...this.left, { text: "  " }, this.right!] : this.left;
    const right = merge ? null : this.right;
    const chars = left.reduce((n, p) => n + p.text.length, 0);
    const rightChars = right ? right.text.length + 1 : 0;
    const need = (chars + rightChars) * CHAR + 2;
    let pitch = this.pitch[0];
    while (pitch > this.pitch[1] && Math.floor(w / pitch) < need) pitch -= 0.5;
    const cols = Math.floor(w / pitch);
    const room = cols - 2 - rightChars * CHAR;
    const textCols = chars * CHAR;
    const overflow = textCols > room + 1;
    this.overflowing = overflow;
    const loop = textCols + 4 * CHAR;
    const shift = overflow && moving ? Math.floor(Math.max(0, now - this.start - 1200) / 45) % loop : 0;
    const key = JSON.stringify([w, shift, this.left, this.right, devicePixelRatio]);
    if (key === this.key) return;
    this.key = key;

    const dpr = Math.min(3, devicePixelRatio || 1);
    const h = Math.round(ROWS * pitch);
    if (this.width !== w || this.canvas.height !== Math.round(h * dpr)) {
      this.canvas.width = Math.round(w * dpr);
      this.canvas.height = Math.round(h * dpr);
      this.canvas.style.height = `${h}px`;
      this.width = w;
    }
    const c = this.canvas.getContext("2d")!;
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    c.clearRect(0, 0, w, h);
    const x0 = (w - cols * pitch) / 2;
    const dot = pitch * 0.8;
    const off = (pitch - dot) / 2;
    const cell = (p: Path2D, col: number, row: number) => p.rect(x0 + col * pitch + off, row * pitch + off, dot, dot);

    // unbeleuchtete Punkte
    const dark = new Path2D();
    for (let x = 0; x < cols; x++) for (let y = 1; y < ROWS - 1; y++) cell(dark, x, y);
    c.shadowBlur = 0;
    c.fillStyle = "#0d2530";
    c.fill(dark);

    const paint = (text: string, from: number, color: string, min: number, max: number) => {
      const lit = new Path2D();
      for (let i = 0; i < text.length; i++) {
        const glyph = FONT[text[i]];
        for (let k = 0; k < 5; k++) {
          const x = from + i * CHAR + k;
          if (x < min || x >= max) continue;
          const bits = parseInt(glyph.slice(2 * k, 2 * k + 2), 16);
          for (let y = 0; y < 7; y++) if (bits & (1 << y)) cell(lit, x, y + 1);
        }
      }
      c.shadowColor = color;
      c.shadowBlur = pitch * 2.2 * dpr;
      c.fillStyle = color;
      c.fill(lit);
    };
    const free = this.center && !overflow ? Math.floor((room - textCols) / 2) : 0;
    for (const lap of overflow && moving ? [0, loop] : [0]) {
      let x = 1 + free - shift + lap;
      for (const p of left) {
        paint(p.text, x, p.color ?? LED_CYAN, 1, 1 + room);
        x += p.text.length * CHAR;
      }
    }
    if (right) paint(right.text, cols - right.text.length * CHAR, right.color ?? LED_CYAN, 0, cols);
  }
}
