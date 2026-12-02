/*
 * The player's rules, apart from the page: its clock, its speeds, how far a skip goes, how the volume steps.
 */

/** the original's speeds, a quarter to four times, with 1.5× added between 1× and 2× */
export const RATES = [0.25, 0.5, 1, 1.5, 2, 4];
/** how far an arrow key or a skip button jumps, in seconds: the original's 5 */
export const STEP = 5;

const clamp = (n: number, lo: number, hi: number) => Math.min(Math.max(n, lo), hi);

/** "01:05", or "1:02:05" past the hour; "--:--" while the length isn't known. */
export function clock(t: number) {
  if (!Number.isFinite(t)) return "--:--";
  const s = Math.floor(t);
  const mm = String(Math.floor(s / 60) % 60).padStart(2, "0");
  const ss = String(s % 60).padStart(2, "0");
  return s >= 3600 ? `${Math.floor(s / 3600)}:${mm}:${ss}` : `${mm}:${ss}`;
}

/** The speed `by` steps from `rate` (< and >), stopping at the ends; a speed off the list steps from 1×. */
export function nextRate(rate: number, by: number) {
  const at = RATES.indexOf(rate);
  return RATES[clamp((at < 0 ? RATES.indexOf(1) : at) + by, 0, RATES.length - 1)];
}

/** Where a seek lands, inside the video; nowhere (null) while its length isn't known. */
export function seekTo(to: number, length: number) {
  if (!Number.isFinite(length) || length <= 0) return null;
  return clamp(to, 0, length);
}

/** The volume a step leads to, inside 0 and 1, in hundredths. */
export const stepVolume = (volume: number, by: number) => Math.round(clamp(volume + by, 0, 1) * 100) / 100;
