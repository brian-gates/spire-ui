// @vitest-environment happy-dom
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { CLASS_COLORS, playerClassOf, playerClassVars, TONE_BAR } from "../../registry/spire/lib/combat-tones";
import { StatTile, StatTiles } from "../../registry/spire/game/stat-tile";
import { SourceBar } from "../../registry/spire/game/source-bar";
import { RoundCard } from "../../registry/spire/game/round-card";
import { LogRow } from "../../registry/spire/game/log-row";
import { CombatLog } from "../../registry/spire/game/combat-log";
import { HpBar } from "../../registry/spire/game/hp-bar";

afterEach(cleanup);

const css = readFileSync(join(__dirname, "../../registry/spire/theme/spire.css"), "utf8");
const token = (name: string) => css.match(new RegExp(`--${name}:\\s*(#[0-9a-f]{6})`, "i"))?.[1]?.toLowerCase();
const dealtVar = (el: Element) => (el as HTMLElement).style.getPropertyValue("--color-spire-dealt");

// WCAG 2 relative luminance and contrast, and the tiles' colour-mix(in srgb, tone 16%, bg).
const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const lum = (c: number[]) => {
  const [r, g, b] = c.map((v) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
};
const contrast = (a: number[], b: number[]) => {
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
  return (hi! + 0.05) / (lo! + 0.05);
};
const mix = (a: number[], b: number[], share: number) => a.map((v, i) => v * share + b[i]! * (1 - share));

describe("class colours", () => {
  it("match the theme's --color-class-* tokens (and the mod's ClassColors)", () => {
    expect(CLASS_COLORS).toEqual({ ironclad: "#ec6a5e", silent: "#6fbf68", defect: "#5fb0e8", regent: "#e8a944", necrobinder: "#c49ae6" });
    for (const [name, hex] of Object.entries(CLASS_COLORS)) expect(token(`color-class-${name}`), name).toBe(hex);
  });
  it("read a class from any form of character id, and nothing from an unknown one", () => {
    expect(["CHARACTER.IRONCLAD", "Ironclad", " silent ", "character.necrobinder"].map(playerClassOf)).toEqual(["ironclad", "ironclad", "silent", "necrobinder"]);
    expect([undefined, null, "", "CHARACTER.THE_FOOL", "constructor", "toString"].map(playerClassOf)).toEqual([null, null, null, null, null, null]);
    expect(playerClassVars("CHARACTER.DEFECT")).toEqual({ "--color-spire-dealt": "var(--color-class-defect)" });
    expect(playerClassVars("MOD.SOMEONE")).toBeUndefined();
  });
  it("keep 4.5:1 for text on their own tinted tile and on the card panel", () => {
    const bg = rgb(token("color-spire-bg")!);
    const panel = rgb(token("color-spire-panel")!);
    const muted = rgb(token("color-spire-muted")!);
    for (const [name, hex] of Object.entries(CLASS_COLORS)) {
      const tile = mix(rgb(hex), bg, 0.16);
      expect(contrast(rgb(hex), tile), `${name} number on its tile`).toBeGreaterThanOrEqual(4.5);
      expect(contrast(muted, tile), `muted label on the ${name} tile`).toBeGreaterThanOrEqual(4.5);
      expect(contrast(rgb(hex), panel), `${name} totals on the panel`).toBeGreaterThanOrEqual(4.5);
    }
  });
});

describe("playerClass on the combat components", () => {
  it("sets the dealt token on each component's root, and leaves it alone without a class colour", () => {
    const { container } = render(
      <>
        <StatTiles label="T"><StatTile label="Dealt" value={57} tone="dealt" playerClass="CHARACTER.IRONCLAD" /></StatTiles>
        <ul><SourceBar name="Strike" amount={6} fraction={1} playerClass="CHARACTER.SILENT" /></ul>
        <RoundCard round={1} dealt={6} taken={0} playerClass="CHARACTER.REGENT" />
        <ol><LogRow amount="6" tone="dealt" fraction={1} playerClass="CHARACTER.NECROBINDER">Strike</LogRow></ol>
        <ol><LogRow amount="6" tone="dealt" fraction={1} playerClass="CHARACTER.THE_FOOL">Strike</LogRow></ol>
      </>,
    );
    const slot = (s: string) => [...container.querySelectorAll(`[data-slot=${s}]`)];
    expect(dealtVar(slot("stat-tile")[0]!)).toBe("var(--color-class-ironclad)");
    expect(dealtVar(slot("source-bar")[0]!)).toBe("var(--color-class-silent)");
    expect(dealtVar(slot("round-card")[0]!)).toBe("var(--color-class-regent)");
    expect(slot("log-row").map(dealtVar)).toEqual(["var(--color-class-necrobinder)", ""]);
  });
  it("CombatLog sets it for the whole log", () => {
    const { container } = render(<CombatLog playerClass="CHARACTER.DEFECT" rounds={[{ round: 1, dealt: 3, taken: 0, rows: [] }]} />);
    expect(dealtVar(container.querySelector("[data-slot=combat-log]")!)).toBe("var(--color-class-defect)");
  });
});

describe("the taken stripe", () => {
  it("is a 135° repeating gradient of the mod's taken reds in the theme, over a solid fallback", () => {
    expect(token("color-spire-taken-stripe")).toBe("#ff5555");
    expect(token("color-spire-taken-stripe-dark")).toBe("#5a1f22");
    const utility = css.slice(css.indexOf("@utility spire-taken-stripe"));
    expect(utility).toMatch(/background-color: var\(--color-spire-taken\)/);
    expect(utility).toMatch(/repeating-linear-gradient\(\s*135deg/);
    expect(utility).toMatch(/--spire-stripe-band, 0\.1875rem/);
    expect(TONE_BAR.taken).toBe("bg-spire-taken spire-taken-stripe");
  });
  it("fills every taken bar: SourceBar, LogRow and RoundCard (both modes)", () => {
    render(
      <>
        <ul><SourceBar name="Cultist" amount={6} fraction={1} tone="taken" barLabel="sb" /></ul>
        <ol><LogRow amount="4" tone="taken" fraction={1} barLabel="lr">Cultist</LogRow></ol>
        <RoundCard round={1} dealt={3} taken={4} />
        <RoundCard round={2} dealt={3} taken={4} scale={{ dealt: 10, taken: 10 }} />
      </>,
    );
    const imgs = screen.getAllByRole("img");
    expect((imgs[0]!.firstElementChild as HTMLElement).className).toContain("spire-taken-stripe");
    expect((imgs[1]!.firstElementChild as HTMLElement).className).toContain("spire-taken-stripe");
    expect((imgs[2]!.children[1] as HTMLElement).className).toContain("spire-taken-stripe");
    expect((imgs[2]!.children[0] as HTMLElement).className).not.toContain("stripe");
    expect((imgs[3]!.querySelector("[data-side=taken]")!.firstElementChild as HTMLElement).className).toContain("spire-taken-stripe");
  });
});

describe("HpBar loss", () => {
  const part = (c: HTMLElement, s: string) => c.querySelector(`[data-slot="${s}"]`) as HTMLElement | null;
  it("turns the end of the fill into a striped segment and says so", () => {
    const { container } = render(<HpBar current={44} max={80} loss={22} />);
    expect(part(container, "hp-bar-fill")!.style.width).toBe("27.5%");
    const loss = part(container, "hp-bar-loss")!;
    expect(loss.style.width).toBe("27.5%");
    expect(loss.className).toContain("spire-taken-stripe");
    expect(screen.getByRole("meter").getAttribute("aria-valuetext")).toBe("44/80, 22 about to be lost");
  });
  it("never takes more than the fill, and draws nothing for no loss", () => {
    const big = render(<HpBar current={10} max={80} loss={50} />);
    expect(part(big.container, "hp-bar-fill")!.style.width).toBe("0%");
    expect(part(big.container, "hp-bar-loss")!.style.width).toBe("12.5%");
    cleanup();
    const none = render(<HpBar current={10} max={80} loss={0} />);
    expect(part(none.container, "hp-bar-loss")).toBeNull();
    expect(screen.getByRole("meter").hasAttribute("aria-valuetext")).toBe(false);
  });
  it("keeps the box the same size with or without a loss", () => {
    const a = render(<HpBar current={44} max={80} />).container.firstElementChild as HTMLElement;
    const b = render(<HpBar current={44} max={80} loss={12} />).container.firstElementChild as HTMLElement;
    expect(b.getAttribute("style")).toBe(a.getAttribute("style"));
    expect(b.className).toBe(a.className);
  });
});
