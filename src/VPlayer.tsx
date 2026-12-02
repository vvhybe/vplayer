import { Captions, FolderOpen, Play } from "lucide-react";
import { useEffect, useEffectEvent, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { ACCENTS, STORAGE_KEY, accentFrom, inkOn, loadAccent } from "./accent";
import { cx } from "./lib/cx";
import { STEP } from "./media";
import { Player, type Opened } from "./Player";
import { decode, isSubtitles, toVtt } from "./subtitles";

/*
 * vplayer, as first built in 2022: a video player with its own controls, a glass bar that steps aside while
 * it plays, the keys, and one colour, set by a `clr` attribute, for its seek bar, its glow and its play
 * button. It opened on a sample film; now it opens on yours, from your device, never uploaded. Since then:
 * subtitles beside the video (.vtt, or .srt rewritten as WebVTT), dropping files on the page, the swatches.
 */

/** The accent the address asks for (?clr=), or the one this browser kept, or the 2022 blue. */
function recallAccent() {
  const asked = accentFrom(location.search);
  if (asked) return asked;
  try {
    return loadAccent(localStorage.getItem(STORAGE_KEY));
  } catch {
    return loadAccent(null);
  }
}

const carriesFiles = (e: DragEvent) => Boolean(e.dataTransfer?.types.includes("Files"));
/** a file the browser may play: a video, or one the system couldn't name, which the browser can try */
const isVideo = (f: File) => (f.type ? f.type.startsWith("video/") : !isSubtitles(f.name));

const BUTTON =
  "flex cursor-pointer items-center gap-2 rounded-full px-4 py-2 text-sm font-semibold has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-(--accent) motion-safe:transition-transform motion-safe:active:scale-95";

/** A button that opens the device's files: a label round a hidden file input. */
function Picker({
  accept,
  onFiles,
  className,
  children,
}: {
  accept: string;
  onFiles: (files: File[]) => void;
  className?: string;
  children: ReactNode;
}) {
  return (
    <label className={cx(BUTTON, className)}>
      {children}
      <input
        type="file"
        accept={accept}
        className="sr-only"
        onChange={(e) => {
          onFiles(Array.from(e.currentTarget.files ?? []));
          // so choosing the same file again still counts as a change
          e.currentTarget.value = "";
        }}
      />
    </label>
  );
}

/** vplayer: your videos, from your device, with its own controls and your subtitles. */
export function VPlayer() {
  const [video, setVideo] = useState<Opened | null>(null);
  const [subtitles, setSubtitles] = useState<Opened | null>(null);
  const [message, setMessage] = useState("");
  const [dragging, setDragging] = useState(false);
  const [accent, setAccent] = useState(recallAccent);
  // the video open now, for subtitles that finish reading after another one opened
  const playing = useRef<string>(undefined);

  // the visitor's files never leave the tab: their object URLs go when others replace them, or the page closes
  useEffect(() => {
    if (!video) return;
    return () => URL.revokeObjectURL(video.url);
  }, [video]);
  useEffect(() => {
    if (!subtitles) return;
    return () => URL.revokeObjectURL(subtitles.url);
  }, [subtitles]);

  /** Plays a video; its object URL, for the subtitles that go with it. */
  function openVideo(file: File) {
    const url = URL.createObjectURL(file);
    playing.current = url;
    setVideo({ url, name: file.name });
    // the last video's subtitles aren't this one's
    setSubtitles(null);
    setMessage(`Playing ${file.name}.`);
    return url;
  }

  /** Reads subtitles for the video at `forVideo`, and puts them beside it if it's still the one open. */
  async function openSubtitles(file: File, forVideo: string) {
    let text: string;
    try {
      text = decode(await file.arrayBuffer());
    } catch {
      if (playing.current === forVideo) setMessage(`This browser couldn't read ${file.name}.`);
      return;
    }
    if (playing.current !== forVideo) return;
    const vtt = toVtt(text);
    if (!vtt) {
      setMessage(`There are no subtitles in ${file.name}.`);
      return;
    }
    setSubtitles({ url: URL.createObjectURL(new Blob([vtt], { type: "text/vtt" })), name: file.name });
    setMessage(`Subtitles from ${file.name}.`);
  }

  /** Files chosen or dropped: a video plays, subtitles go beside it, anything else is said to be neither. */
  function take(files: File[]) {
    const clip = files.find(isVideo);
    const subs = files.find((f) => isSubtitles(f.name));
    const forVideo = clip ? openVideo(clip) : video?.url;
    if (subs) {
      if (forVideo) void openSubtitles(subs, forVideo);
      else setMessage("Open a video first, then its subtitles.");
    }
    if (!clip && !subs && files[0]) setMessage(`${files[0].name} isn't a video, or subtitles.`);
  }
  const dropped = useEffectEvent(take);

  // a file dropped anywhere on the page plays, instead of the browser leaving the page for it
  useEffect(() => {
    const over = (e: DragEvent) => {
      if (!carriesFiles(e)) return;
      e.preventDefault();
      if (e.dataTransfer) e.dataTransfer.dropEffect = "copy";
      setDragging(true);
    };
    const leave = (e: DragEvent) => {
      if (!e.relatedTarget) setDragging(false);
    };
    const drop = (e: DragEvent) => {
      if (!carriesFiles(e)) return;
      e.preventDefault();
      setDragging(false);
      dropped(Array.from(e.dataTransfer?.files ?? []));
    };
    window.addEventListener("dragover", over);
    window.addEventListener("dragleave", leave);
    window.addEventListener("drop", drop);
    return () => {
      window.removeEventListener("dragover", over);
      window.removeEventListener("dragleave", leave);
      window.removeEventListener("drop", drop);
    };
  }, []);

  function pick(hex: string) {
    setAccent(hex);
    try {
      localStorage.setItem(STORAGE_KEY, hex);
    } catch {
      // blocked storage: the colour holds for this visit
    }
  }

  return (
    <div
      className="grid w-full max-w-4xl gap-4 font-ui"
      style={{ "--accent": accent, "--on-accent": inkOn(accent) } as CSSProperties}
    >
      {video ? (
        <Player
          key={video.url}
          video={video}
          subtitles={subtitles}
          onFailed={() => setMessage(`This browser can't play ${video.name}.`)}
          onEmptySubtitles={(empty) => {
            setSubtitles((now) => (now === empty ? null : now));
            setMessage(`There are no subtitles in ${empty.name}.`);
          }}
        />
      ) : (
        // min-w-0: a 16:9 box taller than its ratio on a phone mustn't widen the page to keep it
        <div className="grid aspect-video w-full min-w-0 place-items-center rounded-2xl border-2 border-dashed border-edge p-6 text-center">
          <div className="grid justify-items-center gap-4">
            <span className="grid size-16 place-items-center rounded-full bg-(--accent) text-(--on-accent) shadow-[0_0_8px_2px_var(--accent)]">
              <Play aria-hidden className="size-7 translate-x-0.5 fill-current" />
            </span>
            {/* a phone has nothing to drop */}
            <h2 className="text-xl font-semibold">
              <span className="sm:hidden">play a video</span>
              <span className="hidden sm:inline">open or drop a video</span>
            </h2>
            <Picker accept="video/*,.vtt,.srt" onFiles={take} className="bg-(--accent) text-(--on-accent)">
              <FolderOpen aria-hidden className="size-4" />
              open a video
            </Picker>
            <p className="text-xs text-dim">It plays on this device, and is never uploaded.</p>
          </div>
        </div>
      )}

      <div className="flex flex-wrap items-center gap-x-2 gap-y-3">
        {video && (
          <>
            <Picker accept="video/*,.vtt,.srt" onFiles={take} className="border border-edge hover:bg-fg/5">
              <FolderOpen aria-hidden className="size-4" />
              another video
            </Picker>
            <Picker accept=".vtt,.srt,text/vtt" onFiles={take} className="border border-edge hover:bg-fg/5">
              <Captions aria-hidden className="size-4" />
              subtitles
            </Picker>
          </>
        )}
        <div role="group" aria-label="colour" className="ml-auto flex items-center gap-1.5">
          {ACCENTS.map((a) => (
            <button
              key={a.hex}
              type="button"
              aria-label={a.name}
              title={a.name}
              aria-pressed={a.hex === accent}
              onClick={() => pick(a.hex)}
              className={cx(
                "size-6 rounded-full ring-offset-2 ring-offset-bg motion-safe:transition-transform motion-safe:hover:scale-110",
                a.hex === accent ? "ring-2 ring-fg" : "ring-1 ring-fg/15",
              )}
              style={{ backgroundColor: a.hex }}
            />
          ))}
        </div>
      </div>

      {/* always in the page, so a screen reader hears it change */}
      <p role="status" className="min-h-4 text-xs">
        {message}
      </p>
      <p className="-mt-2 hidden text-xs text-dim sm:block">
        space play · ← → {STEP} s · ↑ ↓ volume · m mute · c subtitles · f full screen · &lt; &gt; speed
      </p>

      {dragging && (
        <div className="pointer-events-none fixed inset-3 z-20 grid place-items-center rounded-3xl border-2 border-dashed border-(--accent) bg-bg/80 backdrop-blur-sm">
          <p className="text-center">
            <b className="block text-lg">drop to play</b>
            <span className="text-sm text-dim">a video, its subtitles, or both: they stay on this device</span>
          </p>
        </div>
      )}
    </div>
  );
}
