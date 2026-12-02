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
