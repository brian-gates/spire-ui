import { type CSSProperties, type ReactNode, useId, useState } from "react";
import { cn } from "../lib/cn";
import { type CombatTone, playerClassVars } from "../lib/combat-tones";
import { LogRow } from "./log-row";
import { type HeadingLevel, RoundCard, type RoundForecast } from "./round-card";

export interface CombatLogRow {
  key: string | number;
  text: ReactNode;
  amount?: ReactNode;
  tone?: CombatTone;
  fraction?: number;
  icon?: ReactNode;
  accent?: string;
  barLabel?: string;
  /** The dealer's character id, for a co-op log: this row's dealt bar takes its class colour. */
  playerClass?: string | null;
}

export interface CombatLogRound {
  round: number;
  dealt: number;
  taken: number;
  rows: CombatLogRow[];
  /** Replaces "Round N", e.g. "Before the fight". */
  title?: ReactNode;
  /** The coming enemy turn (usually on the last round); null keeps its room so one arriving moves nothing. */
  forecast?: RoundForecast | null;
}

/** Which rounds of the chronology start open: all, none, or only the last (the default). */
export type CombatLogOpen = "all" | "none" | "last";

/**
 * A whole combat log: a heading, then one RoundCard per round with its LogRows. For anything between the
 * heading and the cards, compose RoundCard and LogRow yourself. `playerClass` (a character id) draws the whole
 * log's dealt side in that class's colour; a row's own `playerClass` overrides it (co-op).
 *
 * `variant="chronology"` is the Damage Charts mod's log instead: one panel holding every round as a collapsible
 * header row (its totals, "24 taken · 57 dealt", and the scaled bar from a shared centre line), rounds parted by
 * hairlines, with "Expand all" / "Collapse all" next to the heading and an optional `outcome` line at the end.
 * The rows stay written out. All rounds share one scale (`scale`, by default the fight's biggest dealt and biggest
 * taken round; forecasts are left out of it, so one arriving never moves the line). `defaultOpen` picks the rounds
 * that start open; until a round is toggled it follows that rule, so with "last" a new round opens as it arrives.
 */
export function CombatLog(props: {
  rounds: CombatLogRound[];
  title?: ReactNode;
  headingLevel?: Exclude<HeadingLevel, 6>;
  empty?: ReactNode;
  playerClass?: string | null;
  /** "cards" (default): a card per round. "chronology": one panel of collapsible rounds. */
  variant?: "cards" | "chronology";
  /** Chronology: the rounds that start open (default "last"). */
  defaultOpen?: CombatLogOpen;
  /** Chronology: what each side's full length stands for; defaults to the biggest round each way. */
  scale?: { dealt: number; taken: number };
  /** Chronology: a closing line inside the panel, e.g. "Won in 6 rounds". */
  outcome?: ReactNode;
  className?: string;
}) {
  const { rounds, title = "Combat log", headingLevel = 2, empty = "No hits recorded.", playerClass, variant = "cards", className } = props;
  const id = useId();
  const Heading = `h${headingLevel}` as const;
  const inner = (headingLevel + 1) as HeadingLevel;
  const rowsOf = (r: CombatLogRound) =>
    r.rows.map(({ key, text, ...row }) => (
      <LogRow key={key} {...row}>
        {text}
      </LogRow>
    ));
  const heading = (
    <Heading id={id} className="font-spire-display m-0 text-xl font-bold text-spire-gold">
      {title}
    </Heading>
  );
  if (variant === "chronology") {
    return (
      <Chronology
        rounds={rounds}
        id={id}
        heading={heading}
        inner={inner}
        rowsOf={rowsOf}
        empty={empty}
        defaultOpen={props.defaultOpen}
        scale={props.scale}
        outcome={props.outcome}
        className={className}
        style={playerClassVars(playerClass)}
      />
    );
  }
  return (
    <section data-slot="combat-log" aria-labelledby={id} style={playerClassVars(playerClass)} className={cn("grid min-w-0 gap-3.5", className)}>
      {heading}
      {rounds.length === 0 ? (
        <p className="m-0 text-sm text-spire-muted">{empty}</p>
      ) : (
        rounds.map((r) => (
          <RoundCard key={r.round} round={r.round} dealt={r.dealt} taken={r.taken} title={r.title} forecast={r.forecast} headingLevel={inner}>
            {rowsOf(r)}
          </RoundCard>
        ))
      )}
    </section>
  );
}

/** The chronology variant: one panel, a collapsible header row per round, "Expand all" / "Collapse all". */
function Chronology(props: {
  rounds: CombatLogRound[];
  id: string;
  heading: ReactNode;
  inner: HeadingLevel;
  rowsOf: (r: CombatLogRound) => ReactNode;
  empty: ReactNode;
  defaultOpen?: CombatLogOpen;
  scale?: { dealt: number; taken: number };
  outcome?: ReactNode;
  className?: string;
  style?: CSSProperties;
}) {
  const { rounds, id, heading, inner, rowsOf, empty, defaultOpen = "last", outcome, className, style } = props;
  // Rounds the reader has opened or closed; the rest follow defaultOpen.
  const [toggled, setToggled] = useState<ReadonlyMap<number, boolean>>(() => new Map());
  const last = rounds.length > 0 ? rounds[rounds.length - 1]!.round : null;
  const isOpen = (round: number) => toggled.get(round) ?? (defaultOpen === "all" || (defaultOpen === "last" && round === last));
  const allOpen = rounds.length > 0 && rounds.every((r) => isOpen(r.round));
  const bodyId = (round: number) => `${id}-round-${round}`;
  const setAll = (open: boolean) => setToggled(new Map(rounds.map((r) => [r.round, open])));
  const toggle = (round: number) => setToggled((m) => new Map(m).set(round, !isOpen(round)));
  const max = (pick: (r: CombatLogRound) => number) => rounds.reduce((m, r) => Math.max(m, Number.isFinite(pick(r)) ? pick(r) : 0), 0);
  const scale = props.scale ?? { dealt: max((r) => r.dealt), taken: max((r) => r.taken) };
  return (
    <section data-slot="combat-log" data-variant="chronology" aria-labelledby={id} style={style} className={cn("grid min-w-0 gap-2.5", className)}>
      <div className="flex min-w-0 flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        {heading}
        {rounds.length > 0 && (
          <button
            type="button"
            data-slot="combat-log-toggle-all"
            aria-controls={rounds.map((r) => bodyId(r.round)).join(" ")}
            onClick={() => setAll(!allOpen)}
            className="grid cursor-pointer rounded-md border border-spire-panel-edge bg-transparent px-2.5 py-1 font-[inherit] text-sm text-spire-muted hover:text-spire-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-spire-gold"
          >
            {/* Both labels share one cell, the unused one invisible, so the button keeps its width. */}
            <span aria-hidden={allOpen || undefined} className={cn("col-start-1 row-start-1", allOpen && "invisible")}>Expand all</span>
            <span aria-hidden={!allOpen || undefined} className={cn("col-start-1 row-start-1", !allOpen && "invisible")}>Collapse all</span>
          </button>
        )}
      </div>
      {rounds.length === 0 ? (
        <p className="m-0 text-sm text-spire-muted">{empty}</p>
      ) : (
        <div data-slot="combat-log-panel" className="grid min-w-0 divide-y divide-spire-panel-edge/70 rounded-lg border border-spire-panel-edge bg-spire-panel">
          {rounds.map((r) => (
            <RoundCard
              key={r.round}
              variant="row"
              round={r.round}
              dealt={r.dealt}
              taken={r.taken}
              title={r.title}
              forecast={r.forecast}
              scale={scale}
              headingLevel={inner}
              onToggle={() => toggle(r.round)}
              open={isOpen(r.round)}
              bodyId={bodyId(r.round)}
            >
              {rowsOf(r)}
            </RoundCard>
          ))}
          {outcome != null && <p data-slot="combat-log-outcome" className="m-0 px-3 py-2.5 text-sm text-spire-muted">{outcome}</p>}
        </div>
      )}
    </section>
  );
}
