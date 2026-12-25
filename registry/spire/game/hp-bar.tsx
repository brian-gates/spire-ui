import type { CSSProperties } from "react";
import { cn } from "../lib/cn";
import { useSpireAsset } from "../lib/assets-provider";
import { clampFraction } from "../lib/combat-tones";

// The game's health bar, redrawn in CSS: a slim track and fill that both end in a point, with the numbers drawn
// ON the bar. The label is bigger than the bar: its baseline sits near the bar's middle, so most of it rises
// above. The box is tall enough to hold the label with the bar at its bottom. Sizes in px: box height, track
// height, point depth, track edge, fill inset from the ends and from top/bottom, fill point, label size and
// outline, label offset from the bottom, the block shield's height and number size, and the narrowest the bar
// is drawn (so a 3-digit label never covers it). A label wider than its room shrinks to at least MIN_FIT of its size.
const SIZE = {
  md: { box: 22, track: 8, point: 3, edge: 1, blockEdge: 1.25, insetX: 3, insetY: 1.75, fillPoint: 2, text: 17, stroke: 5, lift: 0.5, shadow: "1.5px 1px", shield: 28, shieldText: 13, minWidth: 96 },
  sm: { box: 17, track: 6, point: 2.5, edge: 1, blockEdge: 1.25, insetX: 2.5, insetY: 1.5, fillPoint: 1.5, text: 12.5, stroke: 4, lift: 0, shadow: "1px 1px", shield: 22, shieldText: 11, minWidth: 76 },
} as const;

/** The smallest size a label shrinks to, as a share of normal; below it the label overflows rather than shrink further. */
const MIN_FIT = 0.85;
/** Average width of a label glyph (digits and the slash) in Kreon Bold, in em. */
const GLYPH = 0.56;

/** The fill's two tones with a thin lighter line between them: red, and steel blue while block is up. */
const twoTone = (top: string, line: string, bottom: string) =>
  `linear-gradient(to bottom, ${top} 0 calc(50% - 0.5px), ${line} calc(50% - 0.5px) calc(50% + 0.5px), ${bottom} calc(50% + 0.5px) 100%)`;
const FILL = { red: twoTone("#EE343F", "#F4676B", "#CA3136"), blue: twoTone("#3B6DA0", "#6E9CCB", "#274F73") };

/** A shape with its left and right ends pointed `d` px deep, the point in the vertical middle. */
const pointed = (d: number): CSSProperties => ({
  clipPath: `polygon(0 50%, ${d}px 0, calc(100% - ${d}px) 0, 100% 50%, calc(100% - ${d}px) 100%, ${d}px 100%)`,
});

/** A value as text: "?" for unknown. */
export const show = (n: number | null) => (n === null ? "?" : String(n));

// Outlined text. Where `paint-order` is supported the outline is a text stroke drawn behind the glyphs; elsewhere
// (the base) it is a ring of text-shadows, so the glyphs are never eaten by a centred stroke.
const OUTLINED =
  "[text-shadow:var(--hp-ring)] supports-[paint-order:stroke_fill]:[text-shadow:var(--hp-drop)] supports-[paint-order:stroke_fill]:[-webkit-text-stroke:var(--hp-stroke)] supports-[paint-order:stroke_fill]:[paint-order:stroke_fill]";
const outline = (width: number, color: string, drop = "none"): CSSProperties =>
  ({
    "--hp-outline": color,
    "--hp-stroke": `${width}px ${color}`,
    "--hp-ring": [[1, 0], [-1, 0], [0, 1], [0, -1], [0.7, 0.7], [-0.7, 0.7], [0.7, -0.7], [-0.7, -0.7]]
      .map(([x, y]) => `${(x! * width) / 2}px ${(y! * width) / 2}px 0 ${color}`)
      .concat(drop === "none" ? [] : [drop])
      .join(", "),
    "--hp-drop": drop,
  }) as CSSProperties;

/**
 * A game-style health bar: a dark teal pointed track, a red pointed fill sized current/max, and the numbers
 * centred on top. With `block > 0` a light-blue badge sits at the left end and the track gets a light-blue
 * outline. An unknown side shows "?" and no fill. The bar fills its container's width; the caller sets the width.
 *
 * `loss` (HP about to go, e.g. the coming enemy turn's forecast) turns the end of the fill into a striped segment,
 * the damage-taken stripe (spire-taken-stripe), as the Damage Charts mod draws its forecast bar. The fill keeps
 * what would be left; the box does not change size whether or not a loss shows.
 */
export function HpBar(props: {
  current: number | null;
  max: number | null;
  block?: number | null;
  size?: "sm" | "md";
  /** Names the bar for assistive technology (default "HP"), e.g. "Ember HP". */
  label?: string;
  /** Marks the bar as in danger: a glow around the track. */
  danger?: boolean;
  /** HP about to be lost, drawn as a striped segment at the end of the fill. */
  loss?: number | null;
  className?: string;
}) {
  const { current, max, block, size = "md", label = "HP", danger, className } = props;
  // A meter needs both values and a positive max; anything else is a labelled image carrying the text.
  const meter = current !== null && max !== null && max > 0;
  const full = meter ? clampFraction(current / max) * 100 : 0;
  // The loss can't take more than the fill has; what's left of the fill stays solid.
  const lossHp = meter && typeof props.loss === "number" && Number.isFinite(props.loss) ? Math.min(Math.max(0, current), Math.max(0, props.loss)) : 0;
  const lossPct = meter && lossHp > 0 ? Math.min(full, (Math.min(lossHp, max) * 100) / max) : 0;
  const pct = meter && lossPct > 0 ? Math.max(0, (Math.min(current, max) - lossHp) * 100) / max : full;
  const hasBlock = typeof block === "number" && block > 0;
  const s = SIZE[size];
  const shield = useSpireAsset("UI.BLOCK");
  const edge = hasBlock ? s.blockEdge : s.edge;
  // The shield is centred on the track and taller than it. Its room below the track is always reserved, so the
  // box keeps its height whether or not block is shown.
  const below = (s.shield - s.track) / 2;
  const shift = hasBlock ? s.shield * 0.35 : 0;
  const text = `${show(current)}/${show(max)}`;
  // Label size where container queries are supported: the normal size when it fits, else shrunk to fit the bar
  // (the bar's own width, with an average glyph width of GLYPH em), but never below MIN_FIT of normal. Elsewhere
  // the label keeps its normal size.
  const fit = `clamp(${s.text * MIN_FIT}px, calc((100cqw - ${shift + 2 + s.stroke}px) / ${(text.length * GLYPH).toFixed(2)}), ${s.text}px)`;
  return (
    <span
      data-slot="hp-bar"
      data-blocked={hasBlock ? "true" : undefined}
      data-danger={danger ? "true" : undefined}
      {...(meter
        ? {
            role: "meter",
            "aria-label": label,
            "aria-valuemin": 0,
            "aria-valuemax": max,
            "aria-valuenow": Math.min(max, Math.max(0, current)),
            ...(current < 0 || current > max || lossHp > 0 ? { "aria-valuetext": lossHp > 0 ? `${text}, ${lossHp} about to be lost` : text } : {}),
          }
        : { role: "img", "aria-label": `${label}: ${current === null && max === null ? "unknown" : text}` })}
      className={cn("block w-full [container-type:inline-size]", className)}
      style={{ height: s.box + below, paddingBottom: below, minWidth: s.minWidth + (hasBlock ? s.shield * 0.7 : 0) }}
    >
      <span className="relative flex h-full w-full items-end">
        <span
          className="relative block w-full"
          style={danger ? { filter: "drop-shadow(0 0 1px var(--color-spire-hp)) drop-shadow(0 0 4px var(--color-spire-hp))" } : undefined}
        >
          <span data-slot="hp-bar-track" aria-hidden className="relative block w-full" style={{ height: s.track, opacity: hasBlock ? 1 : 0.75 }}>
            <span className="absolute inset-0" style={{ ...pointed(s.point), background: hasBlock ? "#B4E2FF" : "rgb(23,47,36)" }} />
            <span className="absolute" style={{ inset: edge, ...pointed(Math.max(s.point - edge, 0)), background: "rgb(10,19,16)" }} />
          </span>
        </span>
        <span aria-hidden className="absolute flex" style={{ left: s.insetX, right: s.insetX, bottom: s.insetY, height: s.track - 2 * s.insetY, ...pointed(s.fillPoint) }}>
          <span
            data-slot="hp-bar-fill"
            className="block h-full shrink-0"
            style={{
              width: `${pct}%`,
              background: hasBlock ? FILL.blue : FILL.red,
            }}
          />
          {lossPct > 0 && <span data-slot="hp-bar-loss" className="spire-taken-stripe block h-full shrink-0" style={{ width: `${lossPct}%` }} />}
        </span>
        {hasBlock && shield.source === "extracted" ? (
          <span data-slot="hp-bar-block" className="font-spire-display absolute z-10 inline-flex items-center justify-center" style={{ left: -s.shield * 0.3, bottom: -below, height: s.shield, width: s.shield }}>
            <img
              alt=""
              aria-hidden
              height={s.shield}
              {...(shield.srcSet ? { srcSet: shield.srcSet, sizes: `${s.shield}px` } : {})}
              src={shield.src}
              className="absolute inset-0 h-full w-full object-contain"
            />
            <span
              className={cn("relative leading-none font-bold text-[#FFF6E2] tabular-nums", OUTLINED)}
              style={{ fontSize: s.shieldText, ...outline(s.stroke - 1, "#0B2A4A") }}
            >
              {block}
            </span>
          </span>
        ) : hasBlock ? (
          <span
            data-slot="hp-bar-block"
            className="font-spire-display absolute bottom-0 z-10 inline-flex items-center justify-center rounded-full font-bold text-[#0d2b44] tabular-nums"
            style={{ left: -3, height: s.track + 4, minWidth: s.track + 4, background: "#B4E2FF", fontSize: s.text - 7, paddingInline: 2 }}
          >
            {block}
          </span>
        ) : null}
        <span
          data-slot="hp-bar-label"
          aria-hidden
          className={cn(
            "font-spire-display absolute inset-x-0 z-10 text-center leading-none font-bold whitespace-nowrap text-[#FFF6E2] tabular-nums",
            "text-[length:var(--hp-size)] supports-[container-type:inline-size]:text-[length:var(--hp-fit)]",
            OUTLINED,
          )}
          style={{
            bottom: s.lift,
            left: shift,
            "--hp-size": `${s.text}px`,
            "--hp-fit": fit,
            ...outline(s.stroke, hasBlock ? "#0B2A4A" : "#900000", `${s.shadow} 0 rgba(0,0,0,0.25)`),
          } as CSSProperties}
        >
          {text}
        </span>
      </span>
    </span>
  );
}
