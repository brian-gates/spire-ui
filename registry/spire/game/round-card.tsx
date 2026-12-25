import type { ReactNode } from "react";
import { cn } from "../lib/cn";
import { compactAmount, formatAmount, playerClassVars, TONE_BAR } from "../lib/combat-tones";

export type HeadingLevel = 2 | 3 | 4 | 5 | 6;

/**
 * One combat round as a card: "Round N" in gold with "d dealt · t taken" on the right, a bar split by the
 * round's dealt and taken shares, then its lines (LogRow) in an `ol`. A `@container`, so the
 * rows inside adapt to the card's own width rather than the screen's. A `section` without a name, so a
 * long fight doesn't add a landmark per round; its heading is what screen readers navigate by.
 *
 * With `onToggle` the card collapses: the heading row becomes one button (aria-expanded, aria-controls
 * `bodyId`) with a chevron, and the rows are `hidden` while `open` is false. Without it the card is as ever.
 *
 * Without `scale` the bar fills the card and is split by the round's dealt and taken shares. With `scale`
 * (the fight's biggest dealt and biggest taken round, say) it is two bars from a line instead, taken to the
 * left and dealt to the right, like negative and positive. The line sits where the two scales meet (24 taken
 * vs 154 dealt puts it 13% of the way across), so both sides are drawn at the same damage per pixel and the
 * line lines up in every round. The totals then read "taken · dealt", in the bar's order.
 *
 * Taken is drawn striped (the theme's spire-taken-stripe). `playerClass` (a character id) draws dealt in that
 * class's colour, for the card and the rows inside it.
 */
export function RoundCard(props: {
  round: number;
  dealt: number;
  taken: number;
  children?: ReactNode;
  /** The heading level of "Round N" (default 3). */
  headingLevel?: HeadingLevel;
  /** Replaces "Round N", e.g. "Before the fight". */
  title?: ReactNode;
  className?: string;
  /** Makes the card collapsible; called when the heading is pressed. */
  onToggle?: () => void;
  /** Whether the rows show (default true); only used with `onToggle`. */
  open?: boolean;
  /** The id of the rows list, so the heading button can name what it controls. */
  bodyId?: string;
  /** What each side's full length stands for (taken left of the line, dealt right); also where the line sits. */
  scale?: { dealt: number; taken: number };
  /** The player's character id ("CHARACTER.IRONCLAD"): dealt takes its class colour. */
  playerClass?: string | null;
}) {
  const { round, children, headingLevel = 3, title, className, onToggle, bodyId, playerClass } = props;
  const open = props.open ?? true;
  const dealt = Math.max(0, props.dealt);
  const taken = Math.max(0, props.taken);
  const Heading = `h${headingLevel}` as const;
  const total = dealt + taken;
  const dealtPct = total > 0 ? (dealt / total) * 100 : 0;
  const takenPct = total > 0 ? 100 - dealtPct : 0;
  const scale = props.scale ?? null;
  // Each side's share of its track, against its own scale (at most all of it); the tracks are sized by the
  // scales, so both sides are drawn at the same damage per pixel.
  const side = (v: number) => (Number.isFinite(v) && v > 0 ? v : 0);
  const dealtScale = Math.max(1, side(scale?.dealt ?? 0));
  const takenScale = Math.max(1, side(scale?.taken ?? 0));
  const half = (v: number, of: number) => (v > 0 ? Math.min(1, v / of) : 0);
  const dealtHalf = scale ? half(dealt, dealtScale) : 0;
  const takenHalf = scale ? half(taken, takenScale) : 0;
  // A drawn sliver never reads as 0%.
  const pct = (f: number) => (f > 0 ? Math.max(1, Math.round(f * 100)) : 0);
  const label =
    total === 0
      ? "No damage"
      : scale
        ? `Dealt ${pct(dealtHalf)}% of the most dealt in a round, taken ${pct(takenHalf)}% of the most taken`
        : `Dealt ${Math.round(dealtPct)}%, taken ${Math.round(takenPct)}%`;
  const totals = (
    <span className={cn("font-spire-display text-sm tabular-nums", onToggle && "font-normal")}>
      {scale ? (
        <>
          <span className="text-spire-taken">{compactAmount(taken)} taken</span>
          <span aria-hidden className="px-1.5 text-spire-muted">·</span>
          {/* A slot as wide as "999 dealt", so the dot and the taken number stay put from round to round. */}
          <span data-slot="round-dealt" className="inline-block min-w-[9.5ch] text-left text-spire-dealt">{compactAmount(dealt)} dealt</span>
        </>
      ) : (
        <>
          <span className="text-spire-dealt">{formatAmount(dealt)} dealt</span>
          <span aria-hidden className="px-1.5 text-spire-muted">·</span>
          <span className="text-spire-taken">{formatAmount(taken)} taken</span>
        </>
      )}
    </span>
  );
  return (
    <section
      data-slot="round-card"
      style={playerClassVars(playerClass)}
      className={cn("@container grid min-w-0 gap-1 rounded-lg border border-spire-panel-edge bg-spire-panel px-3 py-3 text-spire-ink", className)}
    >
      {onToggle ? (
        <Heading className="m-0 min-w-0 text-lg font-bold">
          <button
            type="button"
            aria-expanded={open}
            aria-controls={bodyId}
            onClick={onToggle}
            className="flex w-full min-w-0 cursor-pointer flex-wrap items-baseline gap-x-2.5 rounded-md border-0 bg-transparent p-0 text-left font-[inherit] text-[length:inherit] font-bold text-spire-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-spire-gold"
          >
            <span className="font-spire-display min-w-0 flex-1 text-spire-gold">{title ?? `Round ${round}`}</span>
            {totals}
            <svg aria-hidden width="12" height="8" viewBox="0 0 12 8" className={cn("shrink-0 self-center text-spire-muted transition-transform", !open && "-rotate-90")}>
              <path d="M1 1.5 6 6.5 11 1.5" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </button>
        </Heading>
      ) : (
        <div className="flex min-w-0 flex-wrap items-baseline gap-x-2.5">
          <Heading className="font-spire-display m-0 min-w-0 flex-1 text-lg font-bold text-spire-gold">
            {title ?? `Round ${round}`}
          </Heading>
          {totals}
        </div>
      )}
      {scale ? (
        <div data-slot="round-split" data-scaled="" role="img" aria-label={label} className="mb-1.5 grid h-2 gap-0.5" style={{ gridTemplateColumns: `${takenScale}fr ${dealtScale}fr` }}>
          <div data-side="taken" className="flex justify-end overflow-hidden rounded-l-full bg-spire-bg">
            {takenHalf > 0 && <div className={cn("h-full rounded-l-full", TONE_BAR.taken)} style={{ width: `${takenHalf * 100}%` }} />}
          </div>
          <div data-side="dealt" className="flex overflow-hidden rounded-r-full bg-spire-bg">
            {dealtHalf > 0 && <div className={cn("h-full rounded-r-full", TONE_BAR.dealt)} style={{ width: `${dealtHalf * 100}%` }} />}
          </div>
        </div>
      ) : (
        <div data-slot="round-split" role="img" aria-label={label} className="mb-1.5 flex h-2 overflow-hidden rounded-full bg-spire-bg">
          {dealt > 0 && <div className={cn("h-full", TONE_BAR.dealt)} style={{ width: `${dealtPct}%` }} />}
          {taken > 0 && <div className={cn("h-full", TONE_BAR.taken)} style={{ width: `${takenPct}%` }} />}
        </div>
      )}
      {children != null && (
        <ol id={bodyId} hidden={onToggle ? !open : undefined} className="m-0 grid min-w-0 list-none p-0">
          {children}
        </ol>
      )}
    </section>
  );
}
