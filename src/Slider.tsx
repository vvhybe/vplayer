import { cx } from "./lib/cx";

type Props = {
  label: string;
  value: number;
  max: number;
  step?: number | "any";
  /** the filled part's colour, as a background utility */
  fill: string;
  /** how far is loaded already, for a seek bar */
  buffered?: number;
  /** what a screen reader says for the value, when the number alone wouldn't */
  valueText?: string;
  onChange: (value: number) => void;
  onKeyDown?: React.KeyboardEventHandler<HTMLInputElement>;
  className?: string;
};

/**
 * A slider drawn as the original's thin track, its knob showing when pointed at. The native range input lies
 * over it, invisible, so the pointer, the keyboard and screen readers all get the real control.
 */
export function Slider({
  label,
  value,
  max,
  step = "any",
  fill,
  buffered,
  valueText,
  onChange,
  onKeyDown,
  className,
}: Props) {
  const at = (n: number) => `${max > 0 ? Math.min(100, (n / max) * 100) : 0}%`;
  return (
    <span className={cx("group/slider relative flex h-5 items-center", className)}>
      <input
        type="range"
        aria-label={label}
        aria-valuetext={valueText}
        min={0}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(e.currentTarget.valueAsNumber)}
        onKeyDown={onKeyDown}
        className="peer absolute inset-0 z-10 size-full cursor-pointer appearance-none opacity-0 [&::-moz-range-thumb]:size-0 [&::-moz-range-thumb]:border-0 [&::-webkit-slider-thumb]:size-0 [&::-webkit-slider-thumb]:appearance-none"
      />
      <span className="pointer-events-none relative h-1 w-full overflow-hidden rounded-full bg-fg/20 group-hover/slider:h-1.5 peer-focus-visible:h-1.5 motion-safe:transition-[height]">
        {buffered !== undefined && (
          <span className="absolute inset-y-0 left-0 bg-fg/30" style={{ width: at(buffered) }} />
        )}
        <span className={cx("absolute inset-y-0 left-0", fill)} style={{ width: at(value) }} />
      </span>
      <span
        className="pointer-events-none absolute top-1/2 size-3 -translate-1/2 scale-0 rounded-full bg-fg shadow-[0_1px_4px_rgb(0_0_0/0.4)] group-hover/slider:scale-100 peer-focus-visible:scale-100 peer-focus-visible:ring-2 peer-focus-visible:ring-(--accent) motion-safe:transition-transform"
        style={{ left: at(value) }}
      />
    </span>
  );
}
