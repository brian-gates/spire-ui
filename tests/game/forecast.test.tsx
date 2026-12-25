// @vitest-environment happy-dom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { forecastLabel, forecastText, RoundCard } from "../../registry/spire/game/round-card";

afterEach(cleanup);

const part = (c: ParentNode, s: string) => c.querySelector(`[data-slot="${s}"]`) as HTMLElement | null;

describe("forecastText", () => {
  it("writes a loss with the true minus sign and a range with an en dash", () => {
    expect(forecastText({ round: 3, min: 9 })).toBe("\u22129");
    expect(forecastText({ round: 3, min: 12, max: 18 })).toBe("\u221212\u201318");
    expect(forecastText({ round: 3, min: 12, max: 18, hidden: true })).toBe("\u221212\u201318 +?");
    expect(forecastText({ round: 3, min: 1200, max: 1500 })).toBe("\u22121,200\u20131,500");
  });
  it("keeps nothing to lose as 0, tidies a reversed or broken range", () => {
    expect(forecastText({ round: 1, min: 0 })).toBe("0");
    expect(forecastText({ round: 1, min: 0, hidden: true })).toBe("0 +?");
    expect(forecastText({ round: 1, min: 12, max: 4 })).toBe("\u221212");
    expect(forecastText({ round: 1, min: Number.NaN, max: -3 })).toBe("0");
    expect(forecastText({ round: 1, min: 0, max: 6 })).toBe("\u22120\u20136");
  });
  it("labels it in words for screen readers", () => {
    expect(forecastLabel({ round: 6, min: 12, max: 18, hidden: true })).toBe("Round 6 enemy turn: 12 to 18 damage expected, more from hidden intents");
    expect(forecastLabel({ round: 6, min: 9 })).toBe("Round 6 enemy turn: 9 damage expected");
    expect(forecastLabel({ round: 2, min: 0 })).toBe("Round 2 enemy turn: no damage expected");
  });
});

describe("RoundCard forecast", () => {
  it("draws the coming turn as one labelled image: gold round, the loss, a dashed hatched taken bar", () => {
    const { container } = render(<RoundCard round={5} dealt={20} taken={6} scale={{ dealt: 60, taken: 24 }} forecast={{ round: 5, min: 6, max: 12, hidden: true }} />);
    const f = screen.getByRole("img", { name: "Round 5 enemy turn: 6 to 12 damage expected, more from hidden intents" });
    expect(f.dataset.slot).toBe("round-forecast");
    expect(f.textContent).toContain("Enemy turn");
    expect(part(f, "round-forecast-amount")!.textContent).toBe("\u22126\u201312 +?");
    expect(part(f, "round-forecast-amount")!.className).toContain("text-spire-taken");
    expect(f.querySelector(".text-spire-gold")!.textContent).toBe("5");
    const bar = part(f, "round-forecast-bar")!;
    expect(bar.className).toContain("border-dashed");
    expect(bar.style.width).toBe("50%");
    // The sure part (up to min) is hatched more strongly, the rest of the range lightly.
    expect(part(bar, "round-forecast-sure")!.style.width).toBe("50%");
    expect(part(bar, "round-forecast-sure")!.className).toMatch(/spire-taken-stripe.*opacity-40/);
    expect(part(bar, "round-forecast-tail")!.className).toMatch(/spire-taken-stripe.*opacity-20/);
    // Same columns as the round's bar, so it hangs from the same line at the same damage per pixel; no dealt bar.
    const split = part(container, "round-split")!;
    const lines = f.lastElementChild as HTMLElement;
    expect(lines.style.gridTemplateColumns).toBe(split.style.gridTemplateColumns);
    expect(lines.querySelector("[data-side=dealt]")!.children).toHaveLength(0);
  });
  it("caps a forecast bigger than the scale and drops its outer edge", () => {
    render(<RoundCard round={2} dealt={4} taken={0} scale={{ dealt: 10, taken: 10 }} forecast={{ round: 2, min: 30 }} />);
    const bar = part(document, "round-forecast-bar")!;
    expect(bar.style.width).toBe("100%");
    expect(bar.hasAttribute("data-capped")).toBe(true);
    expect(bar.className).toContain("border-l-0");
    expect(part(bar, "round-forecast-tail")).toBeNull();
  });
  it("without a scale, sizes the taken side by the larger of taken and the forecast", () => {
    render(<RoundCard round={1} dealt={9} taken={3} forecast={{ round: 1, min: 4, max: 6 }} />);
    expect(part(document, "round-split")!.style.gridTemplateColumns).toBe("6fr 9fr");
    expect(part(document, "round-forecast-bar")!.style.width).toBe("100%");
  });
  it("draws no bar for nothing to lose but still says so", () => {
    render(<RoundCard round={1} dealt={9} taken={3} scale={{ dealt: 9, taken: 9 }} forecast={{ round: 1, min: 0 }} />);
    expect(screen.getByRole("img", { name: "Round 1 enemy turn: no damage expected" })).toBeTruthy();
    expect(part(document, "round-forecast-bar")).toBeNull();
  });
  it("stays visible while the card is collapsed", () => {
    render(<RoundCard round={4} dealt={1} taken={1} onToggle={() => {}} open={false} bodyId="b" scale={{ dealt: 9, taken: 9 }} forecast={{ round: 4, min: 3 }} />);
    expect(part(document, "round-forecast")!.hidden).toBe(false);
  });
});

describe("RoundCard forecast never shifts the layout", () => {
  // The card's structure with the forecast's own content taken out: what's left must be identical.
  const skeleton = (el: Element) => {
    const copy = el.cloneNode(true) as HTMLElement;
    const f = copy.querySelector("[data-slot=round-forecast]")!;
    const kept = { className: f.className.replace(/\s*invisible/, ""), rows: f.children.length, line: (f.firstElementChild as HTMLElement).className };
    f.replaceChildren();
    for (const a of ["role", "aria-label", "aria-hidden", "data-empty", "class"]) f.removeAttribute(a);
    return { html: copy.outerHTML, kept };
  };
  it("reserves the same room with forecast={null}: same structure, invisible and hidden from screen readers", () => {
    const scale = { dealt: 60, taken: 24 };
    const rows = <li>row</li>;
    const shown = render(<RoundCard round={5} dealt={20} taken={6} scale={scale} forecast={{ round: 5, min: 12, max: 18, hidden: true }}>{rows}</RoundCard>);
    const a = skeleton(shown.container.firstElementChild!);
    cleanup();
    const empty = render(<RoundCard round={5} dealt={20} taken={6} scale={scale} forecast={null}>{rows}</RoundCard>);
    const slot = part(empty.container, "round-forecast")!;
    expect(slot.className).toContain("invisible");
    expect(slot.getAttribute("aria-hidden")).toBe("true");
    expect(slot.getAttribute("role")).toBeNull();
    // Same text line (so the same height) even with nothing to show.
    expect(part(slot, "round-forecast-amount")).not.toBeNull();
    expect(skeleton(empty.container.firstElementChild!)).toEqual(a);
  });
  it("keeps the round's bar and totals the same with or without a forecast", () => {
    const scale = { dealt: 60, taken: 24 };
    const a = render(<RoundCard round={5} dealt={20} taken={6} scale={scale} forecast={null} />);
    const before = { split: part(a.container, "round-split")!.outerHTML, heading: a.container.querySelector("h3")!.parentElement!.outerHTML };
    cleanup();
    const b = render(<RoundCard round={5} dealt={20} taken={6} scale={scale} forecast={{ round: 5, min: 30 }} />);
    expect(part(b.container, "round-split")!.outerHTML).toBe(before.split);
    expect(b.container.querySelector("h3")!.parentElement!.outerHTML).toBe(before.heading);
  });
  it("leaves a card without the prop exactly as before", () => {
    const { container } = render(<RoundCard round={2} dealt={3} taken={15} />);
    expect(part(container, "round-forecast")).toBeNull();
    expect(part(container, "round-split")!.hasAttribute("data-scaled")).toBe(false);
  });
});
