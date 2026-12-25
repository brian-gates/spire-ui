// @vitest-environment happy-dom
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it } from "vitest";
import { CombatLog, type CombatLogRound } from "../../registry/spire/game/combat-log";
import { RoundCard } from "../../registry/spire/game/round-card";

afterEach(cleanup);

const rounds: CombatLogRound[] = [
  { round: 1, dealt: 57, taken: 0, rows: [{ key: 1, text: "Strike → Cultist", amount: "6", tone: "dealt", fraction: 0.5 }] },
  { round: 2, dealt: 12, taken: 24, rows: [{ key: 2, text: "Cultist", amount: "24", tone: "taken", fraction: 1 }] },
  { round: 3, dealt: 30, taken: 6, rows: [{ key: 3, text: "Bash → Cultist", amount: "30", tone: "dealt", fraction: 1 }], forecast: { round: 3, min: 12, max: 18 } },
];

const roundButtons = () => screen.getAllByRole("button", { name: /^Round \d/ });
const bodies = () => roundButtons().map((b) => document.getElementById(b.getAttribute("aria-controls")!)!);

describe("RoundCard row variant", () => {
  it("drops the card's frame and keeps everything else", () => {
    const { container } = render(<><RoundCard round={1} dealt={1} taken={1} /><RoundCard variant="row" round={2} dealt={1} taken={1} /></>);
    const [card, row] = [...container.querySelectorAll("[data-slot=round-card]")] as HTMLElement[];
    expect(card!.className).toMatch(/rounded-lg border border-spire-panel-edge bg-spire-panel/);
    expect(row!.dataset.variant).toBe("row");
    expect(row!.className).not.toMatch(/border|bg-spire-panel|rounded/);
    expect(row!.className).toContain("@container");
  });
});

describe("CombatLog chronology", () => {
  it("is one panel of round header rows parted by hairlines, with the written-out totals and a shared scale", () => {
    const { container } = render(<CombatLog variant="chronology" rounds={rounds} outcome="Won in 3 rounds" />);
    const log = container.querySelector("[data-slot=combat-log]") as HTMLElement;
    expect(log.dataset.variant).toBe("chronology");
    const panel = log.querySelector("[data-slot=combat-log-panel]") as HTMLElement;
    expect(panel.className).toMatch(/divide-y/);
    expect(panel.className).toMatch(/border border-spire-panel-edge bg-spire-panel/);
    const rows = [...panel.querySelectorAll("[data-slot=round-card]")] as HTMLElement[];
    expect(rows.map((r) => r.dataset.variant)).toEqual(["row", "row", "row"]);
    expect(screen.getAllByRole("heading", { level: 3 }).map((h) => h.textContent?.replace(/\s+/g, " "))).toEqual([
      expect.stringContaining("Round 1"), expect.stringContaining("Round 2"), expect.stringContaining("Round 3"),
    ]);
    // "taken · dealt" from a centre line, every round against the biggest round each way (forecast left out).
    expect(rows[1]!.textContent).toContain("24 taken·12 dealt");
    for (const r of rows) expect((r.querySelector("[data-slot=round-split]") as HTMLElement).style.gridTemplateColumns).toBe("24fr 57fr");
    // The rows stay written out.
    expect(within(rows[0]!).getByText("Strike → Cultist", { exact: false })).toBeTruthy();
    expect(within(panel).getByText("Won in 3 rounds").dataset.slot).toBe("combat-log-outcome");
  });
  it("opens only the last round by default; each header toggles its rows", async () => {
    render(<CombatLog variant="chronology" rounds={rounds} />);
    expect(roundButtons().map((b) => b.getAttribute("aria-expanded"))).toEqual(["false", "false", "true"]);
    expect(bodies().map((b) => b.hidden)).toEqual([true, true, false]);
    await userEvent.click(roundButtons()[0]!);
    expect(bodies().map((b) => b.hidden)).toEqual([false, true, false]);
    await userEvent.click(roundButtons()[2]!);
    expect(bodies().map((b) => b.hidden)).toEqual([false, true, true]);
  });
  it("Expand all and Collapse all open and close every round, the button keeping its width", async () => {
    render(<CombatLog variant="chronology" rounds={rounds} />);
    const all = screen.getByRole("button", { name: "Expand all" });
    expect(all.getAttribute("aria-controls")!.split(" ")).toEqual(bodies().map((b) => b.id));
    await userEvent.click(all);
    expect(bodies().every((b) => !b.hidden)).toBe(true);
    expect(screen.getByRole("button", { name: "Collapse all" })).toBe(all);
    // Both labels are always there, one invisible, so the button's width never changes.
    expect([...all.children].map((c) => [c.textContent, c.className.includes("invisible")])).toEqual([["Expand all", true], ["Collapse all", false]]);
    await userEvent.click(all);
    expect(bodies().every((b) => b.hidden)).toBe(true);
    expect(all.textContent).toContain("Expand all");
  });
  it("follows defaultOpen, and opens a new last round as it arrives", () => {
    const { rerender } = render(<CombatLog variant="chronology" rounds={rounds} defaultOpen="none" />);
    expect(bodies().every((b) => b.hidden)).toBe(true);
    rerender(<CombatLog variant="chronology" rounds={rounds} defaultOpen="all" />);
    expect(bodies().every((b) => !b.hidden)).toBe(true);
    cleanup();
    const live = render(<CombatLog variant="chronology" rounds={rounds.slice(0, 2)} />);
    expect(bodies().map((b) => b.hidden)).toEqual([true, false]);
    live.rerender(<CombatLog variant="chronology" rounds={rounds} />);
    expect(bodies().map((b) => b.hidden)).toEqual([true, true, false]);
  });
  it("shows the last round's forecast, and takes a fixed scale and class colour", () => {
    const { container } = render(<CombatLog variant="chronology" rounds={rounds} scale={{ dealt: 100, taken: 50 }} playerClass="CHARACTER.IRONCLAD" />);
    expect(screen.getByRole("img", { name: "Round 3 enemy turn: 12 to 18 damage expected" })).toBeTruthy();
    expect((container.querySelector("[data-slot=round-split]") as HTMLElement).style.gridTemplateColumns).toBe("50fr 100fr");
    expect((container.querySelector("[data-slot=combat-log]") as HTMLElement).style.getPropertyValue("--color-spire-dealt")).toBe("var(--color-class-ironclad)");
  });
  it("a forecast coming and going keeps the scale and every round's structure", () => {
    const withNull = rounds.map((r) => (r.round === 3 ? { ...r, forecast: null } : r));
    const a = render(<CombatLog variant="chronology" rounds={withNull} />);
    const splits = () => [...document.querySelectorAll("[data-slot=round-split]")].map((s) => s.outerHTML);
    const before = splits();
    const slotClass = (document.querySelector("[data-slot=round-forecast]") as HTMLElement).className.replace(" invisible", "");
    a.rerender(<CombatLog variant="chronology" rounds={rounds.map((r) => (r.round === 3 ? { ...r, forecast: { round: 3, min: 99 } } : r))} />);
    expect(splits()).toEqual(before);
    expect((document.querySelector("[data-slot=round-forecast]") as HTMLElement).className).toBe(slotClass);
  });
  it("says so when there are no rounds, with no Expand all", () => {
    render(<CombatLog variant="chronology" rounds={[]} />);
    expect(screen.getByText("No hits recorded.")).toBeTruthy();
    expect(screen.queryByRole("button")).toBeNull();
  });
  it("leaves the default card layout as it was", () => {
    const { container } = render(<CombatLog rounds={rounds.slice(0, 2)} />);
    expect(container.querySelector("[data-slot=combat-log-panel]")).toBeNull();
    expect([...container.querySelectorAll("[data-slot=round-card]")].map((c) => (c as HTMLElement).dataset.variant)).toEqual(["card", "card"]);
    expect(screen.queryByRole("button")).toBeNull();
  });
});
