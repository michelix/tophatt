import { describe, expect, it } from "vitest";
import { esc, html, joinHtml, raw } from "../src/ui/html";

describe("html-Vorlage", () => {
  it("maskiert eingesetzte Texte, auch in Attributen", () => {
    const name = `<img src=x onerror="alert(1)">`;
    expect(String(html`<b title="${name}">${name}</b>`)).toBe(`<b title="${esc(name)}">${esc(name)}</b>`);
  });
  it("lässt verschachtelte Vorlagen und raw unverändert", () => {
    const inner = html`<i>${"a&b"}</i>`;
    expect(String(html`<p>${inner}${raw("<br>")}</p>`)).toBe("<p><i>a&amp;b</i><br></p>");
  });
  it("hängt Listen an und lässt null, undefined und Wahrheitswerte weg", () => {
    expect(String(html`${["<", html`<u>x</u>`, 3]}|${null}${undefined}${false}${true}|${0}`)).toBe("&lt;<u>x</u>3||0");
  });
  it("joinHtml setzt Trenner zwischen die Teile", () => {
    expect(String(joinHtml([html`<span>a</span>`, "b<"], " · "))).toBe("<span>a</span> · b&lt;");
  });
});
