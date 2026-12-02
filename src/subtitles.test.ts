import { describe, expect, test } from "vitest";
import { cueText, decode, isSubtitles, toVtt } from "./subtitles";

const SRT = `1
00:00:01,000 --> 00:00:03,500
Hello.

2
00:00:04,250 --> 00:01:02,007
Two lines,
one cue.
`;

describe("subtitles files", () => {
  test("are told by their name", () => {
    expect(isSubtitles("film.srt")).toBe(true);
    expect(isSubtitles("Film.VTT")).toBe(true);
    expect(isSubtitles("film.webm")).toBe(false);
    expect(isSubtitles("srt")).toBe(false);
  });
});

describe("toVtt", () => {
  test("an SRT becomes WebVTT: a header, dots for commas, no numbers", () => {
    expect(toVtt(SRT)).toBe(`WEBVTT

00:00:01.000 --> 00:00:03.500
Hello.

00:00:04.250 --> 00:01:02.007
Two lines,
one cue.
`);
  });

  test("Windows line ends and a byte-order mark change nothing", () => {
    expect(toVtt(`\uFEFF${SRT.replace(/\n/g, "\r\n")}`)).toBe(toVtt(SRT));
  });

  test("short hours and milliseconds are written out whole", () => {
    expect(toVtt("1\n0:00:01,5 --> 0:00:02,25\nshort\n")).toBe("WEBVTT\n\n00:00:01.500 --> 00:00:02.250\nshort\n");
  });

  test("a time without its fraction has none", () => {
    expect(toVtt("1\n00:00:01 --> 00:00:02,5\nwhole\n")).toBe("WEBVTT\n\n00:00:01.000 --> 00:00:02.500\nwhole\n");
  });

  test("a film past a hundred hours keeps its hours", () => {
    expect(toVtt("1\n100:00:01,000 --> 100:00:02,000\nlong\n")).toBe(
      "WEBVTT\n\n100:00:01.000 --> 100:00:02.000\nlong\n",
    );
  });

  test("an arrow without spaces round it still joins the two times", () => {
    expect(toVtt("1\n00:00:01,000-->00:00:02,000\ntight\n")).toBe("WEBVTT\n\n00:00:01.000 --> 00:00:02.000\ntight\n");
  });

  test("a cue without a number, or with blank lines around, still counts", () => {
    expect(toVtt("\n\n00:00:01,000 --> 00:00:02,000\nno number\n\n\n")).toBe(
      "WEBVTT\n\n00:00:01.000 --> 00:00:02.000\nno number\n",
    );
  });

  test("a block without timing is dropped, the rest kept", () => {
    expect(toVtt(`garbage line\n\n${SRT}`)).toBe(toVtt(SRT));
  });

  test("a file with no cue at all is no subtitles", () => {
    expect(toVtt("")).toBeNull();
    expect(toVtt("just some text\nand more")).toBeNull();
    expect(toVtt("1\n00:00:01,000 --> 00:00:02,000\n")).toBeNull();
  });

  test("a WebVTT file is kept as it is, its line ends and mark tidied", () => {
    const vtt = "WEBVTT\n\n00:01.000 --> 00:02.000\nalready\n";
    expect(toVtt(vtt)).toBe(vtt);
    expect(toVtt(`\uFEFF${vtt.replace(/\n/g, "\r\n")}`)).toBe(vtt);
  });

  test("a text that would end a cue early can't", () => {
    // in WebVTT an arrow inside a cue's text starts a new cue: it's written so it reads the same
    expect(toVtt("1\n00:00:01,000 --> 00:00:02,000\nleft --> right\n")).toBe(
      "WEBVTT\n\n00:00:01.000 --> 00:00:02.000\nleft --&gt; right\n",
    );
  });
});

describe("cueText", () => {
  test("the words alone: tags, voices and timestamps inside a cue are left out", () => {
    expect(cueText("<i>tilted</i> and <b>bold</b>")).toBe("tilted and bold");
    expect(cueText("<v Narrator>Once</v> <c.loud>upon</c> <00:00:01.500>a time")).toBe("Once upon a time");
  });

  test("the six WebVTT escapes read as what they stand for", () => {
    expect(cueText("fish &amp; chips &lt;3, left --&gt; right")).toBe("fish & chips <3, left --> right");
    expect(cueText("a&nbsp;b&lrm;c&rlm;")).toBe("a\u00a0b\u200ec\u200f");
  });

  test("an escape is read once: an escaped escape stays one", () => {
    expect(cueText("&amp;lt;")).toBe("&lt;");
  });

  test("other ampersands are left as written", () => {
    expect(cueText("Q&A, &copy; &unknown;")).toBe("Q&A, &copy; &unknown;");
  });

  test("an SRT's position marks are left out", () => {
    expect(cueText("{\\an8}up top")).toBe("up top");
    expect(cueText("{\\pos(10,20)}{\\an1}there")).toBe("there");
  });
});

describe("decode", () => {
  test("a file in UTF-8 reads as it is", () => {
    expect(decode(new TextEncoder().encode("café ♪"))).toBe("café ♪");
  });

  test("an older file, in Windows-1252, reads too", () => {
    // "café naïve" as Windows wrote it (Node reads 0x80 to 0x9f as Latin-1, not as browsers do: the browser
    // tests check those, the curly quotes)
    expect(decode(Uint8Array.of(0x63, 0x61, 0x66, 0xe9, 0x20, 0x6e, 0x61, 0xef, 0x76, 0x65))).toBe("café naïve");
  });
});
