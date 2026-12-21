import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { deflateSync } from "node:zlib";
import sharp from "sharp";
import { afterAll, describe, expect, test } from "vitest";
import { parseManifest, resolveAsset } from "../../../registry/spire/lib/assets";
import { CtexError } from "../src/ctex";
import { ExtractError, extract, mapIds, plannedBoxes } from "../src/extract";
import { embeddedSfnt, plainText, unwrapRscc } from "../src/godot";
import { readPckFile, readPckIndex } from "../src/pck";
import { atlasTres, buildPck, fakeSfnt, type FakeFile, importFile, pngCtex, rscc, solidPng, zstdStored } from "./fixtures";
import { buildGameAssembly } from "./game-assembly";

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "spire-extract-"));
afterAll(() => fs.rmSync(tmp, { recursive: true, force: true }));

const PCK_NAME = "Slay the Spire 2.pck";

// Invented strings in the game's localization format; no game text in the repo.
const relicsJson = {
  "ANCHOR.title": "Tin Anchor",
  "ANCHOR.description": "Start each combat with [blue]{Block}[/blue] [gold]Block[/gold].",
  "ANCHOR.flavor": "Heavy.",
  "RING_OF_THE_SNAKE.title": "Ring of the Snake",
  "RING_OF_THE_SNAKE.description": "Draw [blue]{Cards}[/blue] additional {Cards:plural:card|cards}.",
  "MISSING_RELIC.title": "Missing Relic",
  "../../EVIL.title": "Evil",
};

/** Synthetic game files: two relics (one plain image, one atlas sprite), one potion, fonts, text. */
async function gameFiles(o: { brokenAnchor?: boolean } = {}): Promise<FakeFile[]> {
  const anchor = pngCtex(await solidPng(80, 80, [200, 30, 30]), 80, 80);
  const atlas = pngCtex(await solidPng(128, 128, [30, 200, 30]), 128, 128);
  const potion = pngCtex(await solidPng(40, 48, [30, 30, 200]), 40, 48);
  const kreon = Buffer.concat([Buffer.from("RSRC fontdata header\x00\x01\x00\x00junk"), fakeSfnt(0x22), Buffer.from("trailing cache")]);
  const spectral = Buffer.concat([Buffer.from("RSRC"), fakeSfnt(0x33)]);
  return [
    { path: "localization/eng/relics.json", data: Buffer.from(JSON.stringify(relicsJson)) },
    { path: "images/relics/anchor.png.import", data: importFile(".godot/imported/anchor.png-1.bptc.ctex") },
    { path: ".godot/imported/anchor.png-1.bptc.ctex", data: o.brokenAnchor ? anchor.subarray(0, 60) : anchor },
    { path: "images/atlases/relic_atlas.sprites/ring_of_the_snake.tres", data: atlasTres("images/atlases/relic_atlas.png", 10, 20, 70, 60) },
    { path: "images/atlases/relic_atlas.png.import", data: importFile(".godot/imported/relic_atlas.png-2.ctex", "path") },
    { path: ".godot/imported/relic_atlas.png-2.ctex", data: atlas },
    { path: "images/potions/fire_potion.png.import", data: importFile(".godot/imported/fire_potion.png-3.s3tc.ctex", "path.s3tc") },
    { path: ".godot/imported/fire_potion.png-3.s3tc.ctex", data: potion },
    // Hostile names: must never become output paths.
    { path: "images/relics/../../evil.png.import", data: importFile(".godot/imported/anchor.png-1.bptc.ctex") },
    { path: "images/potions/../../../evil_potion.png.import", data: importFile(".godot/imported/fire_potion.png-3.s3tc.ctex") },
    { path: "fonts/kreon_bold.ttf.import", data: Buffer.from('[remap]\nimporter="font_data_dynamic"\npath="res://.godot/imported/kreon_bold.ttf-4.fontdata"\n') },
    { path: ".godot/imported/kreon_bold.ttf-4.fontdata", data: rscc(kreon, 2, 64, zstdStored) },
    { path: "fonts/spectral_bold.ttf.import", data: Buffer.from('[remap]\nimporter="font_data_dynamic"\npath="res://.godot/imported/spectral_bold.ttf-5.fontdata"\n') },
    { path: ".godot/imported/spectral_bold.ttf-5.fontdata", data: rscc(spectral, 1, 50, (b) => deflateSync(b)) },
  ];
}

let n = 0;
/** A synthetic game install: the pack plus the release_info.json Steam ships beside it. */
async function fakeGame(o: { brokenAnchor?: boolean } = {}): Promise<string> {
  const dir = path.join(tmp, `game-${n++}`);
  fs.mkdirSync(dir);
  fs.writeFileSync(path.join(dir, PCK_NAME), buildPck({ files: await gameFiles(o) }));
  fs.writeFileSync(path.join(dir, "release_info.json"), JSON.stringify({ version: "v9.9.9", commit: "abc" }));
  return dir;
}

const outDir = (name: string) => path.join(tmp, `out-${name}-${n++}`, "public", "spire");
const siblings = (out: string) => fs.readdirSync(path.dirname(out)).filter((f) => f !== path.basename(out));
const DEFAULT_KINDS = ["relic", "potion", "class", "room", "ui"] as const;

describe("extract", () => {
  // The output is staged in a mkdtemp dir (mode 0700) and renamed into place. It must end up with
  // normal permissions, or a web server running as another user (and rsync -a copies) can't read it.
  test.skipIf(process.platform === "win32")("output folder gets normal permissions, not the private staging mode", async () => {
    const game = await fakeGame();
    const out = outDir("mode");
    const old = process.umask(0o022);
    try {
      await extract({ pck: path.join(game, PCK_NAME), out, sizes: [64], kinds: [...DEFAULT_KINDS], fonts: false });
    } finally {
      process.umask(old);
    }
    expect(fs.statSync(out).mode & 0o777).toBe(0o755);
  });

  test("writes every mapped icon at each size, named by width, and a manifest the resolver accepts", async () => {
    const game = await fakeGame();
    const out = outDir("ok");
    const summary = await extract({ pck: path.join(game, PCK_NAME), out, sizes: [32, 64], kinds: [...DEFAULT_KINDS], fonts: false });

    for (const f of ["relic/anchor", "relic/ring_of_the_snake"]) {
      for (const size of [32, 64]) expect(fs.existsSync(path.join(out, `${f}@${size}.webp`)), `${f}@${size}`).toBe(true);
    }
    // The 40x48 potion: box 32 is 27 wide; box 64 would upscale it, so it is written once at its own 40.
    expect(fs.readdirSync(path.join(out, "potion")).sort()).toEqual(["fire_potion@27.webp", "fire_potion@40.webp"]);
    const manifest = parseManifest(JSON.parse(fs.readFileSync(path.join(out, "manifest.json"), "utf8")));
    expect(manifest).not.toBeNull();
    expect(manifest!.schemaVersion).toBe(1);
    expect(manifest!.gameVersion).toBe("v9.9.9");
    expect(Date.parse(manifest!.generatedAt)).not.toBeNaN();
    expect(manifest!.items["RELIC.ANCHOR"]).toEqual({
      kind: "relic",
      file: "relic/anchor@64.webp",
      w: 64,
      h: 64,
      widths: [32, 64],
      name: "Tin Anchor",
      description: "Start each combat with X Block.",
    });
    expect(manifest!.items["RELIC.RING_OF_THE_SNAKE"]).toMatchObject({ kind: "relic", file: "relic/ring_of_the_snake@64.webp", w: 64, h: 55, widths: [32, 64], name: "Ring of the Snake", description: "Draw X additional cards." });
    // No localization for potions: the id comes from the texture name, and the image is never upscaled.
    expect(manifest!.items["POTION.FIRE_POTION"]).toEqual({ kind: "potion", file: "potion/fire_potion@40.webp", w: 40, h: 48, widths: [27, 40] });
    expect(manifest!.fonts).toBeUndefined();
    expect(JSON.parse(fs.readFileSync(path.join(out, "manifest.json"), "utf8")).sizes).toEqual([32, 64]);

    // w/h describe the file they sit beside, and every srcSet entry is a real file of that width.
    for (const item of Object.values(manifest!.items)) {
      const meta = await sharp(path.join(out, item.file)).metadata();
      expect([meta.format, meta.width, meta.height]).toEqual(["webp", item.w, item.h]);
    }
    for (const id of Object.keys(manifest!.items)) {
      const r = resolveAsset(id, manifest, "");
      if (r.source !== "extracted" || !r.srcSet) throw new Error(`${id} has no srcSet`);
      for (const candidate of r.srcSet.split(", ")) {
        const [url, w] = candidate.split(" ");
        expect((await sharp(path.join(out, url!)).metadata()).width, candidate).toBe(Number(w!.slice(0, -1)));
      }
    }
    const small = await sharp(path.join(out, "relic/ring_of_the_snake@32.webp")).metadata();
    expect([small.width, small.height]).toEqual([32, 27]);
    // The atlas sprite is its region of the atlas: solid green.
    const { data } = await sharp(path.join(out, "relic/ring_of_the_snake@64.webp")).raw().toBuffer({ resolveWithObject: true });
    expect([...data.subarray(0, 3)].map((v) => Math.round(v / 10))).toEqual([3, 20, 3]);

    expect(Object.keys(manifest!.items).sort()).toEqual(["POTION.FIRE_POTION", "RELIC.ANCHOR", "RELIC.RING_OF_THE_SNAKE"]);
    expect(summary.counts).toMatchObject({ relic: 2, potion: 1, class: 0, room: 0, ui: 0 });
    expect(summary.unmapped).toContain("RELIC.MISSING_RELIC");
    expect(summary.gameVersion).toBe("v9.9.9");
    expect(siblings(out)).toEqual([]);
  });

  test("never upscales: sizes past a source's own size are skipped, and the first one is written at its own size", async () => {
    const game = await fakeGame();
    const out = outDir("sizes");
    await extract({ pck: path.join(game, PCK_NAME), out, sizes: [512, 64, 128, 256, 64], kinds: [...DEFAULT_KINDS], fonts: false });
    const raw = JSON.parse(fs.readFileSync(path.join(out, "manifest.json"), "utf8"));
    expect(raw.sizes).toEqual([64, 128, 256, 512]);
    // anchor 80x80, ring 70x60 (atlas sprite), potion 40x48: one downscale at most, then native.
    expect(raw.items["RELIC.ANCHOR"]).toMatchObject({ file: "relic/anchor@80.webp", w: 80, h: 80, widths: [64, 80] });
    expect(raw.items["RELIC.RING_OF_THE_SNAKE"]).toMatchObject({ file: "relic/ring_of_the_snake@70.webp", w: 70, h: 60, widths: [64, 70] });
    expect(raw.items["POTION.FIRE_POTION"]).toMatchObject({ file: "potion/fire_potion@40.webp", w: 40, h: 48, widths: [40] });
    const files = (kind: string) => fs.readdirSync(path.join(out, kind)).sort();
    expect(files("relic")).toEqual(["anchor@64.webp", "anchor@80.webp", "ring_of_the_snake@64.webp", "ring_of_the_snake@70.webp"]);
    expect(files("potion")).toEqual(["fire_potion@40.webp"]);
    // Round trip: the resolver keeps widths and builds a srcSet over exactly these files.
    const manifest = parseManifest(raw)!;
    expect(manifest.items["RELIC.ANCHOR"]!.widths).toEqual([64, 80]);
    expect(resolveAsset("RELIC.ANCHOR", manifest, "/spire")).toMatchObject({ src: "/spire/relic/anchor@80.webp", srcSet: "/spire/relic/anchor@64.webp 64w, /spire/relic/anchor@80.webp 80w" });
  });

  test("rejects more sizes than a manifest may list", async () => {
    const game = await fakeGame();
    const sizes = Array.from({ length: 17 }, (_, i) => i + 1);
    await expect(extract({ pck: path.join(game, PCK_NAME), out: outDir("toomany"), sizes, kinds: ["relic"], fonts: false })).rejects.toBeInstanceOf(RangeError);
  });

  test("hostile pack names never escape the output directory", async () => {
    const game = await fakeGame();
    const out = outDir("hostile");
    await extract({ pck: path.join(game, PCK_NAME), out, sizes: [16], kinds: [...DEFAULT_KINDS], fonts: true });
    const all = (dir: string): string[] =>
      fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? all(path.join(dir, e.name)) : [path.join(dir, e.name)]));
    const written = all(tmp).filter((f) => /evil/i.test(f));
    expect(written).toEqual([]);
    for (const f of all(out)) expect(path.relative(out, f)).toMatch(/^(manifest\.json|\.spire-ui-art|(relic|potion|class|room|ui|card)\/[a-z0-9_-]+@\d+\.webp|fonts\/[a-z0-9_-]+\.ttf)$/);
  });

  test("--fonts copies the game's fonts and records them in the manifest", async () => {
    const game = await fakeGame();
    const out = outDir("fonts");
    const summary = await extract({ pck: path.join(game, PCK_NAME), out, sizes: [64], kinds: ["relic"], fonts: true });
    const manifest = parseManifest(JSON.parse(fs.readFileSync(path.join(out, "manifest.json"), "utf8")))!;
    expect(manifest.fonts).toEqual({ display: "fonts/kreon_bold.ttf", body: "fonts/spectral_bold.ttf" });
    expect(fs.readFileSync(path.join(out, "fonts/kreon_bold.ttf")).equals(fakeSfnt(0x22))).toBe(true);
    expect(fs.readFileSync(path.join(out, "fonts/spectral_bold.ttf")).equals(fakeSfnt(0x33))).toBe(true);
    expect(summary.fonts).toEqual(["fonts/kreon_bold.ttf", "fonts/spectral_bold.ttf"]);
    expect(manifest.items["POTION.FIRE_POTION"]).toBeUndefined(); // --kinds relic
  });

  test("a decode failure midway leaves neither the output nor a temp directory", async () => {
    const game = await fakeGame({ brokenAnchor: true });
    const out = outDir("broken");
    await expect(extract({ pck: path.join(game, PCK_NAME), out, sizes: [32, 64], kinds: [...DEFAULT_KINDS], fonts: true })).rejects.toBeInstanceOf(CtexError);
    expect(fs.existsSync(out)).toBe(false);
    expect(siblings(out)).toEqual([]);
  });

  test("re-running replaces the previous output as a whole", async () => {
    const game = await fakeGame();
    const out = outDir("rerun");
    const pck = path.join(game, PCK_NAME);
    await extract({ pck, out, sizes: [32, 64], kinds: [...DEFAULT_KINDS], fonts: true });
    const written = JSON.parse(fs.readFileSync(path.join(out, "manifest.json"), "utf8"));
    expect(written.generator).toBe("spire-ui");
    expect(fs.existsSync(path.join(out, ".spire-ui-art"))).toBe(true);
    fs.writeFileSync(path.join(out, "relic/stale@64.webp"), "from an older game version");
    const before = JSON.parse(fs.readFileSync(path.join(out, "manifest.json"), "utf8")).generatedAt as string;
    await new Promise((r) => setTimeout(r, 5));

    await extract({ pck, out, sizes: [48], kinds: ["potion"], fonts: false });
    expect(fs.existsSync(path.join(out, "relic/stale@64.webp"))).toBe(false);
    expect(fs.existsSync(path.join(out, "fonts"))).toBe(false);
    expect(fs.existsSync(path.join(out, "relic"))).toBe(false);
    const manifest = parseManifest(JSON.parse(fs.readFileSync(path.join(out, "manifest.json"), "utf8")))!;
    expect(Object.keys(manifest.items)).toEqual(["POTION.FIRE_POTION"]);
    expect(manifest.items["POTION.FIRE_POTION"]!.file).toBe("potion/fire_potion@40.webp");
    expect(manifest.generatedAt).not.toBe(before);
    expect(siblings(out)).toEqual([]);

    // A failed re-run keeps the previous output untouched.
    const broken = await fakeGame({ brokenAnchor: true });
    await expect(extract({ pck: path.join(broken, PCK_NAME), out, sizes: [32], kinds: ["relic"], fonts: false })).rejects.toThrow();
    expect(Object.keys(parseManifest(JSON.parse(fs.readFileSync(path.join(out, "manifest.json"), "utf8")))!.items)).toEqual(["POTION.FIRE_POTION"]);
    expect(siblings(out)).toEqual([]);
  });

  test("refuses to replace a directory that is not a previous extraction", async () => {
    const game = await fakeGame();
    const out = outDir("foreign");
    fs.mkdirSync(out, { recursive: true });
    fs.writeFileSync(path.join(out, "index.html"), "<p>mine</p>");
    const err = await extract({ pck: path.join(game, PCK_NAME), out, sizes: [32], kinds: ["relic"], fonts: false }).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ExtractError);
    expect((err as ExtractError).code).toBe("out-not-replaceable");
    expect(fs.readdirSync(out)).toEqual(["index.html"]);
    expect(siblings(out)).toEqual([]);
  });

  /** Every file under `dir` with its bytes, to prove a refused folder is untouched. */
  const snapshot = (dir: string): Record<string, string> =>
    Object.fromEntries(
      (fs.readdirSync(dir, { recursive: true, withFileTypes: true }) as fs.Dirent[])
        .filter((e) => e.isFile())
        .map((e) => {
          const f = path.join(e.parentPath, e.name);
          return [path.relative(dir, f), fs.readFileSync(f).toString("base64")];
        }),
    );

  test("refuses a web app folder that has its own manifest.json and leaves it untouched", async () => {
    const game = await fakeGame();
    const out = outDir("webapp");
    fs.mkdirSync(path.join(out, "relic"), { recursive: true });
    fs.writeFileSync(path.join(out, "manifest.json"), JSON.stringify({ name: "My App", icons: [{ src: "logo192.png", sizes: "192x192" }] }));
    fs.writeFileSync(path.join(out, "index.html"), "<p>mine</p>");
    fs.writeFileSync(path.join(out, "relic", "mine.txt"), "user data");
    const before = snapshot(out);
    const err = await extract({ pck: path.join(game, PCK_NAME), out, sizes: [32], kinds: ["relic"], fonts: false }).catch((e: unknown) => e);
    expect((err as ExtractError).code).toBe("out-not-replaceable");
    expect(snapshot(out)).toEqual(before);
    expect(siblings(out)).toEqual([]);

    // Even a schema-1 manifest without spire-ui's marker is not proof enough.
    fs.writeFileSync(path.join(out, "manifest.json"), JSON.stringify({ schemaVersion: 1, items: {} }));
    fs.rmSync(path.join(out, "index.html"));
    const again = await extract({ pck: path.join(game, PCK_NAME), out, sizes: [32], kinds: ["relic"], fonts: false }).catch((e: unknown) => e);
    expect((again as ExtractError).code).toBe("out-not-replaceable");
    expect(fs.readFileSync(path.join(out, "relic", "mine.txt"), "utf8")).toBe("user data");
  });

  test("refuses a previous output that now also holds a user's file", async () => {
    const game = await fakeGame();
    const out = outDir("stray");
    const pck = path.join(game, PCK_NAME);
    await extract({ pck, out, sizes: [32], kinds: ["relic"], fonts: false });
    fs.writeFileSync(path.join(out, "notes.md"), "keep me");
    const before = snapshot(out);
    const err = await extract({ pck, out, sizes: [32], kinds: ["relic"], fonts: false }).catch((e: unknown) => e);
    expect((err as ExtractError).code).toBe("out-not-replaceable");
    expect((err as Error).message).toContain("notes.md");
    expect(snapshot(out)).toEqual(before);
    expect(siblings(out)).toEqual([]);
  });

  test.skipIf(process.getuid?.() === 0)("a previous output that cannot be deleted is left with a warning, not a failure", async () => {
    const game = await fakeGame();
    const out = outDir("stuck");
    const pck = path.join(game, PCK_NAME);
    await extract({ pck, out, sizes: [32], kinds: ["relic"], fonts: false, assembly: null });
    fs.chmodSync(path.join(out, "relic"), 0o555); // its files cannot be unlinked
    const warnings: string[] = [];
    try {
      await extract({ pck, out, sizes: [16], kinds: ["relic"], fonts: false, assembly: null, warn: (m) => warnings.push(m) });
      expect(fs.existsSync(path.join(out, "relic/anchor@16.webp"))).toBe(true);
      expect(warnings).toHaveLength(1);
      expect(warnings[0]).toMatch(/could not remove the previous output at .*\.old-/);
    } finally {
      for (const s of siblings(out)) {
        fs.chmodSync(path.join(path.dirname(out), s, "relic"), 0o755);
        fs.rmSync(path.join(path.dirname(out), s), { recursive: true, force: true });
      }
    }
  });

  test("refuses packs from another engine major version", async () => {
    const dir = path.join(tmp, "godot3");
    fs.mkdirSync(dir);
    fs.writeFileSync(path.join(dir, PCK_NAME), buildPck({ engine: [3, 5, 0], files: await gameFiles() }));
    const err = await extract({ pck: path.join(dir, PCK_NAME), out: outDir("godot3"), sizes: [32], kinds: ["relic"], fonts: false }).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ExtractError);
    expect((err as ExtractError).code).toBe("unsupported-game");
  });
});

describe("plannedBoxes", () => {
  test("keeps boxes below the source's longer side, then one at or past it, never more", () => {
    expect(plannedBoxes([64, 128, 256, 512], 1000, 760)).toEqual([64, 128, 256, 512]);
    expect(plannedBoxes([64, 128, 256, 512], 200, 150)).toEqual([64, 128, 256]);
    expect(plannedBoxes([64, 128, 256, 512], 150, 200)).toEqual([64, 128, 256]);
    expect(plannedBoxes([64, 128, 256, 512], 256, 256)).toEqual([64, 128, 256]);
    expect(plannedBoxes([64, 128, 256, 512], 40, 30)).toEqual([64]);
    expect(plannedBoxes([64], 4000, 4000)).toEqual([64]);
  });
});

describe("mapIds", () => {
  test("maps ids to their textures: plain image, then atlas sprite, then beta art", async () => {
    const files = await gameFiles();
    files.push(
      { path: "images/atlases/relic_atlas.sprites/anchor.tres", data: atlasTres("images/atlases/relic_atlas.png", 0, 0, 8, 8) },
      // Beta art: used only when nothing else exists.
      { path: "images/relics/beta/ring_of_the_snake.png.import", data: importFile(".godot/imported/beta.ctex") },
      { path: "images/relics/beta/missing_relic.png.import", data: importFile(".godot/imported/beta.ctex") },
      { path: ".godot/imported/beta.ctex", data: pngCtex(await solidPng(8, 8, [1, 2, 3]), 8, 8) },
      { path: "images/ui/top_panel/character_icon_ironclad.png.import", data: importFile(".godot/imported/ironclad.ctex") },
      { path: ".godot/imported/ironclad.ctex", data: pngCtex(await solidPng(8, 8, [1, 2, 3]), 8, 8) },
      // A character the game adds later (not in the CLI's known list) is found by its top panel icon.
      { path: "images/ui/top_panel/character_icon_fool.png.import", data: importFile(".godot/imported/fool.ctex") },
      { path: ".godot/imported/fool.ctex", data: pngCtex(await solidPng(8, 8, [4, 5, 6]), 8, 8) },
      { path: "images/ui/top_panel/character_icon_fool_outline.png.import", data: importFile(".godot/imported/fool.ctex") },
      { path: "localization/eng/characters.json", data: Buffer.from(JSON.stringify({ "IRONCLAD.title": "The Brawler", "FOOL.title": "The Fool" })) },
      { path: "images/ui/run_history/monster.png.import", data: importFile(".godot/imported/monster.ctex") },
      { path: "images/atlases/ui_atlas.sprites/map/icons/map_monster.tres", data: atlasTres("images/atlases/ui_atlas_0.png", 0, 0, 8, 8) },
      { path: ".godot/imported/monster.ctex", data: pngCtex(await solidPng(8, 8, [1, 2, 3]), 8, 8) },
      { path: "images/atlases/ui_atlas.sprites/top_bar/top_bar_gold.tres", data: atlasTres("images/atlases/ui_atlas_0.png", 0, 0, 8, 8) },
      { path: "images/atlases/ui_atlas.sprites/top_bar/top_bar_deck.tres", data: atlasTres("images/atlases/ui_atlas_0.png", 0, 0, 8, 8) },
      { path: "images/atlases/ui_atlas_0.png.import", data: importFile(".godot/imported/ui_atlas.ctex") },
      { path: ".godot/imported/ui_atlas.ctex", data: pngCtex(await solidPng(8, 8, [1, 2, 3]), 8, 8) },
    );
    const file = path.join(tmp, "map.pck");
    fs.writeFileSync(file, buildPck({ files }));
    const index = await readPckIndex(file);
    const ids = await mapIds(index, (e) => readPckFile(file, e));

    expect(ids.get("RELIC.ANCHOR")?.texture?.entry.path).toBe(".godot/imported/anchor.png-1.bptc.ctex");
    expect(ids.get("RELIC.ANCHOR")?.texture?.region).toBeUndefined();
    expect(ids.get("RELIC.RING_OF_THE_SNAKE")?.texture).toMatchObject({ entry: { path: ".godot/imported/relic_atlas.png-2.ctex" }, region: { x: 10, y: 20, w: 70, h: 60 } });
    expect(ids.get("RELIC.MISSING_RELIC")).toMatchObject({ name: "Missing Relic", texture: { entry: { path: ".godot/imported/beta.ctex" } } });
    expect(ids.get("CHARACTER.IRONCLAD")).toMatchObject({ kind: "class", slug: "ironclad", name: "The Brawler", texture: { entry: { path: ".godot/imported/ironclad.ctex" } } });
    expect(ids.get("CHARACTER.SILENT")).toMatchObject({ texture: null });
    expect(ids.has("CHARACTER.FOOL_OUTLINE")).toBe(false);
    expect(ids.get("CHARACTER.FOOL")).toMatchObject({ kind: "class", slug: "fool", name: "The Fool", texture: { entry: { path: ".godot/imported/fool.ctex" } } });
    expect(ids.get("ROOM.MONSTER")?.texture?.entry.path).toBe(".godot/imported/monster.ctex");
    expect(ids.get("STAT.GOLD")).toMatchObject({ kind: "ui", slug: "gold", texture: { entry: { path: ".godot/imported/ui_atlas.ctex" } } });
    expect(ids.get("STAT.DECK")).toMatchObject({ kind: "ui", slug: "deck", texture: { entry: { path: ".godot/imported/ui_atlas.ctex" } } });
    expect(ids.has("CARD.ANYTHING")).toBe(false);
    for (const [id, m] of ids) {
      expect(id).toMatch(/^[A-Z]+(?:\.[A-Z0-9_]+)+$/);
      expect(m.slug).toMatch(/^[a-z0-9_-]+$/);
    }
  });

  test("--kinds ui: the card library's filter art has fixed UI.LIBRARY ids", async () => {
    const image = async (res: string, name: string): Promise<FakeFile[]> => [
      { path: `${res}.import`, data: importFile(`.godot/imported/${name}.ctex`) },
      { path: `.godot/imported/${name}.ctex`, data: pngCtex(await solidPng(8, 8, [1, 2, 3]), 8, 8) },
    ];
    const packed = (n: string) => image(`images/packed/card_library/${n}.png`, n);
    const files = [
      ...(await gameFiles()),
      ...(await packed("cost_tickbox")),
      ...(await packed("cost_tickbox_outline")),
      ...(await packed("type_sort_attack")),
      ...(await packed("type_sort_skill")),
      ...(await packed("type_sort_power")),
      ...(await packed("type_sort_other")),
      ...(await packed("type_sort_outline2")),
      ...(await packed("pool_filter_other")),
      ...(await image("images/ui/reward_screen/reward_item_button.png", "sort_button")),
      ...(await image("images/ui/run_history/neow.png", "neow")),
      { path: "images/atlases/ui_atlas.sprites/sort_descending.tres", data: atlasTres("images/atlases/ui_atlas_0.png", 0, 0, 8, 8) },
      { path: "images/atlases/ui_atlas.sprites/checkbox_unticked.tres", data: atlasTres("images/atlases/ui_atlas_0.png", 0, 0, 8, 8) },
      { path: "images/atlases/ui_atlas.sprites/checkbox_ticked.tres", data: atlasTres("images/atlases/ui_atlas_0.png", 0, 0, 8, 8) },
      { path: "images/atlases/ui_atlas_0.png.import", data: importFile(".godot/imported/ui_atlas.ctex") },
      { path: ".godot/imported/ui_atlas.ctex", data: pngCtex(await solidPng(8, 8, [1, 2, 3]), 8, 8) },
    ];
    const file = path.join(tmp, "library.pck");
    fs.writeFileSync(file, buildPck({ files }));
    const index = await readPckIndex(file);
    const ids = await mapIds(index, (e) => readPckFile(file, e), ["ui"]);
    const library = [...ids].filter(([id]) => id.startsWith("UI.LIBRARY."));
    expect(library.map(([id]) => id).sort()).toEqual(
      [
        "UI.LIBRARY.COST_TICKBOX", "UI.LIBRARY.COST_TICKBOX_OUTLINE", "UI.LIBRARY.POOL.ANCIENTS", "UI.LIBRARY.POOL.MISC",
        "UI.LIBRARY.SORT_ARROW", "UI.LIBRARY.SORT_BUTTON", "UI.LIBRARY.TICKBOX", "UI.LIBRARY.TICKBOX_TICKED",
        "UI.LIBRARY.TYPE.ATTACK", "UI.LIBRARY.TYPE.OTHER", "UI.LIBRARY.TYPE.OUTLINE", "UI.LIBRARY.TYPE.POWER", "UI.LIBRARY.TYPE.SKILL",
      ].sort(),
    );
    for (const [id, m] of library) {
      expect(m.kind, id).toBe("ui");
      expect(m.texture, id).toBeTruthy();
      expect(m.slug, id).toMatch(/^[a-z0-9_-]+$/);
    }
    expect(ids.get("UI.LIBRARY.TYPE.ATTACK")?.texture?.entry.path).toBe(".godot/imported/type_sort_attack.ctex");
    expect(ids.get("UI.LIBRARY.SORT_ARROW")?.texture?.region).toMatchObject({ w: 8, h: 8 });
    expect(new Set(library.map(([, m]) => m.slug)).size).toBe(library.length);
  });

  test("--kinds monster: each boss map icon goes to its encounter and that encounter's monsters", async () => {
    const icon = async (name: string, rgb: [number, number, number]): Promise<FakeFile[]> => [
      { path: `images/map/placeholder/${name}.png.import`, data: importFile(`.godot/imported/${name}.ctex`) },
      { path: `.godot/imported/${name}.ctex`, data: pngCtex(await solidPng(8, 8, rgb), 8, 8) },
    ];
    const files = [
      ...(await gameFiles()),
      ...(await icon("gloom_bat_boss_icon", [1, 2, 3])),
      // The outline variant is the same boss, not another one.
      ...(await icon("gloom_bat_boss_icon_outline", [4, 5, 6])),
      // A boss whose monsters are not named after it (the game's Kin: a priest and its followers).
      ...(await icon("the_kin_boss_icon", [7, 8, 9])),
      // A boss icon the localization does not name: no ids for it.
      ...(await icon("cut_boss_boss_icon", [1, 1, 1])),
      // Invented names in the game's localization format.
      { path: "localization/eng/monsters.json", data: Buffer.from(JSON.stringify({ "GLOOM_BAT.name": "Gloom Bat", "KIN_PRIEST.name": "Kin Elder", "KIN_FOLLOWER.name": "Kin Acolyte" })) },
      { path: "localization/eng/encounters.json", data: Buffer.from(JSON.stringify({ "GLOOM_BAT_BOSS.title": "The Gloom", "THE_KIN_BOSS.title": "The Kin" })) },
    ];
    const file = path.join(tmp, "bosses.pck");
    fs.writeFileSync(file, buildPck({ files }));
    const index = await readPckIndex(file);
    const ids = await mapIds(index, (e) => readPckFile(file, e), ["monster"]);

    expect([...ids.keys()].sort()).toEqual(["ENCOUNTER.GLOOM_BAT_BOSS", "ENCOUNTER.THE_KIN_BOSS", "MONSTER.GLOOM_BAT", "MONSTER.KIN_FOLLOWER", "MONSTER.KIN_PRIEST"]);
    expect(ids.get("MONSTER.GLOOM_BAT")).toMatchObject({ kind: "monster", slug: "gloom_bat", name: "Gloom Bat", texture: { entry: { path: ".godot/imported/gloom_bat_boss_icon.ctex" } } });
    expect(ids.get("ENCOUNTER.GLOOM_BAT_BOSS")).toMatchObject({ kind: "monster", slug: "encounter-gloom_bat_boss", name: "The Gloom", texture: { entry: { path: ".godot/imported/gloom_bat_boss_icon.ctex" } } });
    for (const id of ["MONSTER.KIN_PRIEST", "MONSTER.KIN_FOLLOWER", "ENCOUNTER.THE_KIN_BOSS"]) {
      expect(ids.get(id)?.texture?.entry.path, id).toBe(".godot/imported/the_kin_boss_icon.ctex");
    }
    expect(ids.get("MONSTER.KIN_PRIEST")?.name).toBe("Kin Elder");

    // Not a default kind: the kit's components don't use it.
    expect([...(await mapIds(index, (e) => readPckFile(file, e))).keys()].some((id) => id.startsWith("MONSTER.") || id.startsWith("ENCOUNTER."))).toBe(false);

    // Extracted, they resolve by id under the monster kind, one file set per id.
    const game = path.join(tmp, `game-${n++}`);
    fs.mkdirSync(game);
    fs.writeFileSync(path.join(game, PCK_NAME), buildPck({ files }));
    const out = outDir("bosses");
    const summary = await extract({ pck: path.join(game, PCK_NAME), out, sizes: [8], kinds: ["monster"], fonts: false });
    expect(summary.counts.monster).toBe(5);
    expect(fs.readdirSync(path.join(out, "monster")).sort()).toEqual([
      "encounter-gloom_bat_boss@8.webp", "encounter-the_kin_boss@8.webp", "gloom_bat@8.webp", "kin_follower@8.webp", "kin_priest@8.webp",
    ]);
    const manifest = parseManifest(JSON.parse(fs.readFileSync(path.join(out, "manifest.json"), "utf8")));
    expect(resolveAsset("MONSTER.KIN_FOLLOWER", manifest, "/spire")).toMatchObject({ source: "extracted", src: "/spire/monster/kin_follower@8.webp", name: "Kin Acolyte" });
    expect(resolveAsset("ENCOUNTER.THE_KIN_BOSS", manifest, "/spire")).toMatchObject({ source: "extracted", name: "The Kin" });
    expect(resolveAsset("MONSTER.NOBODY", manifest, "/spire")).toMatchObject({ source: "fallback", fallback: "room.monster" });
  });

  test("--kinds orb: every orb image under ORB.<NAME>, named from orbs.json by its model id", async () => {
    const orb = async (name: string, rgb: [number, number, number]): Promise<FakeFile[]> => [
      { path: `images/orbs/${name}.png.import`, data: importFile(`.godot/imported/${name}.ctex`) },
      { path: `.godot/imported/${name}.ctex`, data: pngCtex(await solidPng(8, 8, rgb), 8, 8) },
    ];
    const files = [
      ...(await gameFiles()),
      ...(await orb("spark_orb", [1, 2, 3])),
      ...(await orb("void_orb", [4, 5, 6])),
      // The empty slot has art but no orb in the localization: extracted, unnamed.
      ...(await orb("empty_orb", [7, 8, 9])),
      // Not an orb image (no _orb suffix).
      ...(await orb("orb_glow", [1, 1, 1])),
      // Invented names in the game's localization format; an orb with no art gets no id.
      {
        path: "localization/eng/orbs.json",
        data: Buffer.from(JSON.stringify({ "SPARK_ORB.title": "Spark", "SPARK_ORB.description": "Orb: Deals [gold]damage[/gold].", "VOID_ORB.title": "Void", "MOCK_ORB.title": "Mock" })),
      },
    ];
    const file = path.join(tmp, "orbs.pck");
    fs.writeFileSync(file, buildPck({ files }));
    const index = await readPckIndex(file);
    const ids = await mapIds(index, (e) => readPckFile(file, e), ["orb"]);

    expect([...ids.keys()].sort()).toEqual(["ORB.EMPTY", "ORB.SPARK", "ORB.VOID"]);
    expect(ids.get("ORB.SPARK")).toMatchObject({ kind: "orb", slug: "spark", name: "Spark", description: "Orb: Deals damage.", texture: { entry: { path: ".godot/imported/spark_orb.ctex" } } });
    expect(ids.get("ORB.VOID")).toMatchObject({ kind: "orb", slug: "void", name: "Void" });
    expect(ids.get("ORB.EMPTY")).toMatchObject({ kind: "orb", slug: "empty", texture: { entry: { path: ".godot/imported/empty_orb.ctex" } } });
    expect(ids.get("ORB.EMPTY")?.name).toBeUndefined();

    // Not a default kind.
    expect([...(await mapIds(index, (e) => readPckFile(file, e))).keys()].some((id) => id.startsWith("ORB."))).toBe(false);

    const game = path.join(tmp, `game-${n++}`);
    fs.mkdirSync(game);
    fs.writeFileSync(path.join(game, PCK_NAME), buildPck({ files }));
    const out = outDir("orbs");
    const summary = await extract({ pck: path.join(game, PCK_NAME), out, sizes: [8], kinds: ["orb"], fonts: false });
    expect(summary.counts.orb).toBe(3);
    expect(fs.readdirSync(path.join(out, "orb")).sort()).toEqual(["empty@8.webp", "spark@8.webp", "void@8.webp"]);
    const manifest = parseManifest(JSON.parse(fs.readFileSync(path.join(out, "manifest.json"), "utf8")));
    expect(manifest?.items["ORB.SPARK"]).toMatchObject({ kind: "orb", file: "orb/spark@8.webp" });
    expect(resolveAsset("ORB.SPARK", manifest, "/spire")).toMatchObject({ source: "extracted", src: "/spire/orb/spark@8.webp", name: "Spark" });
    expect(resolveAsset("ORB.EMPTY", manifest, "/spire")).toMatchObject({ source: "extracted", name: "Empty" });
    expect(resolveAsset("ORB.NONE", manifest, "/spire")).toMatchObject({ source: "fallback", fallback: "class.defect" });
  });

  test("--kinds enchantment: ENCHANTMENT.<ID> from the localization, minus the removed and mock ones", async () => {
    const icon = async (name: string, rgb: [number, number, number]): Promise<FakeFile[]> => [
      { path: `images/enchantments/${name}.png.import`, data: importFile(`.godot/imported/${name}.png-1.bptc.ctex`) },
      { path: `.godot/imported/${name}.png-1.bptc.ctex`, data: pngCtex(await solidPng(8, 8, rgb), 8, 8) },
    ];
    const files = [
      ...(await gameFiles()),
      ...(await icon("sharp", [1, 2, 3])),
      ...(await icon("perfect_fit", [4, 5, 6])),
      // Art without any text (the game's `favored`): not an enchantment id.
      ...(await icon("favored", [7, 8, 9])),
      {
        path: "localization/eng/enchantments.json",
        data: Buffer.from(
          JSON.stringify({
            "SHARP.title": "Sharp",
            "SHARP.description": "Attack cards deal [blue]{Damage}[/blue] additional damage.",
            "PERFECT_FIT.title": "Perfect Fit",
            "PERFECT_FIT.description": "Put on top of your draw pile.",
            "DEPRECATED_ENCHANTMENT.title": "Deprecated",
            "DEPRECATED_ENCHANTMENT.description": "This enchantment has been removed from the game.",
            "MOCK_FREE_ENCHANTMENT.title": "Mock Free",
            "MOCK_FREE_ENCHANTMENT.description": "Test only.",
          }),
        ),
      },
    ];
    const file = path.join(tmp, "enchantments.pck");
    fs.writeFileSync(file, buildPck({ files }));
    const index = await readPckIndex(file);
    const ids = await mapIds(index, (e) => readPckFile(file, e), ["enchantment"]);
    expect([...ids.keys()].sort()).toEqual(["ENCHANTMENT.PERFECT_FIT", "ENCHANTMENT.SHARP"]);
    expect(ids.get("ENCHANTMENT.SHARP")).toMatchObject({ kind: "enchantment", slug: "sharp", name: "Sharp", description: expect.stringContaining("additional damage"), texture: { entry: { path: ".godot/imported/sharp.png-1.bptc.ctex" } } });
    expect(ids.get("ENCHANTMENT.PERFECT_FIT")).toMatchObject({ kind: "enchantment", slug: "perfect_fit", name: "Perfect Fit" });

    // Not a default kind.
    expect([...(await mapIds(index, (e) => readPckFile(file, e))).keys()].some((id) => id.startsWith("ENCHANTMENT."))).toBe(false);

    const game = path.join(tmp, `game-${n++}`);
    fs.mkdirSync(game);
    fs.writeFileSync(path.join(game, PCK_NAME), buildPck({ files }));
    const out = outDir("enchantments");
    const summary = await extract({ pck: path.join(game, PCK_NAME), out, sizes: [8], kinds: ["enchantment"], fonts: false });
    expect(summary.counts.enchantment).toBe(2);
    expect(fs.readdirSync(path.join(out, "enchantment")).sort()).toEqual(["perfect_fit@8.webp", "sharp@8.webp"]);
    const manifest = parseManifest(JSON.parse(fs.readFileSync(path.join(out, "manifest.json"), "utf8")));
    expect(manifest?.items["ENCHANTMENT.SHARP"]).toMatchObject({ kind: "enchantment", file: "enchantment/sharp@8.webp", name: "Sharp" });
    expect(resolveAsset("ENCHANTMENT.SHARP", manifest, "/spire")).toMatchObject({ source: "extracted", src: "/spire/enchantment/sharp@8.webp", name: "Sharp" });
  });

  test("only the requested kinds are mapped", async () => {
    const file = path.join(tmp, "kinds.pck");
    fs.writeFileSync(file, buildPck({ files: await gameFiles() }));
    const index = await readPckIndex(file);
    const ids = await mapIds(index, (e) => readPckFile(file, e), ["potion"]);
    expect([...ids.keys()]).toEqual(["POTION.FIRE_POTION"]);
  });
});

describe("godot helpers", () => {
  test("plainText strips markup, resolves plurals and marks runtime values", () => {
    expect(plainText("Whenever you wave, gain [blue]{Amount}[/blue] [gold]Cheer[/gold].")).toBe("Whenever you wave, gain X Cheer.");
    expect(plainText("Hold [blue]{Hats}[/blue] {Hats:plural:hat|hats}.")).toBe("Hold X hats.");
    expect(plainText("Deal [img]res://x.png[/img]damage\n  now")).toBe("Deal damage now");
    // Untrusted strings are cut before the regexes run.
    expect(plainText(`[img]${"x".repeat(100_000)}`).length).toBeLessThanOrEqual(8 * 1024);
  });

  test("unwrapRscc inflates zstd and deflate blocks and checks sizes", () => {
    const plain = Buffer.from("x".repeat(10_000) + "end");
    expect(unwrapRscc(rscc(plain, 2, 4096, zstdStored)).equals(plain)).toBe(true);
    expect(unwrapRscc(rscc(plain, 1, 4096, (b) => deflateSync(b))).equals(plain)).toBe(true);
    expect(unwrapRscc(Buffer.from("plain")).toString()).toBe("plain");
    const lying = rscc(plain, 2, 4096, zstdStored);
    lying.writeUInt32LE(plain.length + 5000, 12);
    expect(() => unwrapRscc(lying)).toThrow();
    expect(() => unwrapRscc(rscc(plain, 2, 4096, zstdStored).subarray(0, 100))).toThrow();
  });

  test("embeddedSfnt finds a font inside a resource by its own table directory", () => {
    const font = fakeSfnt();
    const res = Buffer.concat([Buffer.from("RSRC junk \x00\x01\x00\x00 not a font"), font, Buffer.from("trailing cache data")]);
    expect(embeddedSfnt(res)?.equals(font)).toBe(true);
    expect(embeddedSfnt(Buffer.from("no font here"))).toBeNull();
  });
});

describe("card stats", () => {
  // Invented card text in the game's localization format; the cards match test/game-assembly.ts.
  const cardsJson = {
    "HAMMER_TEST.title": "Test Hammer",
    "HAMMER_TEST.description": "Bonk for {Damage:diff()}.",
    "SPARK_TEST.title": "Test Sparks",
    "SPARK_TEST.description": "Toss {Cards:diff()} [gold]{Cards:plural:spark|sparks}[/gold] at the [gold]moon[/gold].",
    "CURSE_TEST.title": "Test Curse",
    "CURSE_TEST.description": "Unplayable.",
  };

  /** A game with two card portraits (a 500x380 image and a 100x80 atlas sprite) and, optionally, its code. */
  async function cardGame(dll: Buffer | null, extra: FakeFile[] = []): Promise<string> {
    const dir = path.join(tmp, `cards-${n++}`);
    fs.mkdirSync(dir);
    const files: FakeFile[] = [
      { path: "localization/eng/cards.json", data: Buffer.from(JSON.stringify(cardsJson)) },
      { path: "images/packed/card_portraits/crimson/hammer_test.png.import", data: importFile(".godot/imported/hammer_test.png-1.ctex") },
      { path: ".godot/imported/hammer_test.png-1.ctex", data: pngCtex(await solidPng(500, 380, [200, 30, 30]), 500, 380) },
      { path: "images/atlases/card_atlas.sprites/crimson/spark_test.tres", data: atlasTres("images/atlases/card_atlas.png", 4, 8, 100, 80) },
      { path: "images/atlases/card_atlas.png.import", data: importFile(".godot/imported/card_atlas.png-2.ctex") },
      { path: ".godot/imported/card_atlas.png-2.ctex", data: pngCtex(await solidPng(128, 128, [30, 200, 30]), 128, 128) },
      ...extra,
    ];
    fs.writeFileSync(path.join(dir, PCK_NAME), buildPck({ files }));
    if (dll) {
      fs.mkdirSync(path.join(dir, "data_sts2_test_x86_64"));
      fs.writeFileSync(path.join(dir, "data_sts2_test_x86_64", "sts2.dll"), dll);
    }
    return dir;
  }

  test("--kinds card adds each card's stats and text from the game's code, and the resolver keeps them", async () => {
    const game = await cardGame(buildGameAssembly());
    const out = outDir("cards");
    const warnings: string[] = [];
    const summary = await extract({ pck: path.join(game, PCK_NAME), out, sizes: [64, 256], kinds: ["card"], fonts: false, warn: (m) => warnings.push(m) });
    expect(warnings).toEqual([]);
    expect(summary.cardStats).toEqual({ cards: 2, withUnknown: [] });
    expect(summary.unmapped).toEqual(["CARD.CURSE_TEST"]);

    const raw = JSON.parse(fs.readFileSync(path.join(out, "manifest.json"), "utf8"));
    expect(raw.schemaVersion).toBe(1);
    expect(raw.items["CARD.HAMMER_TEST"]).toEqual({
      kind: "card",
      file: "card/hammer_test@256.webp",
      w: 256,
      h: 195,
      widths: [64, 256],
      name: "Test Hammer",
      description: "Bonk for X.",
      card: {
        cost: 1,
        type: "Attack",
        rarity: "Basic",
        target: "AnyEnemy",
        pool: "crimson",
        frame: "frame_crimson",
        vars: { Damage: { base: 6, upgraded: 9, kind: "damage", powered: false } },
        description: "Bonk for 6.",
        upgradedDescription: "Bonk for 9.",
        descriptionRuns: [{ text: "Bonk for " }, { text: "6", style: "number", var: "Damage" }, { text: "." }],
        upgradedDescriptionRuns: [{ text: "Bonk for " }, { text: "9", style: "upgraded", var: "Damage" }, { text: "." }],
      },
    });
    // An atlas sprite smaller than the requested size keeps its own size: never upscaled.
    expect(raw.items["CARD.SPARK_TEST"]).toMatchObject({ file: "card/spark_test@100.webp", w: 100, h: 80, widths: [64, 100], card: { description: "Toss 3 sparks at the moon.", upgradedDescription: "Toss 4 sparks at the moon." } });
    const small = await sharp(path.join(out, "card/hammer_test@64.webp")).metadata();
    expect([small.width, small.height]).toEqual([64, 49]);

    const manifest = parseManifest(raw);
    expect(manifest!.items["CARD.HAMMER_TEST"]).toEqual(raw.items["CARD.HAMMER_TEST"]);
    expect(resolveAsset("CARD.SPARK_TEST", manifest, "/spire")).toMatchObject({ source: "extracted", card: { cost: 1, keywords: ["Fleeting"], vars: { Cards: { base: 3, upgraded: 4 } } } });
  });

  test("without readable game code, cards still get their art (with a warning) and no stats", async () => {
    for (const dll of [null, Buffer.from("MZ not really an assembly".padEnd(200, "."))]) {
      const game = await cardGame(dll);
      const out = outDir("nocode");
      const warnings: string[] = [];
      const summary = await extract({ pck: path.join(game, PCK_NAME), out, sizes: [64], kinds: ["card"], fonts: false, warn: (m) => warnings.push(m) });
      expect(warnings).toHaveLength(1);
      expect(warnings[0]).toMatch(dll ? /^stats skipped: .*sts2\.dll is not a game build/ : /^stats skipped: the game's sts2\.dll was not found/);
      expect(summary.cardStats).toBeNull();
      expect(summary.counts.card).toBe(2);
      const items = JSON.parse(fs.readFileSync(path.join(out, "manifest.json"), "utf8")).items;
      expect(Object.values(items).some((i) => "card" in (i as object))).toBe(false);
    }
  });

  test("a build whose card model changed is reported as unsupported, art unaffected", async () => {
    const game = await cardGame(buildGameAssembly({ changedCardModelCtor: true }));
    const warnings: string[] = [];
    const summary = await extract({ pck: path.join(game, PCK_NAME), out: outDir("unsupported"), sizes: [64], kinds: ["card"], fonts: false, warn: (m) => warnings.push(m) });
    expect(warnings.join("\n")).toMatch(/not a game build this version understands \(CardModel/);
    expect(summary.counts.card).toBe(2);
  });

  test("--kinds relic,potion,ui adds relic and potion stats, and the hover tip panel with its nine-slice", async () => {
    // Invented text and an invented hover tip scene in the game's formats.
    const relicsJson = { "LAMP_TEST.title": "Test Lamp", "LAMP_TEST.description": "Draw [blue]{Cards}[/blue] more {Cards:plural:card|cards}." };
    const potionsJson = { "TONIC_TEST.title": "Test Tonic", "TONIC_TEST.description": "Deal [blue]{Damage}[/blue] damage." };
    const scene = [
      '[gd_scene load_steps=2 format=3 uid="uid://test"]',
      '[node name="HoverTip" type="MarginContainer"]',
      '[node name="Bg" type="NinePatchRect" parent="."]\nregion_rect = Rect2(0, 0, 110, 40)\npatch_margin_left = 20\npatch_margin_top = 10\npatch_margin_right = 30\npatch_margin_bottom = 12',
    ].join("\n\n");
    const png = (rgb: [number, number, number], w: number, h: number) => solidPng(w, h, rgb).then((p) => pngCtex(p, w, h));
    const game = await cardGame(buildGameAssembly(), [
      { path: "localization/eng/relics.json", data: Buffer.from(JSON.stringify(relicsJson)) },
      { path: "localization/eng/potions.json", data: Buffer.from(JSON.stringify(potionsJson)) },
      { path: "images/relics/lamp_test.png.import", data: importFile(".godot/imported/lamp_test.png-3.ctex") },
      { path: ".godot/imported/lamp_test.png-3.ctex", data: await png([200, 200, 30], 32, 32) },
      { path: "images/potions/tonic_test.png.import", data: importFile(".godot/imported/tonic_test.png-4.ctex") },
      { path: ".godot/imported/tonic_test.png-4.ctex", data: await png([30, 30, 200], 32, 32) },
      { path: "scenes/ui/hover_tip.tscn", data: Buffer.from(scene) },
      { path: "images/ui/hover_tip.png.import", data: importFile(".godot/imported/hover_tip.png-5.ctex") },
      { path: ".godot/imported/hover_tip.png-5.ctex", data: await png([20, 40, 50], 100, 32) },
    ]);
    const out = outDir("items");
    const warnings: string[] = [];
    const summary = await extract({ pck: path.join(game, PCK_NAME), out, sizes: [32], kinds: ["relic", "potion", "ui"], fonts: false, warn: (m) => warnings.push(m) });
    expect(warnings).toEqual([]);
    expect(summary.cardStats).toBeNull();
    expect(summary.itemStats).toEqual({ relic: { items: 1, withUnknown: [] }, potion: { items: 1, withUnknown: [] } });
    const raw = JSON.parse(fs.readFileSync(path.join(out, "manifest.json"), "utf8"));
    expect(raw.items["RELIC.LAMP_TEST"].relic).toEqual({
      rarity: "Common",
      pool: "ember",
      description: "Draw 2 more cards.",
      descriptionRuns: [{ text: "Draw " }, { text: "2", style: "blue" }, { text: " more cards." }],
    });
    expect(raw.items["POTION.TONIC_TEST"].potion).toMatchObject({ rarity: "Rare", pool: "ember", description: "Deal 20 damage." });
    // The scene's region overhangs the 100 x 32 texture by 10 x 8: the right and bottom borders shrink by that.
    expect(raw.items["UI.HOVER_TIP"]).toEqual({ kind: "ui", file: "ui/hover_tip@100.webp", w: 100, h: 32, widths: [25, 50, 100], slice: { left: 20, top: 10, right: 20, bottom: 4 } });
    const manifest = parseManifest(raw)!;
    expect(manifest.items["RELIC.LAMP_TEST"]).toEqual(raw.items["RELIC.LAMP_TEST"]);
    expect(resolveAsset("UI.HOVER_TIP", manifest, "/spire")).toMatchObject({ source: "extracted", slice: { left: 20, top: 10, right: 20, bottom: 4 } });
  });

  test("assembly: null, or kinds without cards, relics or potions, never reads the game's code", async () => {
    const game = await cardGame(Buffer.from("garbage"));
    const warnings: string[] = [];
    const a = await extract({ pck: path.join(game, PCK_NAME), out: outDir("skip"), sizes: [64], kinds: ["card", "relic"], fonts: false, assembly: null, warn: (m) => warnings.push(m) });
    const b = await extract({ pck: path.join(game, PCK_NAME), out: outDir("skip"), sizes: [64], kinds: ["class", "room"], fonts: false, warn: (m) => warnings.push(m) });
    expect([a.cardStats, a.itemStats, b.cardStats, b.itemStats, warnings]).toEqual([null, {}, null, {}, []]);
  });
});
