// @vitest-environment happy-dom
import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { clampFraction, compactAmount, formatAmount } from "../../registry/spire/lib/combat-tones";
import { StatTile, StatTiles } from "../../registry/spire/game/stat-tile";
import { SourceBar } from "../../registry/spire/game/source-bar";
import { RoundCard } from "../../registry/spire/game/round-card";
import { LogRow } from "../../registry/spire/game/log-row";
import { CombatLog } from "../../registry/spire/game/combat-log";

afterEach(cleanup);

const fill = (el: Element) => (el.firstElementChild as HTMLElement | null)?.style.width;

describe("combat tones", () => {
  it("clamps fractions to 0..1 and treats non-numbers as 0", () => {
    expect([clampFraction(-1), clampFraction(0.25), clampFraction(3), clampFraction(Number.NaN), clampFraction(Infinity)]).toEqual([0, 0.25, 1, 0, 0]);
  });
  it("formats with thousands separators", () => {
    expect(formatAmount(1204)).toBe("1,204");
  });
});

describe("StatTile", () => {
  it("is a labelled dt/dd pair inside a named dl", () => {
    render(
      <StatTiles label="Totals">
        <StatTile label="Dealt" value={1204} tone="dealt" />
        <StatTile label="Healed" value={0} tone="healed" />
      </StatTiles>,
    );
    const list = screen.getAllByRole("term")[0]!.closest("dl")!;
    expect(list.getAttribute("aria-label")).toBe("Totals");
    expect([...list.querySelectorAll("dt")].map((d) => d.textContent)).toEqual(["Dealt", "Healed"]);
    expect([...list.querySelectorAll("dd")].map((d) => d.textContent)).toEqual(["1,204", "0"]);
    expect(list.querySelector("dd")!.className).toContain("text-spire-dealt");
  });
  it("shows ? for an unknown value and says unknown to screen readers", () => {
    const { container } = render(<StatTiles label="T"><StatTile label="Block" value={null} /></StatTiles>);
    const dd = container.querySelector("dd")!;
    expect(dd.querySelector("[aria-hidden]")!.textContent).toBe("?");
    expect(dd.querySelector(".sr-only")!.textContent).toBe("unknown");
  });
});

describe("SourceBar", () => {
  it("shows name and amount with a labelled bar at the given share", () => {
    render(<ul><SourceBar name="Strike" amount={6} fraction={0.75} icon={<svg data-testid="ico" />} /></ul>);
    expect(screen.getByText("Strike")).toBeTruthy();
    expect(screen.getByText("6").className).toContain("text-spire-dealt");
    const bar = screen.getByRole("img", { name: "75% of the largest" });
    expect(fill(bar)).toBe("75%");
    expect(screen.getByTestId("ico").parentElement!.getAttribute("aria-hidden")).toBe("true");
  });
  it("takes the taken tone, a custom bar label, and draws nothing for a zero share", () => {
    render(<ul><SourceBar name="Cultist" amount={0} fraction={0} tone="taken" barLabel="Cultist dealt nothing" /></ul>);
    expect(screen.getByText("0").className).toContain("text-spire-taken");
    expect(screen.getByRole("img", { name: "Cultist dealt nothing" }).children.length).toBe(0);
  });
  it("clamps an out-of-range share", () => {
    render(<ul><SourceBar name="X" amount={9} fraction={4} /></ul>);
    expect(fill(screen.getByRole("img"))).toBe("100%");
  });
});

describe("RoundCard", () => {
  it("is a section named by its heading, with totals and a split bar", () => {
    render(<RoundCard round={2} dealt={3} taken={15}><LogRow amount="3">Lightning</LogRow></RoundCard>);
    const card = screen.getByRole("heading", { level: 3, name: "Round 2" }).closest("section")!;
    // Not a named region: a long fight shouldn't add a landmark per round.
    expect(screen.queryByRole("region")).toBeNull();
    expect(card.textContent).toContain("3 dealt");
    expect(card.textContent).toContain("15 taken");
    const split = within(card).getByRole("img", { name: "Dealt 17%, taken 83%" });
    expect([...split.children].map((c) => (c as HTMLElement).style.width)).toEqual(["16.666666666666664%", "83.33333333333334%"]);
    expect(within(card).getAllByRole("listitem")).toHaveLength(1);
  });
  it("handles a round with no damage and a custom heading level and title", () => {
    render(<RoundCard round={1} dealt={0} taken={0} headingLevel={4} title="Opening" />);
    expect(screen.getByRole("heading", { level: 4, name: "Opening" })).toBeTruthy();
    const split = screen.getByRole("img", { name: "No damage" });
    expect(split.children.length).toBe(0);
    expect(screen.queryByRole("list")).toBeNull();
  });
});

describe("compactAmount", () => {
  it("keeps four characters at most", () => {
    expect([0, 7, 999, 1000, 1049, 1050, 1149, 9949, 9950, 12_345, 999_499, 999_500, 1_250_000, 12_600_000].map(compactAmount)).toEqual([
      "0", "7", "999", "1k", "1k", "1.1k", "1.1k", "9.9k", "10k", "12k", "999k", "1M", "1.3M", "13M",
    ]);
    expect(compactAmount(-1500)).toBe("-1.5k");
    expect(compactAmount(Number.NaN)).toBe("0");
  });
});

describe("RoundCard with a scale", () => {
  const halves = (split: HTMLElement) =>
    [...split.children].map((side) => ({ side: (side as HTMLElement).dataset.side, width: ((side.firstElementChild as HTMLElement | null)?.style.width ?? null) }));
  it("puts taken left and dealt right of the line, each against its own biggest round", () => {
    render(<RoundCard round={3} dealt={79} taken={11} scale={{ dealt: 154, taken: 24 }} />);
    const split = screen.getByRole("img");
    expect(halves(split)).toEqual([
      { side: "taken", width: `${(11 / 24) * 100}%` },
      { side: "dealt", width: `${(79 / 154) * 100}%` },
    ]);
    expect(split.getAttribute("aria-label")).toBe("Dealt 51% of the most dealt in a round, taken 46% of the most taken");
    // The line sits where the scales meet: 24 to 154, the same damage per pixel on both sides.
    expect(split.style.gridTemplateColumns).toBe("24fr 154fr");
    // The totals read in the bar's order: taken, then dealt.
    expect(screen.getByRole("heading").closest("section")!.textContent).toContain("11 taken·79 dealt");
    // The dealt number sits in a fixed-width, left-aligned slot so the dot doesn't move with it.
    const slot = screen.getByRole("heading").closest("section")!.querySelector("[data-slot=round-dealt]")!;
    expect(slot.className).toContain("min-w-[9.5ch]");
    expect(slot.className).toContain("text-left");
    cleanup();
    render(<RoundCard round={9} dealt={1234} taken={8} scale={{ dealt: 1234, taken: 24 }} />);
    expect(screen.getByRole("heading").closest("section")!.textContent).toContain("8 taken·1.2k dealt");
  });
  it("leaves a side empty when nothing went that way, and fills the biggest round's half", () => {
    render(<RoundCard round={6} dealt={154} taken={0} scale={{ dealt: 154, taken: 24 }} />);
    expect(halves(screen.getByRole("img"))).toEqual([
      { side: "taken", width: null },
      { side: "dealt", width: "100%" },
    ]);
  });
  it("caps a side at its half and survives a zero scale", () => {
    render(<RoundCard round={1} dealt={50} taken={5} scale={{ dealt: 20, taken: 0 }} />);
    const split = screen.getByRole("img");
    expect(halves(split).map((h) => h.width)).toEqual(["100%", "100%"]);
    expect(split.style.gridTemplateColumns).toBe("1fr 20fr");
  });
  it("never labels a drawn sliver 0%", () => {
    render(<RoundCard round={4} dealt={1} taken={0} scale={{ dealt: 300, taken: 10 }} />);
    expect(screen.getByRole("img").getAttribute("aria-label")).toBe("Dealt 1% of the most dealt in a round, taken 0% of the most taken");
  });
  it("says no damage for an empty round", () => {
    render(<RoundCard round={9} dealt={0} taken={0} scale={{ dealt: 10, taken: 10 }} />);
    expect(screen.getByRole("img", { name: "No damage" })).toBeTruthy();
  });
});

describe("RoundCard collapsing", () => {
  it("with onToggle the heading is a button that hides the rows while closed", () => {
    let toggled = 0;
    const { rerender } = render(
      <RoundCard round={2} dealt={3} taken={0} onToggle={() => toggled++} open bodyId="r2"><LogRow amount="3">Strike</LogRow></RoundCard>,
    );
    const button = screen.getByRole("button", { name: /Round 2/ });
    expect(button.getAttribute("aria-expanded")).toBe("true");
    expect(button.getAttribute("aria-controls")).toBe("r2");
    button.click();
    expect(toggled).toBe(1);
    rerender(<RoundCard round={2} dealt={3} taken={0} onToggle={() => toggled++} open={false} bodyId="r2"><LogRow amount="3">Strike</LogRow></RoundCard>);
    expect(screen.getByRole("button", { name: /Round 2/ }).getAttribute("aria-expanded")).toBe("false");
    expect((document.getElementById("r2") as HTMLElement).hidden).toBe(true);
  });
});

describe("LogRow", () => {
  it("lays out icon | text | amount | bar with the bar in its own cell", () => {
    render(<ol><LogRow amount="11 saved" tone="saved" fraction={1} icon={<svg data-testid="i" />}>Twig Slime (M)</LogRow></ol>);
    const row = screen.getByRole("listitem");
    const cells = [...row.children] as HTMLElement[];
    expect(cells).toHaveLength(4);
    expect(cells[0]!.getAttribute("aria-hidden")).toBe("true");
    expect(cells[1]!.textContent).toBe("Twig Slime (M)");
    expect(cells[2]!.textContent).toBe("11 saved");
    expect(cells[2]!.className).toContain("text-spire-saved");
    expect(cells[3]!.getAttribute("role")).toBe("img");
    expect(cells[3]!.getAttribute("aria-label")).toBe("100% of the largest");
    expect((cells[3]!.firstElementChild as HTMLElement).className).toContain("bg-spire-saved");
  });
  it("keeps dealt amounts cream with a dealt-coloured bar", () => {
    render(<ol><LogRow amount="6" tone="dealt" fraction={0.5}>Strike</LogRow></ol>);
    const cells = [...screen.getByRole("listitem").children] as HTMLElement[];
    expect(cells[2]!.className).toContain("text-spire-ink");
    expect((cells[3]!.firstElementChild as HTMLElement).className).toContain("bg-spire-dealt");
    expect(fill(cells[3]!)).toBe("50%");
  });
  it("leaves the bar cell empty without an amount, and draws an accent stripe", () => {
    const { container } = render(<ol><LogRow accent="#ec6a5e">Fire Potion used</LogRow></ol>);
    const cells = [...screen.getByRole("listitem").children] as HTMLElement[];
    expect(cells[3]!.getAttribute("aria-hidden")).toBe("true");
    expect(screen.queryByRole("img")).toBeNull();
    expect((container.querySelector("[data-slot=log-row-accent]") as HTMLElement).style.background).toBe("#ec6a5e");
  });
});

describe("CombatLog", () => {
  it("renders a heading and one card per round with its rows", () => {
    render(
      <CombatLog
        rounds={[
          { round: 1, dealt: 9, taken: 4, rows: [{ key: 1, text: "Strike → Leaf Slime (M)", amount: "6", tone: "dealt", fraction: 6 / 11 }, { key: 2, text: "Twig Slime (S)", amount: "4", tone: "taken", fraction: 4 / 11 }] },
          { round: 2, dealt: 0, taken: 0, rows: [{ key: 3, text: "", amount: "+6", tone: "healed", fraction: 6 / 11 }] },
        ]}
      />,
    );
    expect(screen.getByRole("heading", { level: 2, name: "Combat log" })).toBeTruthy();
    expect(screen.getAllByRole("heading", { level: 3 }).map((h) => h.textContent)).toEqual(["Round 1", "Round 2"]);
    const r1 = screen.getByRole("heading", { level: 3, name: "Round 1" }).closest("section")!;
    expect(within(r1).getAllByRole("listitem").map((li) => li.children[1]!.textContent)).toEqual(["Strike → Leaf Slime (M)", "Twig Slime (S)"]);
  });
  it("says so when there are no rounds", () => {
    render(<CombatLog rounds={[]} headingLevel={3} title="Log" />);
    expect(screen.getByRole("heading", { level: 3, name: "Log" })).toBeTruthy();
    expect(screen.getByText("No hits recorded.")).toBeTruthy();
  });
});
