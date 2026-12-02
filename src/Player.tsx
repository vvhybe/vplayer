import {
  Captions,
  CaptionsOff,
  LoaderCircle,
  Maximize,
  Minimize,
  Pause,
  PictureInPicture2,
  Play,
  RotateCcw,
  RotateCw,
  Volume1,
  Volume2,
  VolumeX,
} from "lucide-react";
import { useEffect, useEffectEvent, useRef, useState, useSyncExternalStore } from "react";
import { cx } from "./lib/cx";
import { RATES, STEP, clock, nextRate, seekTo, stepVolume } from "./media";
import { Slider } from "./Slider";
import { cueText } from "./subtitles";

/** A file the visitor opened: its object URL, and its name. */
export type Opened = { url: string; name: string };

// how long the controls stay after the pointer stops, while playing: the original's 2.3 s
const IDLE = 2300;
// the volume slider keeps the keys a slider uses itself
const SLIDER_KEYS = /^(Arrow|Page|Home$|End$)/;
// the keys that turn something on and off: held down, they turn it once
const TOGGLES = new Set([" ", "k", "p", "m", "f", "c"]);

/** What the player shows, read off the video whenever it reports a change. */
type Media = {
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

const START: Media = {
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

/** How far the browser has loaded from where the video is now. */
function bufferedEnd(v: HTMLVideoElement) {
  for (let i = 0; i < v.buffered.length; i++) {
    if (v.buffered.start(i) <= v.currentTime && v.currentTime <= v.buffered.end(i)) return v.buffered.end(i);
  }
  return 0;
}

const read = (v: HTMLVideoElement): Media => ({
  time: v.currentTime,
  duration: v.duration,
  buffered: bufferedEnd(v),
  playing: !v.paused && !v.ended,
  waiting: !v.paused && v.readyState < HTMLMediaElement.HAVE_FUTURE_DATA,
  ready: v.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA,
  volume: v.volume,
  muted: v.muted,
  rate: v.playbackRate,
});

// Picture in picture is there or not for the whole visit; Firefox offers its own button instead
const never = () => () => {};
const usePictureInPicture = () =>
  useSyncExternalStore(
    never,
    () => Boolean(document.pictureInPictureEnabled),
    () => false,
  );

/** iPhone Safari can't put an element in full screen, only a video, under its own name. */
type IOSVideo = HTMLVideoElement & { webkitEnterFullscreen?: () => void };

/** Keys typed into these are theirs, not the player's. */
const typing = (t: EventTarget | null) =>
  t instanceof HTMLSelectElement ||
  t instanceof HTMLTextAreaElement ||
  (t instanceof HTMLInputElement && t.type !== "range") ||
  (t instanceof HTMLElement && t.isContentEditable);

type Side = "left" | "center" | "right";
const SIDE: Record<Side, string> = {
  left: "left-[12%] -translate-y-1/2",
  center: "left-1/2 -translate-1/2",
  right: "right-[12%] -translate-y-1/2",
};

// the round buttons are the pointer's: a click on one leaves the focus where it was, so space still plays
const keepFocus = (e: React.PointerEvent) => e.preventDefault();

// the original's round buttons over a paused video
const ROUND =
  "grid place-items-center rounded-full motion-safe:transition-[scale,background-color] motion-safe:hover:scale-105 motion-safe:active:scale-90";

function Control({ label, onClick, children }: { label: string; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={onClick}
      className="grid size-8 shrink-0 place-items-center rounded-lg hover:bg-fg/10 hover:text-(--accent) focus-visible:text-(--accent) [&>svg]:size-[18px]"
    >
      {children}
    </button>
  );
}

type Props = {
  video: Opened;
  subtitles: Opened | null;
  /** the video can't be played by this browser */
  onFailed: () => void;
  /** the subtitles loaded, and hold no cue the browser could read */
  onEmptySubtitles: (subtitles: Opened) => void;
};

/**
 * The player: the video letterboxed on a black stage that glows in the accent, the original's three round
 * buttons while it's paused, and a glass bar of controls that steps aside while it plays. The keys work
 * anywhere on the page.
 */
export function Player({ video: opened, subtitles, onFailed, onEmptySubtitles }: Props) {
  const root = useRef<HTMLDivElement>(null);
  const video = useRef<HTMLVideoElement>(null);
  const track = useRef<HTMLTrackElement>(null);
  const idleTimer = useRef<number>(undefined);
  const [media, setMedia] = useState<Media>(START);
  const [idle, setIdle] = useState(false);
  const [full, setFull] = useState(false);
  const [inPicture, setInPicture] = useState(false);
  const [failed, setFailed] = useState(false);
  // the subtitles hidden with the CC button, by their file: new ones show
  const [hiddenFor, setHiddenFor] = useState<string | null>(null);
  const [flash, setFlash] = useState<{ text: string; side: Side; n: number } | null>(null);
  // the keyboard's focus is in the bar: it stays while it is (a click's focus doesn't keep it)
  const [held, setHeld] = useState(false);
  const pip = usePictureInPicture();

  useEffect(() => {
    const change = () => setFull(document.fullscreenElement === root.current);
    document.addEventListener("fullscreenchange", change);
    return () => document.removeEventListener("fullscreenchange", change);
  }, []);
  useEffect(() => {
    const timer = idleTimer;
    return () => window.clearTimeout(timer.current);
  }, []);

  // React has no props for these: the button says whether the video is in its own window
  useEffect(() => {
    const v = video.current;
    if (!v) return;
    const enter = () => setInPicture(true);
    const leave = () => setInPicture(false);
    v.addEventListener("enterpictureinpicture", enter);
    v.addEventListener("leavepictureinpicture", leave);
    return () => {
      v.removeEventListener("enterpictureinpicture", enter);
      v.removeEventListener("leavepictureinpicture", leave);
    };
  }, []);

  // a video the visitor opened starts at once, with its sound if the browser allows, muted if not
  useEffect(() => {
    const v = video.current;
    if (!v) return;
    v.play().catch(() => {
      if (!v.isConnected) return;
      v.muted = true;
      return v.play().catch(() => {});
    });
  }, []);

  // new subtitles show; the CC button hides and shows them
  const captions = Boolean(subtitles) && hiddenFor !== subtitles?.url;
  // the browser follows the cues ("hidden": read, not drawn) and the player draws them itself, above its bar
  const [cue, setCue] = useState("");
  const emptied = useEffectEvent(() => {
    if (subtitles) onEmptySubtitles(subtitles);
  });
  useEffect(() => {
    const el = track.current;
    const t = el?.track;
    if (!el || !t) return;
    t.mode = "hidden";
    const change = () =>
      setCue(
        Array.from(t.activeCues ?? [])
          .map((c) => cueText((c as VTTCue).text))
          .join("\n"),
      );
    // a WebVTT file may hold no cue the browser can read: the page says so
    const loaded = () => {
      if (!t.cues?.length) emptied();
    };
    const failed = () => emptied();
    t.addEventListener("cuechange", change);
    el.addEventListener("load", loaded);
    el.addEventListener("error", failed);
    return () => {
      t.removeEventListener("cuechange", change);
      el.removeEventListener("load", loaded);
      el.removeEventListener("error", failed);
      setCue("");
    };
  }, [subtitles]);

  const sync = (e: React.SyntheticEvent<HTMLVideoElement>) => setMedia(read(e.currentTarget));
  const silent = media.muted || media.volume === 0;

  /** Brings the controls back, and puts them away again once the pointer rests. */
  function poke() {
    setIdle(false);
    window.clearTimeout(idleTimer.current);
    idleTimer.current = window.setTimeout(() => setIdle(true), IDLE);
  }

  /** A word over the picture for a moment: how far a skip went, the volume, the speed. */
  const say = (text: string, side: Side = "center") => setFlash((f) => ({ text, side, n: (f?.n ?? 0) + 1 }));

  function toggle() {
    const v = video.current;
    if (!v) return;
    // a refused play() leaves it paused, which the controls show
    if (v.paused || v.ended) v.play().catch(() => {});
    else v.pause();
  }

  // the video itself is read, not what was last drawn: two quick presses must both count
  function seek(to: number) {
    const v = video.current;
    const at = v && seekTo(to, v.duration);
    if (v && at !== null) v.currentTime = at;
  }

  function skip(by: number) {
    seek((video.current?.currentTime ?? 0) + by);
    say(by < 0 ? `−${-by} s` : `+${by} s`, by < 0 ? "left" : "right");
  }

  function setVolume(to: number, announce = false) {
    const v = video.current;
    if (!v) return;
    v.volume = to;
    v.muted = to === 0;
    if (announce) say(`volume ${Math.round(to * 100)}%`);
  }

  /** The volume heard now: none while muted. */
  const heard = () => {
    const v = video.current;
    return !v || v.muted ? 0 : v.volume;
  };

  function toggleMute() {
    const v = video.current;
    if (!v) return;
    if (heard() > 0) v.muted = true;
    else {
      v.muted = false;
      if (v.volume === 0) v.volume = 1;
    }
  }

  function setRate(to: number) {
    if (video.current) video.current.playbackRate = to;
    say(`${to}×`);
  }

  function fullscreen() {
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    else if (document.fullscreenEnabled) root.current?.requestFullscreen().catch(() => {});
    else (video.current as IOSVideo | null)?.webkitEnterFullscreen?.();
  }

  function pictureInPicture() {
    if (document.pictureInPictureElement) document.exitPictureInPicture().catch(() => {});
    else video.current?.requestPictureInPicture().catch(() => {});
  }

  function toggleCaptions() {
    if (!subtitles) return;
    setHiddenFor(captions ? subtitles.url : null);
    say(captions ? "subtitles off" : "subtitles on");
  }

  // the original's keys (space and p, the arrows for 5 s) and the ones a player is expected to have
  const onKey = useEffectEvent((e: KeyboardEvent) => {
    if (e.metaKey || e.ctrlKey || e.altKey || e.defaultPrevented || typing(e.target)) return;
    // a focused button keeps its space and its Enter
    if ((e.key === " " || e.key === "Enter") && e.target instanceof HTMLButtonElement) return;
    const key = e.key.length === 1 ? e.key.toLowerCase() : e.key;
    if (e.repeat && TOGGLES.has(key)) {
      e.preventDefault();
      return;
    }
    if (key === " " || key === "k" || key === "p") toggle();
    else if (key === "ArrowLeft") skip(-STEP);
    else if (key === "ArrowRight") skip(STEP);
    else if (key === "ArrowUp") setVolume(stepVolume(heard(), 0.1), true);
    else if (key === "ArrowDown") setVolume(stepVolume(heard(), -0.1), true);
    else if (key === "Home") seek(0);
    else if (key === "End") seek(Infinity);
    else if (key === "m") toggleMute();
    else if (key === "f") fullscreen();
    else if (key === "c") toggleCaptions();
    else if (key === "<") setRate(nextRate(video.current?.playbackRate ?? 1, -1));
    else if (key === ">") setRate(nextRate(video.current?.playbackRate ?? 1, 1));
    else return;
    e.preventDefault();
    poke();
  });
  useEffect(() => {
    const listen = (e: KeyboardEvent) => onKey(e);
    window.addEventListener("keydown", listen);
    return () => window.removeEventListener("keydown", listen);
  }, []);

  // the one answer to whether the bar shows: its look, the subtitles' place and the pointer all follow it
  const bar = !media.playing || !idle || held;
  const VolumeIcon = silent ? VolumeX : media.volume < 0.5 ? Volume1 : Volume2;

  return (
    <div
      ref={root}
      role="group"
      aria-label={`video player: ${opened.name}`}
      aria-keyshortcuts="Space K P M F C ArrowLeft ArrowRight ArrowUp ArrowDown Home End < >"
      onPointerMove={poke}
      onPointerDown={poke}
      onFocus={poke}
      className={cx(
        "@container relative aspect-video w-full overflow-hidden bg-black text-fg",
        // the stage is night whatever the page is: its glass and its words stay dark over the picture
        "[--color-bg:#070708] [--color-dim:#8d8c88] [--color-edge:#2a2a28] [--color-fg:#ecebe6]",
        full ? "rounded-none" : "rounded-2xl shadow-[0_0_8px_2px_var(--accent)]",
        !bar && "cursor-none",
      )}
    >
      <video
        ref={video}
        src={opened.url}
        playsInline
        preload="auto"
        onClick={toggle}
        onLoadedMetadata={sync}
        onLoadedData={sync}
        onDurationChange={sync}
        onTimeUpdate={sync}
        onProgress={sync}
        onPlay={(e) => {
          sync(e);
          poke();
        }}
        onPlaying={sync}
        onPause={sync}
        onWaiting={sync}
        onCanPlay={sync}
        onSeeking={sync}
        onSeeked={sync}
        onEnded={sync}
        onVolumeChange={sync}
        onRateChange={sync}
        onError={() => {
          setFailed(true);
          onFailed();
        }}
        className="absolute inset-0 size-full object-contain"
      >
        {subtitles && <track ref={track} key={subtitles.url} kind="subtitles" src={subtitles.url} label="subtitles" />}
      </video>

      {/* the original's opening: back 5 s, play, on 5 s, while it's paused (the keys and the bar do the same) */}
      {!media.playing && !failed && (
        // centred in the picture above the bar, and smaller in a small player
        <div aria-hidden className="pointer-events-none absolute inset-0 grid place-items-center pb-16">
          <div className="pointer-events-auto flex items-center gap-4 @sm:gap-6">
            <button
              type="button"
              tabIndex={-1}
              onPointerDown={keepFocus}
              onClick={() => skip(-STEP)}
              className={cx(ROUND, "size-9 glass @sm:size-12")}
            >
              <RotateCcw className="size-4 @sm:size-5" />
            </button>
            <button
              type="button"
              tabIndex={-1}
              onPointerDown={keepFocus}
              onClick={toggle}
              // the original's play button took the accent once the video had loaded
              className={cx(ROUND, "size-12 @sm:size-18", media.ready ? "bg-(--accent) text-white" : "glass")}
            >
              <Play className="size-5 translate-x-0.5 fill-current @sm:size-8" />
            </button>
            <button
              type="button"
              tabIndex={-1}
              onPointerDown={keepFocus}
              onClick={() => skip(STEP)}
              className={cx(ROUND, "size-9 glass @sm:size-12")}
            >
              <RotateCw className="size-4 @sm:size-5" />
            </button>
          </div>
        </div>
      )}

      {media.waiting && (
        <LoaderCircle
          aria-hidden
          className="pointer-events-none absolute top-1/2 left-1/2 size-10 -translate-1/2 text-white motion-safe:animate-spin"
        />
      )}

      {failed && (
        // the status under the player says it to a screen reader
        <p aria-hidden className="absolute inset-0 grid place-items-center p-6 text-center text-sm text-white">
          This browser can&apos;t play this video.
        </p>
      )}

      {captions && cue && (
        <p
          data-cue
          className={cx(
            "pointer-events-none absolute inset-x-[6%] text-center leading-snug whitespace-pre-line text-white",
            "text-[clamp(0.8rem,2.6cqw,2.4rem)] motion-safe:transition-[bottom] motion-safe:duration-300",
            // above the bar while it shows (its top is 4.875rem up at most), at the foot of the picture once it's gone
            bar ? "bottom-[5.25rem]" : "bottom-[6%]",
          )}
        >
          <span className="rounded-md bg-black/75 box-decoration-clone px-[0.4em] py-[0.1em]">{cue}</span>
        </p>
      )}

      {flash && (
        <span
          key={flash.n}
          aria-hidden
          className={cx(
            "pointer-events-none absolute top-1/2 rounded-full px-4 py-1.5 text-sm font-semibold tabular-nums glass",
            "motion-safe:animate-[fade_300ms_ease-in_500ms_reverse_both] motion-reduce:hidden",
            SIDE[flash.side],
          )}
        >
          {flash.text}
        </span>
      )}

      <div
        data-bar={bar ? "shown" : "aside"}
        onFocus={(e) => setHeld(e.target.matches(":focus-visible"))}
        onBlur={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget)) setHeld(false);
        }}
        className={cx(
          "absolute inset-x-2 bottom-2 z-10 grid gap-0.5 rounded-2xl px-2.5 pt-1 pb-1.5 text-sm glass motion-safe:transition-[opacity,translate] motion-safe:duration-300 sm:inset-x-3 sm:bottom-3 sm:px-3",
          // aside, it lets a click through to the picture
          !bar && "pointer-events-none translate-y-2 opacity-0",
        )}
      >
        <Slider
          label="seek"
          value={media.time}
          max={Number.isFinite(media.duration) ? media.duration : 0}
          buffered={media.buffered}
          fill="bg-(--accent)"
          valueText={`${clock(media.time)} of ${clock(media.duration)}`}
          onChange={seek}
        />
        <div className="flex items-center gap-0.5 sm:gap-1">
          <Control label={media.playing ? "pause" : "play"} onClick={toggle}>
            {media.playing ? <Pause className="fill-current" /> : <Play className="fill-current" />}
          </Control>
          <Control label={silent ? "unmute" : "mute"} onClick={toggleMute}>
            <VolumeIcon />
          </Control>
          {/* a phone's volume is in its buttons */}
          <Slider
            label="volume"
            value={silent ? 0 : media.volume}
            max={1}
            step={0.05}
            fill="bg-fg"
            valueText={`${Math.round((silent ? 0 : media.volume) * 100)}%`}
            onChange={(v) => setVolume(v)}
            onKeyDown={(e) => SLIDER_KEYS.test(e.key) && e.stopPropagation()}
            className="hidden w-20 sm:flex"
          />
          <span className="ml-1.5 text-xs whitespace-nowrap tabular-nums sm:ml-2">
            {clock(media.time)}
            {/* a phone's narrow bar keeps the time, and leaves out the length */}
            <span className="hidden text-dim @sm:inline"> / {clock(media.duration)}</span>
          </span>
          <select
            aria-label="speed"
            title="speed"
            value={media.rate}
            onChange={(e) => setRate(Number(e.currentTarget.value))}
            className="ml-auto h-8 cursor-pointer appearance-none rounded-lg bg-transparent px-1.5 text-xs tabular-nums hover:bg-fg/10 sm:px-2"
          >
            {RATES.map((r) => (
              <option key={r} value={r} className="bg-bg text-fg">
                {r}×
              </option>
            ))}
          </select>
          {subtitles && (
            <Control label={captions ? "hide the subtitles" : "show the subtitles"} onClick={toggleCaptions}>
              {captions ? <Captions /> : <CaptionsOff />}
            </Control>
          )}
          {pip && (
            <Control label={inPicture ? "leave picture in picture" : "picture in picture"} onClick={pictureInPicture}>
              <PictureInPicture2 />
            </Control>
          )}
          <Control label={full ? "exit fullscreen" : "fullscreen"} onClick={fullscreen}>
            {full ? <Minimize /> : <Maximize />}
          </Control>
        </div>
      </div>
    </div>
  );
}
