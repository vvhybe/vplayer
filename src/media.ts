/*
 * The player's rules, apart from the page: its clock, its speeds, how far a skip goes, how the volume steps, and
 * what it reads off its video.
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

/** What the player reads off its video. */
export type Video = Pick<
  HTMLVideoElement,
  "currentTime" | "duration" | "buffered" | "paused" | "ended" | "readyState" | "volume" | "muted" | "playbackRate"
>;

/** What the player shows, read off the video whenever it reports a change. */
export type Media = {
  time: number;
  duration: number;
  buffered: number;
  playing: boolean;
  waiting: boolean;
  ready: boolean;
  volume: number;
  muted: boolean;
  rate: number;
};

export const START: Media = {
  time: 0,
  duration: Number.NaN,
  buffered: 0,
  playing: false,
  waiting: false,
  ready: false,
  volume: 1,
  muted: false,
  rate: 1,
};

// HTMLMediaElement's readyState: a frame to show, and enough to play on from it
const HAVE_CURRENT_DATA = 2;
const HAVE_FUTURE_DATA = 3;

/** How far the browser has loaded from where the video is now. */
function bufferedEnd(v: Video) {
  for (let i = 0; i < v.buffered.length; i++) {
    if (v.buffered.start(i) <= v.currentTime && v.currentTime <= v.buffered.end(i)) return v.buffered.end(i);
  }
  return 0;
}

export const read = (v: Video): Media => ({
  time: v.currentTime,
  duration: v.duration,
  buffered: bufferedEnd(v),
  playing: !v.paused && !v.ended,
  // at its end, a video has nothing more to wait for
  waiting: !v.paused && !v.ended && v.readyState < HAVE_FUTURE_DATA,
  ready: v.readyState >= HAVE_CURRENT_DATA,
  volume: v.volume,
  muted: v.muted,
  rate: v.playbackRate,
});
