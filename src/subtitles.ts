/*
 * Subtitles beside a video: a WebVTT file plays as it is; an SRT, the format most subtitles come in, is
 * rewritten as WebVTT in the browser first, since that's the only kind a <track> reads.
 */

/** A subtitles file, by its name: .vtt or .srt. */
export const isSubtitles = (name: string) => /.\.(vtt|srt)$/i.test(name);

// 0:00:01,5, 00:00:01.500 or 100:00:01: hours (up to three digits), minutes, seconds, and a fraction
// after a comma (SRT) or a dot, if there's one
const TIME = /^(\d{1,3}):(\d{1,2}):(\d{1,2})(?:[,.](\d{1,3}))?$/;
// the two times, with or without spaces round the arrow
const ARROW = /^([^\s-]+)\s*-->\s*([^\s-]+)/;

const two = (n: string) => n.padStart(2, "0");

/** A time as WebVTT writes it, 00:00:01.500; null if it isn't one. */
function time(t: string) {
  const m = TIME.exec(t);
  return m && `${two(m[1])}:${two(m[2])}:${two(m[3])}.${(m[4] ?? "").padEnd(3, "0")}`;
}

/** A subtitles file's text: UTF-8, or Windows-1252 when it isn't, as many older SRT files are. */
export function decode(bytes: ArrayBuffer | Uint8Array) {
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder("windows-1252").decode(bytes);
  }
}

/** The file's text with its byte-order mark gone and its line ends made \n. */
const tidy = (text: string) => text.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n");

/**
 * The subtitles as WebVTT: a WebVTT file as it is, an SRT rewritten (a header, dots for commas, its
 * numbers dropped, anything that isn't a cue left out). Null if there's no cue in it.
 */
export function toVtt(text: string): string | null {
  const plain = tidy(text);
  if (/^WEBVTT([ \t\n]|$)/.test(plain)) return plain;

  const cues: string[] = [];
  for (const block of plain.split(/\n[ \t]*\n/)) {
    const lines = block.split("\n").filter((l) => l.trim() !== "");
    // the timing is the first line, or the second after the cue's number
    const at = lines.findIndex((l) => l.includes("-->"));
    if (at < 0 || at > 1) continue;
    const m = ARROW.exec(lines[at].trim());
    const start = m && time(m[1]);
    const end = m && time(m[2]);
    const words = lines.slice(at + 1).map((l) => l.trimEnd().replaceAll("-->", "--&gt;"));
    if (!start || !end || !words.length) continue;
    cues.push(`${start} --> ${end}\n${words.join("\n")}`);
  }
  return cues.length ? `WEBVTT\n\n${cues.join("\n\n")}\n` : null;
}

// the escapes a WebVTT cue may hold, and the characters they stand for
const ESCAPES: Record<string, number> = { amp: 0x26, lt: 0x3c, gt: 0x3e, nbsp: 0xa0, lrm: 0x200e, rlm: 0x200f };

/**
 * A cue's words as they read: its tags (<i>, <v Narrator>, <00:01.000>) and an SRT's position marks ({\an8})
 * left out, its escapes (&amp;) written out, each once.
 */
export const cueText = (raw: string) =>
  raw
    .replace(/<[^>]*>/g, "")
    .replace(/\{\\[^}]*\}/g, "")
    .replace(/&(amp|lt|gt|nbsp|lrm|rlm);/g, (_, name: string) => String.fromCodePoint(ESCAPES[name]));
