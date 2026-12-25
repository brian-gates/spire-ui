import type { CSSProperties } from "react";

// Shared by the combat stats components (StatTile, SourceBar, RoundCard, LogRow): one colour per kind of
// combat number, from the theme's --color-spire-dealt/-taken/-saved/-healed tokens. Every class is written
// out in full so Tailwind finds it. Bars for damage taken are striped (the theme's spire-taken-stripe), as in
// the Damage Charts mod; dealt can take the player's class colour (playerClassVars).

/** What a combat number is: damage dealt, damage taken, HP a Buffer saved, HP healed, or anything else. */
export type CombatTone = "dealt" | "taken" | "saved" | "healed" | "neutral";

/** Text in the tone's colour, for totals and source amounts. */
export const TONE_TEXT: Record<CombatTone, string> = {
  dealt: "text-spire-dealt",
  taken: "text-spire-taken",
  saved: "text-spire-saved",
  healed: "text-spire-healed",
  neutral: "text-spire-ink",
};

/** A log line's amount: dealt damage stays cream (its bar carries the colour), the rest take their tone. */
export const TONE_AMOUNT: Record<CombatTone, string> = { ...TONE_TEXT, dealt: "text-spire-ink" };

/** A bar's fill. Taken is striped; `bg-spire-taken` stays under it as the solid fallback. */
export const TONE_BAR: Record<CombatTone, string> = {
  dealt: "bg-spire-dealt",
  taken: "bg-spire-taken spire-taken-stripe",
  saved: "bg-spire-saved",
  healed: "bg-spire-healed",
  neutral: "bg-spire-muted",
};

/** A tile's background: the tone mixed into the page background, dark enough for the tone's text at 4.5:1. */
export const TONE_TILE: Record<CombatTone, string> = {
  dealt: "bg-[color-mix(in_srgb,var(--color-spire-dealt)_16%,var(--color-spire-bg))]",
  taken: "bg-[color-mix(in_srgb,var(--color-spire-taken)_16%,var(--color-spire-bg))]",
  saved: "bg-[color-mix(in_srgb,var(--color-spire-saved)_16%,var(--color-spire-bg))]",
  healed: "bg-[color-mix(in_srgb,var(--color-spire-healed)_16%,var(--color-spire-bg))]",
  neutral: "bg-spire-bg/60",
};

/**
 * The classes with a colour of their own, as the theme's --color-class-* tokens and the mod's ClassColors
 * (Ui/Design.cs ClassHex) have them, so a player is the same colour in the game and on the web.
 */
export const CLASS_COLORS = {
  ironclad: "#ec6a5e",
  silent: "#6fbf68",
  defect: "#5fb0e8",
  regent: "#e8a944",
  necrobinder: "#c49ae6",
} as const;

export type PlayerClass = keyof typeof CLASS_COLORS;

/**
 * The class a character id names ("CHARACTER.IRONCLAD", "Ironclad" or "ironclad"), or null for one without a
 * colour of its own (a modded character, say).
 */
export function playerClassOf(character: string | null | undefined): PlayerClass | null {
  const key = (character ?? "").trim().toLowerCase().replace(/^character\./, "");
  return Object.prototype.hasOwnProperty.call(CLASS_COLORS, key) ? (key as PlayerClass) : null;
}

/**
 * Inline style that draws damage dealt in the player's class colour: it sets --color-spire-dealt to the
 * theme's --color-class-* token, so every dealt bar, number and tile underneath follows. undefined (no change)
 * for a character without a colour, which keeps the theme's dealt blue. Spread it on any element, or pass
 * `playerClass` to a combat component.
 */
export function playerClassVars(character: string | null | undefined): CSSProperties | undefined {
  const c = playerClassOf(character);
  return c ? ({ "--color-spire-dealt": `var(--color-class-${c})` } as CSSProperties) : undefined;
}

/** A bar's share clamped to 0..1; anything that is not a finite number is 0. */
export function clampFraction(v: number): number {
  return Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : 0;
}

const fmt = new Intl.NumberFormat("en-US");

/** A whole number with thousands separators ("1,204"). */
export const formatAmount = (v: number): string => fmt.format(v);

/**
 * An amount in at most four characters, for tight spots like a round's totals: as is under 1,000, then one
 * decimal ("1.1k", "9.9k"), then whole thousands ("12k", "999k"), then millions the same way ("1.2M").
 */
export function compactAmount(v: number): string {
  const n = Math.round(Number.isFinite(v) ? v : 0);
  const a = Math.abs(n);
  const sign = n < 0 ? "-" : "";
  const unit = (x: number, suffix: string) => {
    const tenths = Math.round(x * 10) / 10;
    return tenths < 10 ? `${sign}${String(tenths)}${suffix}` : `${sign}${Math.round(x)}${suffix}`;
  };
  if (a < 1000) return String(n);
  if (a < 999_500) return unit(a / 1000, "k");
  return unit(a / 1_000_000, "M");
}
