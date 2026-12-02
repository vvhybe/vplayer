/*
 * The player's accent: the seek bar, its glow, the play button. In 2022 a `clr` attribute on the <vplayer>
 * element set it; now `?clr=` in the address does, or a swatch picked under the player, which this browser keeps.
 */

export const DEFAULT_ACCENT = "#2589ff";
export const STORAGE_KEY = "vplayer";

/** the swatches: the 2022 blue first, then the pink its page suggested trying */
export const ACCENTS = [
  { name: "blue", hex: DEFAULT_ACCENT },
  { name: "pink", hex: "#ff256e" },
  { name: "violet", hex: "#8a5cff" },
  { name: "green", hex: "#1fbf75" },
  { name: "amber", hex: "#ffb020" },
];

const HEX = /^#[0-9a-f]{6}$/;

/** The colour `?clr=` asks for (ff256e, #ff256e or 0af), or null if it isn't one. */
export function accentFrom(search: string) {
  const raw = new URLSearchParams(search).get("clr")?.trim().toLowerCase().replace(/^#/, "") ?? "";
  if (/^[0-9a-f]{3}$/.test(raw)) return `#${[...raw].map((c) => c + c).join("")}`;
  return /^[0-9a-f]{6}$/.test(raw) ? `#${raw}` : null;
}

/** The colour this browser kept, if it's one; the blue otherwise. */
export function loadAccent(raw: string | null) {
  const hex = raw?.toLowerCase() ?? "";
  return HEX.test(hex) ? hex : DEFAULT_ACCENT;
}

/** A #rrggbb colour's relative luminance, as WCAG counts it: 0 for black, 1 for white. */
export function luminance(hex: string) {
  const [r, g, b] = [1, 3, 5].map((at) => {
    const c = parseInt(hex.slice(at, at + 2), 16) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** The contrast between two #rrggbb colours, 1 to 21; WCAG asks 4.5 of words. */
export function contrast(a: string, b: string) {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

/** The words on the accent: black or white, whichever reads better on it (at least 4.5 to 1, always). */
export const inkOn = (hex: string) => (contrast(hex, "#000000") >= contrast(hex, "#ffffff") ? "#000000" : "#ffffff");
