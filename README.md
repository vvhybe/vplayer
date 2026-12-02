# vplayer

A video player with its own controls.

**Use it: [vplayer.vvhybe.app](https://vplayer.vvhybe.app)**

![vplayer's blue play mark over its glass control bar, and its name](public/og.png)

## What it does

- Plays a video from your device: open it, or drop it on the page. It plays from the tab's own memory and is never
  uploaded anywhere.
- Its own controls on a glass bar that steps aside while the video plays, and comes back when you move the pointer
  or use the keyboard. Back and on five seconds, the volume, the speed from a quarter to four times, picture in
  picture where your browser has it, and full screen.
- Subtitles beside the video: a `.vtt` file plays as it is, an `.srt` is rewritten as WebVTT in your browser first.
  Drop a video and its subtitles together and both come in. The player draws the subtitles itself, above its bar,
  so they don't show in picture in picture, or in an iPhone's own full screen.
- One colour for its seek bar, its glow and its play button: pick a swatch, or set it in the address,
  `?clr=ff256e`.
- Night by default, paper when your device is in light mode; the stage stays night. Installs to a home screen.

### The keys

| key | does |
| --- | --- |
| space, k or p | play, pause |
| ← → | back, on 5 seconds |
| ↑ ↓ | volume |
| Home, End | the start, the end |
| m | mute |
| c | subtitles on, off |
| f | full screen |
| < > | slower, faster |

## What it kept, and what's new

I first built it in November 2022: a `<vplayer>` element whose `clr` attribute set its colour, a box glowing in
that colour, three round buttons over the paused picture (back five seconds, play, on five seconds), a thin seek
bar, controls that hide after a couple of seconds, and the keys. That's still its signature.

New since then: it opens on your own video instead of a sample film, dropping files, subtitles, the swatches, a
time that reads right past the hour, light mode, a rebuild in Vite, React and TypeScript, and tests. The browser
tests play a clip made for them, press the keys and read what the subtitles show.

The 2022 version is still here, untouched, at the [`original`](https://github.com/vvhybe/vplayer/tree/original)
tag.

## Run it

You need Node 24 and pnpm.

```sh
pnpm install
pnpm dev          # http://localhost:5173
```

Check it:

```sh
pnpm check                # lint, types, formatting
pnpm build && pnpm test   # unit tests, then Playwright against the build
```

The test clip is twelve seconds of a test pattern and a tone, made with [FFmpeg](https://ffmpeg.org), WebM so any
Chromium plays it:

```sh
ffmpeg -f lavfi -i "testsrc2=size=320x180:rate=12:duration=12" -f lavfi -i "sine=frequency=440:duration=12" \
  -map_metadata -1 -fflags +bitexact -flags:v +bitexact -flags:a +bitexact \
  -c:v libvpx -b:v 40k -c:a libopus -b:a 16k -ac 1 tests/fixtures/clip.webm
```

The social card is drawn in `assets/og.svg` and rendered with [resvg](https://github.com/linebender/resvg):

```sh
resvg --skip-system-fonts --use-fonts-dir assets/fonts --resources-dir public assets/og.svg public/og.png
```

## Licence

The code is MIT. The app icon and the vvhybe name and mark are not covered, and the fonts are under the SIL Open
Font License. The 2022 version at the `original` tag was published without a licence. See [LICENSE](LICENSE) and
[NOTICE](NOTICE).

---

[a vvhybe app](https://vvhybe.com)
