import { describe, expect, test } from "vitest";
import { ACCENTS, DEFAULT_ACCENT, accentFrom, contrast, inkOn, loadAccent, luminance } from "./accent";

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

describe("the words on the accent", () => {
  test("its luminance, as WCAG counts it", () => {
    expect(luminance("#000000")).toBe(0);
    expect(luminance("#ffffff")).toBe(1);
    // a channel at or under 0.04045 is linear; over it, a curve
    expect(luminance("#0a0a0a")).toBeCloseTo(10 / 255 / 12.92, 6);
    expect(luminance("#808080")).toBeCloseTo(0.2159, 4);
    expect(luminance("#2589ff")).toBeCloseTo(0.2549, 3);
  });

  test("the contrast between two colours, 1 to 21", () => {
    expect(contrast("#000000", "#ffffff")).toBeCloseTo(21, 6);
    expect(contrast("#ffffff", "#000000")).toBeCloseTo(21, 6);
    expect(contrast("#2589ff", "#2589ff")).toBe(1);
    // white on the 2022 blue: why its words can't stay white
    expect(contrast("#ffffff", "#2589ff")).toBeCloseTo(3.44, 2);
  });

  test("black or white, whichever reads on it, and always well enough", () => {
    expect(inkOn("#ffffff")).toBe("#000000");
    expect(inkOn("#2589ff")).toBe("#000000");
    expect(inkOn("#000080")).toBe("#ffffff");
    expect(inkOn("#8a1538")).toBe("#ffffff");
    const any = [...ACCENTS.map((a) => a.hex), "#ffffff", "#000000", "#777777", "#ff0000", "#00ff00", "#0000ff"];
    for (const hex of any) expect(contrast(inkOn(hex), hex), hex).toBeGreaterThanOrEqual(4.5);
  });
});
