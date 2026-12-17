import { describe, expect, it } from "vitest";
import { playerTraits } from "../src/core/traits";

const of = (form: number, stamina: number, experience: number, leadership: number) => Object.fromEntries(playerTraits({ form, stamina, experience, leadership }).map((t) => [t.key, t]));

describe("Form, Kondition, Erfahrung und Führung in Worten", () => {
  it("nennt das Hattrick-Wort zur Zahl", () => {
    const t = of(5, 6, 12, 4);
    expect([t.form.word, t.stamina.word, t.experience.word, t.leadership.word]).toEqual(["durchschnittlich", "passabel", "überragend", "schwach"]);
    expect(t.form.value).toBe(5);
  });
  it("bewertet: gut, mittel, schwach", () => {
    expect(Object.values(of(8, 9, 10, 7)).map((t) => t.tone)).toEqual(["good", "good", "good", "good"]);
    expect(Object.values(of(5, 6, 5, 5)).map((t) => t.tone)).toEqual(["mid", "mid", "mid", "mid"]);
    expect(Object.values(of(2, 3, 2, 1)).map((t) => t.tone)).toEqual(["low", "low", "low", "low"]);
  });
  it("erklärt jede Stufe mit einem eigenen Satz", () => {
    const notes = [of(8, 9, 10, 7), of(5, 6, 5, 5), of(2, 3, 2, 1)].flatMap((x) => Object.values(x).map((t) => t.note));
    expect(new Set(notes).size).toBe(12);
  });
});
