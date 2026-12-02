import { describe, expect, test } from "vitest";
import { RATES, STEP, clock, nextRate, read, seekTo, stepVolume, type Video } from "./media";

describe("clock", () => {
  test("minutes and seconds, padded", () => {
    expect(clock(0)).toBe("00:00");
    expect(clock(5.9)).toBe("00:05");
    expect(clock(65)).toBe("01:05");
  });
  test("past the hour, the hours lead and the minutes wrap", () => {
    // the 2022 player printed 75 minutes as "75:15"; an hour and a quarter is 1:15:00
    expect(clock(3600 + 15 * 60)).toBe("1:15:00");
    expect(clock(2 * 3600 + 5)).toBe("2:00:05");
  });
  test("a length not known yet shows as dashes", () => {
    expect(clock(Number.NaN)).toBe("--:--");
    expect(clock(Number.POSITIVE_INFINITY)).toBe("--:--");
  });
});

describe("speeds", () => {
  test("the original's quarter to four times, with 1.5 between 1 and 2", () => {
    expect(RATES).toEqual([0.25, 0.5, 1, 1.5, 2, 4]);
  });
  test("< and > step through them, and stop at the ends", () => {
    expect(nextRate(1, 1)).toBe(1.5);
    expect(nextRate(1, -1)).toBe(0.5);
    expect(nextRate(4, 1)).toBe(4);
    expect(nextRate(0.25, -1)).toBe(0.25);
  });
  test("a speed set elsewhere steps from normal", () => {
    expect(nextRate(1.25, 1)).toBe(1.5);
    expect(nextRate(1.25, -1)).toBe(0.5);
  });
});

describe("seeking", () => {
  test("a skip is the original's five seconds", () => {
    expect(STEP).toBe(5);
  });
  test("stays inside the video", () => {
    expect(seekTo(-3, 60)).toBe(0);
    expect(seekTo(30, 60)).toBe(30);
    expect(seekTo(64, 60)).toBe(60);
  });
  test("goes nowhere while the length isn't known", () => {
    expect(seekTo(10, Number.NaN)).toBeNull();
    expect(seekTo(10, 0)).toBeNull();
  });
});

describe("volume", () => {
  test("the arrows step it by a tenth, inside 0 and 1", () => {
    expect(stepVolume(0.5, 0.1)).toBe(0.6);
    expect(stepVolume(0.95, 0.1)).toBe(1);
    expect(stepVolume(0.05, -0.1)).toBe(0);
  });
  test("without floating-point crumbs", () => {
    expect(stepVolume(0.7, 0.1)).toBe(0.8);
    expect(stepVolume(0.3, -0.1)).toBe(0.2);
  });
});

describe("read", () => {
  /** The time ranges a browser reports, from pairs. */
  const ranges = (pairs: [number, number][]) =>
    ({ length: pairs.length, start: (i: number) => pairs[i][0], end: (i: number) => pairs[i][1] }) as TimeRanges;
  const video = (over: Partial<Video> = {}): Video => ({
    currentTime: 4,
    duration: 12,
    buffered: ranges([[0, 6]]),
    paused: false,
    ended: false,
    readyState: 4,
    volume: 1,
    muted: false,
    playbackRate: 1,
    ...over,
  });

  test("a playing video, as the controls show it", () => {
    expect(read(video())).toEqual({
      time: 4,
      duration: 12,
      buffered: 6,
      playing: true,
      waiting: false,
      ready: true,
      volume: 1,
      muted: false,
      rate: 1,
    });
  });

  test("short of data while it plays, it's waiting", () => {
    expect(read(video({ readyState: 2 })).waiting).toBe(true);
    expect(read(video({ readyState: 2, paused: true })).waiting).toBe(false);
  });

  test("at its end, it's neither playing nor waiting", () => {
    const end = read(video({ currentTime: 12, ended: true, readyState: 2 }));
    expect(end.playing).toBe(false);
    expect(end.waiting).toBe(false);
  });

  test("what's loaded counts from where it is now", () => {
    expect(
      read(
        video({
          buffered: ranges([
            [0, 2],
            [3, 9],
          ]),
        }),
      ).buffered,
    ).toBe(9);
    expect(read(video({ buffered: ranges([[5, 9]]) })).buffered).toBe(0);
  });
});
