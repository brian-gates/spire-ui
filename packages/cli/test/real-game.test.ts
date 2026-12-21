// Opt-in check against a real local install of the game: runs only when one is found in Steam's
// usual folders (or SPIRE_UI_GAME_DIR) and not in CI. Reads the user's own files; nothing is kept.
import * as fs from "node:fs";
import { describe, expect, test } from "vitest";
import { CARD_PIECES } from "../src/card-pieces";
import { readCards, toCardStats } from "../src/card-stats";
import { mapIds, readCardLayout, readHoverTip } from "../src/extract";
import { hoverTipSlice } from "../src/hover-tip";
import { readItems, toItemStats } from "../src/item-stats";
import { Assembly } from "../src/dotnet/metadata";
import { Model } from "../src/dotnet/model";
import { defaultGameDirs, findAssembly, findPck } from "../src/game-paths";
import { readPckFile, readPckIndex } from "../src/pck";

const pck = process.env.CI ? null : [process.env.SPIRE_UI_GAME_DIR, ...defaultGameDirs(process.platform, process.env)].filter((d): d is string => !!d).map(findPck).find((p) => p) ?? null;
const dll = pck ? findAssembly(pck) : null;

describe.skipIf(!pck || !dll)("real game install (local only)", () => {
  test("known cards read from the game's code, with text from its localization", async () => {
    const cards = readCards(new Model(new Assembly(fs.readFileSync(dll!))));
    const index = await readPckIndex(pck!);
    const locEntry = index.entries.find((e) => e.path === "localization/eng/cards.json")!;
    const loc = JSON.parse((await readPckFile(pck!, locEntry)).toString("utf8")) as Record<string, string>;
    const stats = (id: string) => toCardStats(cards.get(id)!, loc[`${id.slice("CARD.".length)}.description`]);

    expect(cards.size).toBeGreaterThan(500);
    for (const id of ["CARD.BLADE_DANCE", "CARD.WHIRLWIND", "CARD.STRIKE_IRONCLAD"]) expect(cards.has(id), id).toBe(true);
    expect(stats("CARD.BLADE_DANCE")).toMatchObject({
      cost: 1,
      type: "Skill",
      rarity: "Common",
      target: "Self",
      keywords: ["Exhaust"],
      vars: { Cards: { base: 3, upgraded: 4 } },
    });
    // Text is checked by its numbers only; no game text is kept in the repo.
    const blade = stats("CARD.BLADE_DANCE");
    expect(blade.description).toContain("3");
    expect(blade.upgradedDescription).toContain("4");
    expect(blade.unknown).toBeUndefined();
    expect(stats("CARD.WHIRLWIND")).toMatchObject({ cost: "X", type: "Attack", rarity: "Uncommon", target: "AllEnemies", vars: { Damage: { base: 5, upgraded: 8 } } });
    expect(stats("CARD.STRIKE_IRONCLAD")).toMatchObject({ cost: 1, type: "Attack", rarity: "Basic", target: "AnyEnemy", vars: { Damage: { base: 6, upgraded: 9 } } });
    // How an enchantment changes each number, from the var's class and its ValueProp (powered = Move, not Unpowered).
    expect(stats("CARD.STRIKE_IRONCLAD").vars!.Damage).toMatchObject({ kind: "damage", powered: true });
    expect(stats("CARD.STRIKE_IRONCLAD").descriptionRuns).toContainEqual({ text: "6", style: "number", var: "Damage" });
    expect(stats("CARD.DEFEND_IRONCLAD").vars!.Block).toMatchObject({ kind: "block" });
    expect(stats("CARD.BURN").vars!.Damage).toMatchObject({ kind: "damage", powered: false }); // Unpowered
    expect(stats("CARD.PERFECTED_STRIKE").vars!.ExtraDamage).toMatchObject({ kind: "damage", powered: true, multiplierOnly: true });
    expect(stats("CARD.FLAME_BARRIER").vars!.DamageBack!.kind).toBeUndefined(); // a power's amount, not the card's damage
    // A CalculatedVar shows its CalculationBase out of combat (the multiplier is 0 outside combat).
    expect(stats("CARD.WAH_SYMPHONY").vars!.CalculatedDamage).toMatchObject({ base: 6, computed: true, kind: "damage", powered: true });
    expect(stats("CARD.WAH_SYMPHONY").description).toMatch(/^Deal 6 damage to ALL enemies/);
    expect(stats("CARD.PERFECTED_STRIKE").description).toMatch(/^Deal 6 damage\./);
    // Nearly every card is fully understood; the rest say what they lack.
    const partial = [...cards.values()].filter((c) => c.unknown.length);
    expect(partial.length).toBeLessThan(cards.size / 20);
  });

  test("every card piece is found, with its tint, and the card scene's layout reads", async () => {
    const index = await readPckIndex(pck!);
    const read = (e: Parameters<typeof readPckFile>[1]) => readPckFile(pck!, e);
    const ids = await mapIds(index, read, ["ui"]);
    const missing = CARD_PIECES.filter((p) => !ids.get(p.id)?.texture).map((p) => p.id);
    expect(missing).toEqual([]);
    expect(ids.get("UI.CARD_FRAME.ATTACK.GREEN")!.piece!.tint).toBeDefined();
    expect(ids.get("UI.CARD_BANNER.RARE")!.texture!.margin).toBeDefined();
    const layout = await readCardLayout(index, read);
    expect(layout).toMatchObject({ w: 300, h: 422 });
    for (const k of ["portrait", "portraitBorder", "banner", "title", "plaque", "orb", "star", "text", "enchantment", "enchantmentIcon", "enchantmentLabel"]) expect(layout!.boxes[k], k).toBeDefined();
  });

  test("relics and potions read from the game's code; the hover tip's nine-slice reads", async () => {
    const model = new Model(new Assembly(fs.readFileSync(dll!)));
    const relics = readItems(model, "relic");
    const potions = readItems(model, "potion");
    expect(relics.size).toBeGreaterThan(250);
    expect(potions.size).toBeGreaterThan(50);
    const index = await readPckIndex(pck!);
    const loc = async (file: string) => JSON.parse((await readPckFile(pck!, index.entries.find((e) => e.path === `localization/eng/${file}.json`)!)).toString("utf8")) as Record<string, string>;
    const relicLoc = await loc("relics");
    // Checked by rarity, pool and numbers only; no game text is kept in the repo.
    const burning = toItemStats(relics.get("RELIC.BURNING_BLOOD")!, relicLoc["BURNING_BLOOD.description"]);
    expect(burning).toMatchObject({ rarity: "Starter", pool: "ironclad" });
    expect(burning.description).toContain("6");
    expect(toItemStats(potions.get("POTION.FIRE_POTION")!, (await loc("potions"))["FIRE_POTION.description"])).toMatchObject({ rarity: "Common", pool: "shared", description: expect.stringContaining("20") });
    // Nearly every relic and potion is fully understood; the rest say what they lack.
    for (const all of [relics, potions]) expect([...all.values()].filter((f) => f.unknown.length).length).toBeLessThan(all.size / 20);

    const read = (e: Parameters<typeof readPckFile>[1]) => readPckFile(pck!, e);
    const patch = await readHoverTip(index, read);
    expect(patch).not.toBeNull();
    const ids = await mapIds(index, read, ["ui"]);
    expect(ids.get("UI.HOVER_TIP")?.texture).toBeTruthy();
    expect(hoverTipSlice(patch!, 320, 96)).toEqual({ left: 55, top: 43, right: 72, bottom: 21 });
  });

  test("boss map icons go to their encounters and those encounters' monsters", async () => {
    const index = await readPckIndex(pck!);
    const ids = await mapIds(index, (e) => readPckFile(pck!, e), ["monster"]);
    const monsters = [...ids].filter(([id, m]) => id.startsWith("MONSTER.") && m.texture).map(([id]) => id).sort();
    for (const id of ["MONSTER.AEONGLASS", "MONSTER.CRUSHER", "MONSTER.ROCKET", "MONSTER.KIN_PRIEST", "MONSTER.KIN_FOLLOWER", "MONSTER.VANTOM", "MONSTER.WATERFALL_GIANT"]) {
      expect(monsters, id).toContain(id);
    }
    expect(ids.get("ENCOUNTER.KAISER_CRAB_BOSS")?.texture?.entry.path).toBe(ids.get("MONSTER.CRUSHER")?.texture?.entry.path);
    // Every boss icon found named at least its encounter.
    expect([...ids.keys()].filter((id) => id.startsWith("ENCOUNTER.")).length).toBeGreaterThanOrEqual(9);
  });

  test("enchantments: every one in the game's text has an icon and a name; the removed and test ones are skipped; the tab is a card piece", async () => {
    const index = await readPckIndex(pck!);
    const ids = await mapIds(index, (e) => readPckFile(pck!, e), ["enchantment", "ui"]);
    const enchantments = [...ids].filter(([id]) => id.startsWith("ENCHANTMENT."));
    expect(enchantments.length).toBeGreaterThanOrEqual(22);
    for (const [id, m] of enchantments) {
      expect(m.texture, id).toBeTruthy();
      expect(m.name, id).toBeTruthy();
    }
    expect(ids.get("ENCHANTMENT.SHARP")).toMatchObject({ kind: "enchantment", name: "Sharp" });
    expect(ids.has("ENCHANTMENT.DEPRECATED_ENCHANTMENT") || ids.has("ENCHANTMENT.MOCK_FREE_ENCHANTMENT") || ids.has("ENCHANTMENT.FAVORED")).toBe(false);
    expect(ids.get("UI.CARD_ENCHANT_TAB")?.texture).toBeTruthy();
  });

  test("orb images go to ORB.<NAME>, the ids Spire Sync maps orb damage to", async () => {
    const index = await readPckIndex(pck!);
    const ids = await mapIds(index, (e) => readPckFile(pck!, e), ["orb"]);
    for (const [id, name] of [["ORB.LIGHTNING", "Lightning"], ["ORB.DARK", "Dark"], ["ORB.FROST", "Frost"], ["ORB.GLASS", "Glass"], ["ORB.PLASMA", "Plasma"]] as const) {
      expect(ids.get(id), id).toMatchObject({ kind: "orb", name });
      expect(ids.get(id)?.texture, id).toBeTruthy();
    }
    expect(ids.get("ORB.EMPTY")?.texture).toBeTruthy();
  });
});
