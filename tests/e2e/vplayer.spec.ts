import { readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test, type Page, type Locator } from "@playwright/test";
import { ACCENTS, contrast } from "../../src/accent";

// a clip made for these tests: twelve seconds of a test pattern and a tone, WebM so any Chromium plays it
const CLIP = join(process.cwd(), "tests/fixtures/clip.webm");

const video = (page: Page) => page.locator("video");
const player = (page: Page) => page.getByRole("group", { name: /^video player/ });
const status = (page: Page) => page.getByRole("status");
const bar = (page: Page) => page.locator("[data-bar]");

/** The accent the page is drawn in. */
const accent = (page: Page) =>
  page.locator("[style*='--accent']").evaluate((el) => getComputedStyle(el).getPropertyValue("--accent").trim());

/** What the video is doing. */
const state = (page: Page) =>
  video(page).evaluate((v: HTMLVideoElement) => ({
    time: v.currentTime,
    paused: v.paused,
    volume: v.volume,
    muted: v.muted,
    rate: v.playbackRate,
  }));

/** Opens the test clip from the device, and waits for it to play, with its sound up. */
async function openClip(page: Page) {
  await page.getByLabel("open a video").setInputFiles(CLIP);
  await expect.poll(async () => (await state(page)).time).toBeGreaterThan(0);
  // the browser may have started it muted; the tests start from a known volume
  await video(page).evaluate((v: HTMLVideoElement) => {
    v.muted = false;
    v.volume = 1;
  });
  // the keys belong to the page once nothing typed into has the focus
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
}

/** Drops files on the page, as a desktop's file manager would. */
async function drop(page: Page, files: { name: string; type: string; base64: string }[]) {
  await page.evaluate((files) => {
    const data = new DataTransfer();
    for (const f of files) {
      const bytes = Uint8Array.from(atob(f.base64), (c) => c.charCodeAt(0));
      data.items.add(new File([bytes], f.name, { type: f.type }));
    }
    const target = document.querySelector("main")!;
    target.dispatchEvent(new DragEvent("dragover", { dataTransfer: data, bubbles: true, cancelable: true }));
    target.dispatchEvent(new DragEvent("drop", { dataTransfer: data, bubbles: true, cancelable: true }));
  }, files);
}
const clip = () => ({ name: "clip.webm", type: "video/webm", base64: readFileSync(CLIP).toString("base64") });
const text = (name: string, body: string, type = "") => ({ name, type, base64: Buffer.from(body).toString("base64") });

const VTT = "WEBVTT\n\n00:00:00.000 --> 00:00:11.000\nhello from a vtt\n";
const SRT = "1\r\n00:00:00,000 --> 00:00:11,000\r\nhello from an srt\r\n";

/** Adds subtitles to the open video, from the device. */
async function addSubtitles(page: Page, name: string, body: string | Buffer, mimeType = "text/vtt") {
  await page.getByLabel("subtitles", { exact: true }).setInputFiles({ name, mimeType, buffer: Buffer.from(body) });
}

/** Presses Tab until the keyboard's focus is in the bar. */
async function tabIntoBar(page: Page) {
  for (let i = 0; i < 20; i++) {
    await page.keyboard.press("Tab");
    if (await bar(page).evaluate((el) => el.contains(document.activeElement))) return;
  }
  throw new Error("Tab never reached the bar");
}

/** The words the subtitles show right now, over the picture; null when none show. */
async function cue(page: Page) {
  const shown = page.locator("[data-cue]");
  return (await shown.count()) ? shown.innerText() : null;
}

test("it opens on “open or drop a video”, and asks the network for no video", async ({ page }) => {
  const asked: string[] = [];
  page.on("request", (r) => {
    if (r.resourceType() === "media" || /\.(mp4|webm|mov|m4v|ogv)(\?|$)/.test(r.url())) asked.push(r.url());
  });
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "open or drop a video" })).toBeVisible();
  await expect(page.getByText("It plays on this device, and is never uploaded.")).toBeVisible();
  await expect(video(page)).toHaveCount(0);
  // a live region must be in the page before its words change, or it isn't announced
  await expect(status(page)).toHaveText("");
  expect(asked).toEqual([]);
});

test("a video opened from the device plays from the tab's own memory", async ({ page }) => {
  await page.goto("/");
  await openClip(page);
  await expect(video(page)).toHaveAttribute("src", /^blob:/);
  await expect(player(page)).toHaveAccessibleName("video player: clip.webm");
  await expect(status(page)).toHaveText("Playing clip.webm.");
  await expect(page.getByRole("button", { name: "pause", exact: true })).toBeVisible();
});

test("a video dropped on the page plays", async ({ page }) => {
  await page.goto("/");
  await drop(page, [clip()]);
  await expect(video(page)).toHaveAttribute("src", /^blob:/);
  await expect.poll(async () => (await state(page)).time).toBeGreaterThan(0);
});

/** The first play() with sound is refused, as a browser would, with the reason `name`. */
async function refuseFirstPlay(page: Page, name: string) {
  await page.addInitScript((name) => {
    const play = HTMLMediaElement.prototype.play;
    let refused = false;
    HTMLMediaElement.prototype.play = function (this: HTMLMediaElement) {
      if (refused || this.muted) return play.call(this);
      refused = true;
      return Promise.reject(new DOMException("refused for the test", name));
    };
  }, name);
}

test("a video the browser won't start with its sound starts muted", async ({ page }) => {
  await refuseFirstPlay(page, "NotAllowedError");
  await page.goto("/");
  await page.getByLabel("open a video").setInputFiles(CLIP);
  await expect.poll(async () => (await state(page)).time).toBeGreaterThan(0);
  expect((await state(page)).muted).toBe(true);
  await expect(page.getByRole("button", { name: "unmute" })).toBeVisible();
});

test("a video that fails to start for another reason waits, its sound kept", async ({ page }) => {
  await refuseFirstPlay(page, "NotSupportedError");
  await page.goto("/");
  await page.getByLabel("open a video").setInputFiles(CLIP);
  await expect(page.getByRole("button", { name: "play", exact: true })).toBeVisible();
  await page.waitForTimeout(500);
  expect(await state(page)).toMatchObject({ paused: true, muted: false });
});

test("the keys: play and pause, five seconds either way, the volume, mute, the speed", async ({ page }) => {
  await page.goto("/");
  await openClip(page);
  const key = (k: string) => page.keyboard.press(k);

  await key("Space");
  await expect.poll(async () => (await state(page)).paused).toBe(true);
  await key("Home");
  await expect.poll(async () => (await state(page)).time).toBe(0);
  await key("ArrowRight");
  await expect.poll(async () => (await state(page)).time).toBeCloseTo(5, 1);
  await key("ArrowRight");
  await key("ArrowLeft");
  await expect.poll(async () => (await state(page)).time).toBeCloseTo(5, 1);
  await key("ArrowLeft");
  await key("ArrowLeft");
  // never before the start
  await expect.poll(async () => (await state(page)).time).toBe(0);

  await key("ArrowDown");
  await expect.poll(async () => (await state(page)).volume).toBe(0.9);
  await key("ArrowUp");
  await expect.poll(async () => (await state(page)).volume).toBe(1);
  await key("m");
  await expect.poll(async () => (await state(page)).muted).toBe(true);
  await expect(page.getByRole("button", { name: "unmute" })).toBeVisible();
  await key("m");
  await expect.poll(async () => (await state(page)).muted).toBe(false);

  await key(">");
  await expect.poll(async () => (await state(page)).rate).toBe(1.5);
  await key("<");
  await key("<");
  await expect.poll(async () => (await state(page)).rate).toBe(0.5);
  await expect(page.getByRole("combobox", { name: "speed" })).toHaveValue("0.5");

  await key("k");
  await expect.poll(async () => (await state(page)).paused).toBe(false);

  // and the player names them all
  const named = (await player(page).getAttribute("aria-keyshortcuts"))!.split(" ");
  for (const k of ["Space", "K", "P", "M", "F", "C", "<", ">", "ArrowLeft", "ArrowRight", "Home", "End"]) {
    expect(named, k).toContain(k);
  }
});

test("with less motion asked for, the word over the picture shows without its fade, then goes", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  await openClip(page);
  await page.keyboard.press("ArrowRight");
  const word = page.getByText("+5 s", { exact: true });
  await expect(word).toBeVisible();
  await expect(word).toHaveCSS("animation-name", "none");
  await expect(word).toHaveCount(0, { timeout: 2000 });
});

test("a key held down turns what it toggles once, not on and off", async ({ page }) => {
  await page.goto("/");
  await openClip(page);
  // a second down before the up is the key repeating
  for (const k of ["k", "m"]) {
    await page.keyboard.down(k);
    await page.keyboard.down(k);
    await page.keyboard.up(k);
  }
  await expect.poll(async () => (await state(page)).paused).toBe(true);
  await expect.poll(async () => (await state(page)).muted).toBe(true);
});

test("after a click on the round buttons, space still plays", async ({ page }) => {
  await page.goto("/");
  await openClip(page);
  await page.keyboard.press("Space");
  await page.keyboard.press("Home");
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("ArrowRight");
  await expect.poll(async () => (await state(page)).time).toBeCloseTo(10, 1);
  // back 5 s, the first of the three over the paused picture
  await page.locator("[aria-hidden] > div > button").first().click();
  await expect.poll(async () => (await state(page)).time).toBeCloseTo(5, 1);
  await page.keyboard.press("Space");
  await expect.poll(async () => (await state(page)).paused).toBe(false);
  expect((await state(page)).time).toBeGreaterThanOrEqual(5);
});

test("the bar steps aside while it plays, and comes back for the pointer or the keyboard", async ({ page }) => {
  await page.goto("/");
  await openClip(page);
  const box = (await player(page).boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 3);
  await expect(bar(page)).toHaveAttribute("data-bar", "shown");
  // the original's 2.3 s, once the pointer rests
  await expect(bar(page)).toHaveAttribute("data-bar", "aside", { timeout: 4000 });
  await expect(bar(page)).toHaveCSS("opacity", "0");
  await page.mouse.move(box.x + box.width / 2 + 20, box.y + box.height / 3);
  await expect(bar(page)).toHaveAttribute("data-bar", "shown");
  await expect(bar(page)).toHaveCSS("opacity", "1");

  await expect(bar(page)).toHaveAttribute("data-bar", "aside", { timeout: 4000 });
  await tabIntoBar(page);
  await expect(bar(page)).toHaveAttribute("data-bar", "shown");
  await expect(bar(page)).toHaveCSS("opacity", "1");

  // paused, it stays
  await page.keyboard.press("k");
  await page.waitForTimeout(2600);
  await expect(bar(page)).toHaveAttribute("data-bar", "shown");
});

test("after a click in the bar, it still steps aside, and the subtitles come down with it", async ({ page }) => {
  await page.goto("/");
  await openClip(page);
  await addSubtitles(page, "clip.vtt", VTT);
  await expect.poll(() => cue(page)).toBe("hello from a vtt");
  const seek = page.getByRole("slider", { name: "seek" });
  const b = (await seek.boundingBox())!;
  await page.mouse.click(b.x + b.width * 0.2, b.y + b.height / 2);
  await expect(seek).toBeFocused();

  // a click's focus isn't the keyboard's: once the pointer rests, the bar goes, and lets clicks through
  await expect(bar(page)).toHaveAttribute("data-bar", "aside", { timeout: 4000 });
  await expect(bar(page)).toHaveCSS("opacity", "0");
  await expect(bar(page)).toHaveCSS("pointer-events", "none");
  // the words drop to the foot of the picture, where the bar was
  const stage = (await player(page).boundingBox())!;
  await expect
    .poll(() => page.locator("[data-cue]").evaluate((el) => parseFloat(getComputedStyle(el).bottom)))
    .toBeCloseTo(stage.height * 0.06, 0);
});

test("while the keyboard is in the bar, it stays, and the subtitles stay above it", async ({ page }) => {
  await page.goto("/");
  await openClip(page);
  await addSubtitles(page, "clip.vtt", VTT);
  await expect.poll(() => cue(page)).toBe("hello from a vtt");
  await tabIntoBar(page);
  // longer than the pointer's 2.3 s
  await page.waitForTimeout(3000);
  await expect(bar(page)).toHaveAttribute("data-bar", "shown");
  await expect(bar(page)).toHaveCSS("opacity", "1");
  await expect
    .poll(async () => {
      const words = (await page.locator("[data-cue] span").boundingBox())!;
      const top = (await bar(page).boundingBox())!.y;
      return words.y + words.height <= top;
    })
    .toBe(true);
});

test("subtitles from a .vtt show beside the video, and the CC button and c hide them", async ({ page }) => {
  await page.goto("/");
  await openClip(page);
  await page.getByLabel("subtitles", { exact: true }).setInputFiles({
    name: "clip.vtt",
    mimeType: "text/vtt",
    buffer: Buffer.from(VTT),
  });
  await expect(status(page)).toHaveText("Subtitles from clip.vtt.");
  await expect.poll(() => cue(page)).toBe("hello from a vtt");

  await page.getByRole("button", { name: "hide the subtitles" }).click();
  await expect.poll(() => cue(page)).toBeNull();
  // from the button the click left the focus on
  await page.keyboard.press("c");
  await expect.poll(() => cue(page)).toBe("hello from a vtt");
  await expect(page.getByRole("button", { name: "hide the subtitles" })).toBeVisible();
});

test("subtitles from an .srt are rewritten as WebVTT, and show", async ({ page }) => {
  await page.goto("/");
  await openClip(page);
  await page.getByLabel("subtitles", { exact: true }).setInputFiles({
    name: "clip.srt",
    mimeType: "application/x-subrip",
    buffer: Buffer.from(SRT),
  });
  await expect(status(page)).toHaveText("Subtitles from clip.srt.");
  await expect.poll(() => cue(page)).toBe("hello from an srt");
});

test("subtitles read as written: their escapes spelled out, an SRT's tags and marks left out", async ({ page }) => {
  await page.goto("/");
  await openClip(page);
  await addSubtitles(page, "clip.vtt", "WEBVTT\n\n00:00.000 --> 00:11.000\nfish &amp; chips &lt;3\n");
  await expect.poll(() => cue(page)).toBe("fish & chips <3");
  await addSubtitles(
    page,
    "clip.srt",
    "1\n00:00:00,000 --> 00:00:11,000\n{\\an8}<i>left --> right</i>\n",
    "application/x-subrip",
  );
  await expect.poll(() => cue(page)).toBe("left --> right");
});

test("an older SRT, in Windows-1252 rather than UTF-8, still reads", async ({ page }) => {
  await page.goto("/");
  await openClip(page);
  // café “hi”, as Windows wrote it
  const words = Buffer.from([0x63, 0x61, 0x66, 0xe9, 0x20, 0x93, 0x68, 0x69, 0x94]);
  const latin = Buffer.concat([Buffer.from("1\n00:00:00,000 --> 00:00:11,000\n"), words, Buffer.from("\n")]);
  await addSubtitles(page, "clip.srt", latin, "application/x-subrip");
  await expect.poll(() => cue(page)).toBe("café “hi”");
});

test("subtitles this browser can't read are said so", async ({ page }) => {
  await page.goto("/");
  await openClip(page);
  await page.evaluate(() => {
    const gone = () => Promise.reject(new DOMException("the file is gone", "NotReadableError"));
    Blob.prototype.arrayBuffer = gone;
    Blob.prototype.text = gone;
  });
  await addSubtitles(page, "clip.vtt", VTT);
  await expect(status(page)).toHaveText("This browser couldn't read clip.vtt.");
});

test("subtitles still being read when another video opens are left out", async ({ page }) => {
  await page.goto("/");
  await openClip(page);
  // reading waits for the test to let it go, and says when it's done
  await page.evaluate(() => {
    const w = window as unknown as { release: () => void; read: boolean };
    const gate = new Promise<void>((go) => (w.release = go));
    for (const how of ["arrayBuffer", "text"] as const) {
      const read = Blob.prototype[how] as (this: Blob) => Promise<unknown>;
      Object.assign(Blob.prototype, {
        [how](this: Blob) {
          return gate.then(() => read.call(this)).finally(() => (w.read = true));
        },
      });
    }
  });
  await addSubtitles(page, "first.vtt", VTT);
  await page
    .getByLabel("another video")
    .setInputFiles({ name: "second.webm", mimeType: "video/webm", buffer: readFileSync(CLIP) });
  await expect(status(page)).toHaveText("Playing second.webm.");

  await page.evaluate(() => (window as unknown as { release: () => void }).release());
  await page.waitForFunction(() => (window as unknown as { read?: boolean }).read);
  // a frame for what the reading would have changed
  await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => setTimeout(done, 100))));
  // no CC button: the second video has no subtitles
  await expect(page.getByRole("button", { name: /the subtitles$/ })).toHaveCount(0);
  expect(await status(page).textContent()).toBe("Playing second.webm.");
});

test("a WebVTT file with no cue in it is said so", async ({ page }) => {
  await page.goto("/");
  await openClip(page);
  await addSubtitles(page, "empty.vtt", "WEBVTT\n\njust some words, and no timing\n");
  await expect(status(page)).toHaveText("There are no subtitles in empty.vtt.");
  await expect(page.getByRole("button", { name: /the subtitles$/ })).toHaveCount(0);
});

test("a video and its subtitles dropped together both come in", async ({ page }) => {
  await page.goto("/");
  await drop(page, [clip(), text("clip.srt", SRT)]);
  await expect.poll(() => cue(page)).toBe("hello from an srt");
});

test("what isn't a video, or can't be played, or comes too early, is said so", async ({ page }) => {
  await page.goto("/");
  await drop(page, [text("clip.srt", SRT)]);
  await expect(status(page)).toHaveText("Open a video first, then its subtitles.");

  await page
    .getByLabel("open a video")
    .setInputFiles({ name: "notes.txt", mimeType: "text/plain", buffer: Buffer.from("hi") });
  await expect(status(page)).toHaveText("notes.txt isn't a video, or subtitles.");
  await expect(video(page)).toHaveCount(0);

  await page.getByLabel("open a video").setInputFiles({
    name: "broken.webm",
    mimeType: "video/webm",
    buffer: Buffer.from("not a video at all"),
  });
  await expect(status(page)).toHaveText("This browser can't play broken.webm.");

  await page.getByLabel("another video").setInputFiles(CLIP);
  await page.getByLabel("subtitles", { exact: true }).setInputFiles({
    name: "empty.srt",
    mimeType: "",
    buffer: Buffer.from("no cues in here"),
  });
  await expect(status(page)).toHaveText("There are no subtitles in empty.srt.");
});

test("picture in picture: offered where the browser has it, and entered from its button", async ({ page }) => {
  await page.goto("/");
  await openClip(page);
  const button = page.getByRole("button", { name: "picture in picture", exact: true });
  if (!(await page.evaluate(() => document.pictureInPictureEnabled))) {
    await expect(button).toHaveCount(0);
    test.info().annotations.push({
      type: "not tested",
      description: "this browser has no picture in picture: entering it from the button isn't tested here",
    });
    return;
  }
  await button.click();
  await expect.poll(() => page.evaluate(() => document.pictureInPictureElement?.tagName ?? null)).toBe("VIDEO");
  await expect(page.getByRole("button", { name: "leave picture in picture" })).toBeVisible();
  await page.getByRole("button", { name: "leave picture in picture" }).click();
  await expect.poll(() => page.evaluate(() => document.pictureInPictureElement)).toBeNull();
});

test("fullscreen, from its button and from f", async ({ page }) => {
  await page.goto("/");
  await openClip(page);
  const fullOne = () => page.evaluate(() => document.fullscreenElement?.getAttribute("aria-label") ?? null);
  await page.getByRole("button", { name: "fullscreen", exact: true }).click();
  await expect.poll(fullOne).toBe("video player: clip.webm");
  await expect(page.getByRole("button", { name: "exit fullscreen" })).toBeVisible();
  // from the button the click left the focus on
  await page.keyboard.press("f");
  await expect.poll(fullOne).toBeNull();
});

test("the accent: the 2022 blue, a swatch, or clr in the address, as the attribute was", async ({ page }) => {
  await page.goto("/");
  expect(await accent(page)).toBe("#2589ff");
  await expect(page.getByRole("button", { name: "blue" })).toHaveAttribute("aria-pressed", "true");

  await page.getByRole("button", { name: "green" }).click();
  expect(await accent(page)).toBe("#1fbf75");
  await page.reload();
  // kept by this browser
  await expect(page.getByRole("button", { name: "green" })).toHaveAttribute("aria-pressed", "true");

  await page.goto("/?clr=ff256e");
  expect(await accent(page)).toBe("#ff256e");
  await expect(page.getByRole("button", { name: "pink" })).toHaveAttribute("aria-pressed", "true");
});

/** The contrast between an element's words and its background, as WCAG counts it. */
async function legibility(el: Locator) {
  const [fg, bg] = await el.evaluate((e) => [getComputedStyle(e).color, getComputedStyle(e).backgroundColor]);
  const hex = (rgb: string) =>
    `#${rgb
      .match(/\d+/g)!
      .slice(0, 3)
      .map((n) => Number(n).toString(16).padStart(2, "0"))
      .join("")}`;
  return contrast(hex(fg), hex(bg));
}

test("the words on the accent read, whatever the colour", async ({ page }) => {
  await page.goto("/");
  const open = page.locator("label").filter({ hasText: "open a video" });
  for (const a of ACCENTS) {
    await page.getByRole("button", { name: a.name }).click();
    expect(await legibility(open), a.name).toBeGreaterThanOrEqual(4.5);
  }
  // white, asked for in the address, once vanished into white words
  await page.goto("/?clr=ffffff");
  expect(await legibility(open)).toBeGreaterThanOrEqual(4.5);
  await page.goto("/?clr=000080");
  expect(await legibility(open)).toBeGreaterThanOrEqual(4.5);
  // and the round play button over the paused picture
  await openClip(page);
  await page.keyboard.press("Space");
  expect(await legibility(page.locator("[aria-hidden] > div > button").nth(1))).toBeGreaterThanOrEqual(4.5);
});

test("with storage blocked, it opens in blue, a swatch holds for the visit, and it plays", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.addInitScript(() => {
    Object.defineProperty(window, "localStorage", {
      get() {
        throw new DOMException("blocked", "SecurityError");
      },
    });
  });
  await page.goto("/");
  expect(await accent(page)).toBe("#2589ff");
  await expect(page.getByRole("button", { name: "blue" })).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("button", { name: "pink" }).click();
  expect(await accent(page)).toBe("#ff256e");
  await expect(page.getByRole("button", { name: "pink" })).toHaveAttribute("aria-pressed", "true");
  await openClip(page);
  expect(await accent(page)).toBe("#ff256e");
  expect(errors).toEqual([]);
});

test("on a 320 px phone, the page, the player and its bar fit", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  const fits = () => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth);
  await page.goto("/");
  // a phone has nothing to drop: it's asked to play one
  await expect(page.getByRole("heading", { name: "play a video" })).toBeVisible();
  expect(await fits()).toBe(true);
  await openClip(page);
  expect(await fits()).toBe(true);
  const stage = (await player(page).boundingBox())!;
  for (const name of ["pause", "mute", "speed", "fullscreen"]) {
    const control =
      name === "speed" ? page.getByRole("combobox", { name }) : page.getByRole("button", { name, exact: true });
    const b = (await control.boundingBox())!;
    expect(b.x + b.width, name).toBeLessThanOrEqual(stage.x + stage.width);
  }
});

test("on paper, the page is light and the stage stays night", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "light" });
  await page.goto("/");
  expect(await page.evaluate(() => getComputedStyle(document.body).backgroundColor)).toBe("rgb(239, 236, 228)");
  await openClip(page);
  // the bar's glass and its words stay night's: bone on dark, over the picture
  await expect(bar(page)).toHaveCSS("color", "rgb(236, 235, 230)");
  // the same glass as on a night device: night's ink, 62% of it
  await expect(bar(page)).toHaveCSS("background-color", /^oklab\(0\.129\d* .*\/ 0\.62\)$/);
  expect(await player(page).evaluate((el) => getComputedStyle(el).backgroundColor)).toBe("rgb(0, 0, 0)");
});
