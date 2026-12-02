import { describe, expect, test } from "vitest";
import { ACCENTS, DEFAULT_ACCENT, accentFrom, loadAccent } from "./accent";

describe("the accent", () => {
  test("is the 2022 blue unless chosen", () => {
    expect(DEFAULT_ACCENT).toBe("#2589ff");
    expect(ACCENTS[0].hex).toBe(DEFAULT_ACCENT);
    // the colour the 2022 page suggested trying in its clr attribute
    expect(ACCENTS.map((a) => a.hex)).toContain("#ff256e");
  });

  test("clr in the address sets it, as the attribute did", () => {
    expect(accentFrom("?clr=ff256e")).toBe("#ff256e");
    expect(accentFrom("?clr=%23FF256E")).toBe("#ff256e");
    expect(accentFrom("?clr=0af")).toBe("#00aaff");
  });

  test("anything else in clr is ignored", () => {
    expect(accentFrom("")).toBeNull();
    expect(accentFrom("?clr=red")).toBeNull();
    expect(accentFrom("?clr=12345")).toBeNull();
    expect(accentFrom("?clr=url(x)")).toBeNull();
  });

  test("what a browser kept is read with care", () => {
    expect(loadAccent("#1fbf75")).toBe("#1fbf75");
    expect(loadAccent(null)).toBe(DEFAULT_ACCENT);
    expect(loadAccent("not a colour")).toBe(DEFAULT_ACCENT);
    expect(loadAccent("#12345")).toBe(DEFAULT_ACCENT);
  });
});
