// The combat components' mod-parity features in a real browser: the forecast coming and going moves nothing,
// the chronology's Expand all works, and taken bars really are striped.
import { expect, test } from "@playwright/test";

for (const width of [360, 1280]) {
  test(`a RoundCard forecast coming and going moves nothing at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/spire-ui/components/round-card");
    const preview = page.getByTestId("preview-default");
    const card = preview.locator("[data-slot=round-card]").filter({ has: page.locator("[data-slot=round-forecast]") }).first();
    await expect(card.getByRole("img", { name: /enemy turn: 12 to 18 damage expected/ })).toBeVisible();
    // Page coordinates (clicking the toggle may scroll it into view).
    const boxes = () =>
      card.evaluate((el) =>
        [el, el.querySelector("[data-slot=round-split]"), el.querySelector("[data-slot=round-forecast]"), el.querySelector("ol")].map((n) => {
          const r = n!.getBoundingClientRect();
          return [r.x + scrollX, r.y + scrollY, r.width, r.height];
        }),
      );
    const before = await boxes();
    await preview.getByTestId("toggle-forecast").click();
    await expect(card.locator("[data-slot=round-forecast]")).toHaveAttribute("data-empty", "");
    expect(await boxes()).toEqual(before);
    await preview.getByTestId("toggle-forecast").click();
    await expect(card.getByRole("img", { name: /enemy turn/ })).toBeVisible();
    expect(await boxes()).toEqual(before);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
  });
}

test("the chronology opens the last round, and Expand all opens every round without resizing", async ({ page }) => {
  await page.goto("/spire-ui/components/combat-log");
  const log = page.getByTestId("preview-default").locator("[data-slot=combat-log][data-variant=chronology]");
  const rounds = log.getByRole("button", { name: /^Round \d/ });
  await expect(rounds).toHaveCount(3);
  await expect(rounds.nth(0)).toHaveAttribute("aria-expanded", "false");
  await expect(rounds.nth(2)).toHaveAttribute("aria-expanded", "true");
  const all = log.getByRole("button", { name: "Expand all" });
  const width = (await all.boundingBox())!.width;
  await all.click();
  for (let i = 0; i < 3; i++) await expect(rounds.nth(i)).toHaveAttribute("aria-expanded", "true");
  const collapse = log.getByRole("button", { name: "Collapse all" });
  expect((await collapse.boundingBox())!.width).toBe(width);
  await collapse.click();
  for (let i = 0; i < 3; i++) await expect(rounds.nth(i)).toHaveAttribute("aria-expanded", "false");
});

test("taken bars are drawn with the 135° stripe, dealt in the class colour", async ({ page }) => {
  await page.goto("/spire-ui/components/source-bar");
  const preview = page.getByTestId("preview-default");
  const fill = (name: string) =>
    preview.locator("[data-slot=source-bar]").filter({ hasText: name }).getByRole("img").locator("div").first();
  const taken = await fill("Twig Slime (S)").evaluate((el) => getComputedStyle(el).backgroundImage);
  expect(taken).toContain("repeating-linear-gradient(135deg");
  const dealt = await fill("Bash").evaluate((el) => getComputedStyle(el).backgroundColor);
  expect(dealt).toBe("rgb(236, 106, 94)");
});
