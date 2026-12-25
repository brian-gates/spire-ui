import { type ReactNode, useState } from "react";
import { PlayerRow, type RunPlayerView } from "@spire/game/player-row";
import { CardFrame } from "@spire/game/card-frame";
import { GameCard } from "@spire/game/game-card";
import { GameTip } from "@spire/game/game-tip";
import { ClassBadge } from "@spire/game/class-badge";
import { MapNode } from "@spire/game/map-node";
import { PotionSlots } from "@spire/game/potion-slots";
import { RelicStrip } from "@spire/game/relic-strip";
import { RunHeader } from "@spire/game/run-header";
import { RunRow, type RunView } from "@spire/game/run-row";
import { StatEnergy, StatGold, StatHP } from "@spire/game/stat";
import { StatTile, StatTiles } from "@spire/game/stat-tile";
import { SourceBar } from "@spire/game/source-bar";
import { RoundCard } from "@spire/game/round-card";
import { LogRow } from "@spire/game/log-row";
import { CombatLog, type CombatLogRound } from "@spire/game/combat-log";
import { Badge } from "@spire/ui/badge";
import { Banner } from "@spire/ui/banner";
import { Button } from "@spire/ui/button";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from "@spire/ui/dialog";
import { Divider } from "@spire/ui/divider";
import { Panel } from "@spire/ui/panel";
import { SpireIcon } from "@spire/ui/spire-icon";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@spire/ui/tabs";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@spire/ui/tooltip";

export interface ComponentDoc {
  /** URL slug; the registry item is `spire-<slug>`. */
  slug: string;
  name: string;
  summary: string;
  usage: string;
  Demo: () => ReactNode;
}

// Ids that exist in the curated examples, so the art preview shows real icons. Other ids fall back by design.
const REAL_RELICS = [
  "BURNING_BLOOD", "ANCHOR", "BAG_OF_MARBLES", "BLOOD_VIAL", "LANTERN", "ORICHALCUM", "KUNAI", "LETTER_OPENER",
  "ORNAMENTAL_FAN", "PEN_NIB", "PANTOGRAPH", "DOLLYS_MIRROR", "ECTOPLASM", "MANGO",
].map((n) => ({ id: `RELIC.${n}` }));
const relics = (n: number) => Array.from({ length: n }, (_, i) => REAL_RELICS[i] ?? { id: `RELIC.UNLISTED_RELIC_${i + 1}` });
const potions = [{ id: "POTION.FIRE_POTION", slot: 0 }, { id: "POTION.FAIRY_IN_A_BOTTLE", slot: 2 }];
const ago = (h: number) => new Date(Date.now() - h * 3_600_000);

const ayla: RunPlayerView = {
  id: "a", name: "Ayla", character: "CHARACTER.IRONCLAD", hp: 52, maxHp: 80, gold: 214, deckSize: 24, characterLabel: "The Ironclad", isYou: true,
  relics: relics(5), potions: [potions[0]], maxPotionSlots: 3,
};
const bo: RunPlayerView = {
  id: "b", name: "Bo", character: "CHARACTER.SILENT", hp: 61, maxHp: 70, gold: 90, deckSize: 31, characterLabel: "The Silent", relics: relics(11), potions, maxPotionSlots: 3,
};
const run: RunView = { id: "r", act: 2, floor: 21, ascension: 2, mode: "regular", savedAt: ago(3), savedBy: "Bo", players: [ayla, bo] };
const fortyRelics: RunView = { ...run, id: "40", players: [{ ...ayla, name: "Wolfeschlegelsteinhausen-Bergerd", relics: relics(40) }] };
const outcome: RunView = {
  ...run, id: "outcome", killedBy: "Wolfeschlegelsteinhausen-Bergerd the Unrelenting", duration: "24:07", gameMode: "Daily",
  players: [{ ...ayla, relics: relics(3) }],
};

// One single-player fight in the game's short line forms, for the combat stats demos.
const heal = <span className="font-spire-display text-lg font-bold text-spire-healed">+</span>;
const strike = <SpireIcon id="CARD.STRIKE_IRONCLAD" size={22} />;
const fightRounds: CombatLogRound[] = [
  {
    round: 1, dealt: 9, taken: 4,
    rows: [
      { key: 1, icon: strike, text: "Strike → Leaf Slime (M)", amount: "6", tone: "dealt", fraction: 6 / 11 },
      { key: 2, text: "Lightning → Leaf Slime (M)", amount: "3", tone: "dealt", fraction: 3 / 11 },
      { key: 3, text: "Twig Slime (S)", amount: "4", tone: "taken", fraction: 4 / 11 },
    ],
  },
  {
    round: 2, dealt: 3, taken: 15,
    rows: [
      { key: 4, icon: heal, text: "", amount: "+6", tone: "healed", fraction: 6 / 11 },
      { key: 5, text: "Lightning → Twig Slime (S)", amount: "3", tone: "dealt", fraction: 3 / 11 },
      { key: 6, text: "Twig Slime (M)", amount: "11 saved", tone: "saved", fraction: 1 },
      { key: 7, text: "Leaf Slime (M)", amount: "8", tone: "taken", fraction: 8 / 11 },
    ],
  },
];

/** A current round whose forecast can be hidden and shown, to see that nothing moves. */
function ForecastDemo() {
  const [on, setOn] = useState(true);
  return (
    <div className="grid gap-2">
      <RoundCard round={5} dealt={20} taken={6} scale={{ dealt: 60, taken: 24 }} playerClass="CHARACTER.SILENT" forecast={on ? { round: 5, min: 12, max: 18, hidden: true } : null}>
        <LogRow amount="20" tone="dealt" fraction={1} playerClass="CHARACTER.SILENT">Dagger Spray → Cultist</LogRow>
        <LogRow amount="6" tone="taken" fraction={6 / 20}>Cultist</LogRow>
      </RoundCard>
      <button type="button" data-testid="toggle-forecast" onClick={() => setOn((v) => !v)} className="justify-self-start rounded-md border border-spire-panel-edge bg-spire-panel px-3 py-1 text-sm text-spire-ink">
        {on ? "Hide forecast" : "Show forecast"}
      </button>
    </div>
  );
}

export function RunRowDemo() {
  return <RunRow run={run} />;
}


export const COMPONENTS: ComponentDoc[] = [
  {
    slug: "icon", name: "SpireIcon", summary: "Any game object by id: the extracted icon when the manifest has it, an original fallback glyph when not.",
    usage: `<SpireIcon id="RELIC.ANCHOR" size={40} />\n<SpireIcon id="STAT.GOLD" tint="currentColor" />\n// Art drawn at a fluid CSS size: tell the browser which srcset file fits.\n<SpireIcon id="CARD.STRIKE" size={56} sizes="(max-width: 480px) 90vw, 320px" className="w-full h-auto" />`,
    Demo: () => (
      <div className="flex flex-wrap items-center gap-4">
        <SpireIcon id="RELIC.ANCHOR" size={40} />
        <SpireIcon id="POTION.FIRE_POTION" size={40} />
        <SpireIcon id="CHARACTER.SILENT" size={40} />
        <SpireIcon id="ROOM.SHOP" size={40} />
        <span className="text-spire-gold"><SpireIcon id="STAT.GOLD" size={32} tint="currentColor" /></span>
        <SpireIcon id="RELIC.NOT_IN_ANY_MANIFEST" size={40} />
      </div>
    ),
  },
  {
    slug: "panel", name: "Panel", summary: "The framed surface: default, inset and parchment variants.",
    usage: `<Panel>Default</Panel>\n<Panel variant="inset">Inset</Panel>\n<Panel variant="parchment">Parchment</Panel>`,
    Demo: () => (
      <div className="grid gap-3 sm:grid-cols-3">
        <Panel>Default panel</Panel>
        <Panel variant="inset">Inset panel</Panel>
        <Panel variant="parchment">Parchment panel</Panel>
      </div>
    ),
  },
  {
    slug: "banner", name: "Banner", summary: "A short ribbon for an announcement, in gold, red or blue.",
    usage: `<Banner tone="gold">Victory</Banner>`,
    Demo: () => (
      <div className="grid gap-3">
        <Banner tone="gold">Victory</Banner>
        <Banner tone="red">Defeat</Banner>
        <Banner tone="blue">Rest site</Banner>
      </div>
    ),
  },
  {
    slug: "button", name: "Button", summary: "Primary, secondary and ghost buttons in three sizes. Supports asChild.",
    usage: `<Button>Continue</Button>\n<Button variant="secondary" size="sm">Back</Button>`,
    Demo: () => (
      <div className="flex flex-wrap items-center gap-3">
        <Button>Continue</Button>
        <Button variant="secondary">Back</Button>
        <Button variant="ghost">Skip</Button>
        <Button size="sm">Small</Button>
        <Button size="lg" disabled>Disabled</Button>
      </div>
    ),
  },
  {
    slug: "badge", name: "Badge", summary: "A small pill, coloured by rarity.",
    usage: `<Badge tone="rare">Rare</Badge>`,
    Demo: () => (
      <div className="flex flex-wrap gap-2">
        {(["neutral", "starter", "common", "uncommon", "rare", "boss", "event"] as const).map((t) => <Badge key={t} tone={t}>{t}</Badge>)}
      </div>
    ),
  },
  {
    slug: "divider", name: "Divider", summary: "A themed horizontal rule.",
    usage: `<Divider />`,
    Demo: () => (<div><p>Above</p><Divider className="my-3" /><p>Below</p></div>),
  },
  {
    slug: "tooltip", name: "Tooltip", summary: "Radix tooltip in the panel style. Hover or focus the button.",
    usage: `<TooltipProvider>\n  <Tooltip>\n    <TooltipTrigger asChild><Button>Hover me</Button></TooltipTrigger>\n    <TooltipContent>Anchor: start each combat with Block.</TooltipContent>\n  </Tooltip>\n</TooltipProvider>`,
    Demo: () => (
      <TooltipProvider>
        <Tooltip>
          <TooltipTrigger asChild><Button variant="secondary">Hover or focus me</Button></TooltipTrigger>
          <TooltipContent>A tooltip in the panel style.</TooltipContent>
        </Tooltip>
      </TooltipProvider>
    ),
  },
  {
    slug: "tabs", name: "Tabs", summary: "Radix tabs with a gold active state.",
    usage: `<Tabs defaultValue="relics">\n  <TabsList>\n    <TabsTrigger value="relics">Relics</TabsTrigger>\n    <TabsTrigger value="potions">Potions</TabsTrigger>\n  </TabsList>\n  <TabsContent value="relics">...</TabsContent>\n</Tabs>`,
    Demo: () => (
      <Tabs defaultValue="relics">
        <TabsList>
          <TabsTrigger value="relics">Relics</TabsTrigger>
          <TabsTrigger value="potions">Potions</TabsTrigger>
        </TabsList>
        <TabsContent value="relics"><RelicStrip relics={relics(6)} /></TabsContent>
        <TabsContent value="potions"><PotionSlots potions={potions} maxSlots={3} /></TabsContent>
      </Tabs>
    ),
  },
  {
    slug: "dialog", name: "Dialog", summary: "A modal sized to fit small screens.",
    usage: `<Dialog>\n  <DialogTrigger asChild><Button>Open</Button></DialogTrigger>\n  <DialogContent>\n    <DialogTitle>Abandon run?</DialogTitle>\n    <DialogDescription>This cannot be undone.</DialogDescription>\n  </DialogContent>\n</Dialog>`,
    Demo: () => (
      <Dialog>
        <DialogTrigger asChild><Button>Open dialog</Button></DialogTrigger>
        <DialogContent>
          <DialogTitle>Abandon run?</DialogTitle>
          <DialogDescription>This cannot be undone.</DialogDescription>
          <DialogClose asChild><Button variant="secondary">Cancel</Button></DialogClose>
        </DialogContent>
      </Dialog>
    ),
  },
  {
    slug: "class-badge", name: "ClassBadge", summary: "A class emblem and name. Unknown or modded characters get a generic glyph.",
    usage: `<ClassBadge character="CHARACTER.IRONCLAD" />\n<ClassBadge character="CHARACTER.SILENT" withName={false} size={32} />`,
    Demo: () => (
      <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
        {["IRONCLAD", "SILENT", "DEFECT", "REGENT", "NECROBINDER"].map((c) => <ClassBadge key={c} character={`CHARACTER.${c}`} />)}
        <ClassBadge character="CHARACTER.MODDED_HERO" />
      </div>
    ),
  },
  {
    slug: "stat", name: "Stats", summary: "HP, gold and energy readouts. Unknown values render a question mark.",
    usage: `<StatHP current={52} max={80} />\n<StatGold value={214} />\n<StatEnergy value={3} />`,
    Demo: () => (
      <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-lg">
        <StatHP current={52} max={80} /><StatGold value={214} /><StatEnergy value={3} /><StatHP current={null} max={null} />
      </div>
    ),
  },
  {
    slug: "relic-strip", name: "RelicStrip", summary: "Relics in acquisition order; the overflow collapses into a button listing their names.",
    usage: `<RelicStrip relics={[{ id: "RELIC.ANCHOR" }, { id: "RELIC.LANTERN" }]} max={8} />`,
    Demo: () => (<div className="grid gap-4"><RelicStrip relics={relics(5)} /><RelicStrip relics={relics(20)} max={10} /><RelicStrip relics={undefined} /></div>),
  },
  {
    slug: "potion-slots", name: "PotionSlots", summary: "A fixed potion belt with empty slots. Potions that fit no slot are appended, never dropped.",
    usage: `<PotionSlots potions={[{ id: "POTION.FIRE_POTION", slot: 0 }]} maxSlots={3} />`,
    Demo: () => <PotionSlots potions={potions} maxSlots={3} />,
  },
  {
    slug: "run-header", name: "RunHeader", summary: "Act and floor, ascension, mode and when the run was saved.",
    usage: `<RunHeader run={{ act: 2, floor: 21, ascension: 2, mode: "regular", savedAt: new Date() }} />`,
    Demo: () => (
      <div className="grid gap-4">
        <RunHeader run={run} />
        <RunHeader run={{ ...run, mode: "modded", ended: true, ascension: 10 }} />
      </div>
    ),
  },
  {
    slug: "player-row", name: "PlayerRow", summary: "One player: class, name, HP, gold, deck size, relics and potions. Missing data shows as unknown, not zero.",
    usage: `<PlayerRow player={{ id: "a", name: "Ayla", character: "CHARACTER.IRONCLAD", hp: 52, maxHp: 80, deckSize: 24, characterLabel: "The Ironclad", relics }} />`,
    Demo: () => (
      <ul aria-label="Players" className="m-0 grid list-none gap-3 p-0">
        <PlayerRow player={ayla} />
        <PlayerRow player={{ id: "x", name: "Mod player", character: "CHARACTER.MODDED_HERO" }} />
      </ul>
    ),
  },
  {
    slug: "run-row", name: "RunRow", summary: "A whole run as a row. It adapts to its own width and stays inside a 360px screen even with 40 relics.",
    usage: `<RunRow run={run} actions={<Button size="sm">Open</Button>} />\n// Optional outcome fields on the run: killedBy, duration (preformatted), gameMode.`,
    Demo: () => (<div className="grid gap-4"><RunRow run={fortyRelics} /><RunRow run={run} /><RunRow run={outcome} /></div>),
  },
  {
    slug: "card-frame", name: "CardFrame", summary: "An original card frame for names, costs, types and rarities. It contains no card art or text.",
    usage: `<CardFrame name="Strike" cost={1} type="attack" rarity="starter" character="CHARACTER.IRONCLAD">...</CardFrame>`,
    Demo: () => (
      <div className="flex flex-wrap gap-4">
        <CardFrame name="Strike" cost={1} type="attack" rarity="starter" character="CHARACTER.IRONCLAD" />
        <CardFrame name="Backflip" cost={1} type="skill" rarity="common" character="CHARACTER.SILENT" />
        <CardFrame name="Echo Form" cost={3} type="power" rarity="rare" character="CHARACTER.IRONCLAD" upgraded />
      </div>
    ),
  },
  {
    slug: "game-card", name: "GameCard",
    summary: "A card drawn the way the game draws it, from the frame, banner, orb and plaque pieces extract-art writes from your own game files, with the card's stats and text. Without those pieces it falls back to CardFrame, as here.",
    usage: `<GameCard id="CARD.STRIKE_IRONCLAD" upgrades={1} width={240} className="w-60" />`,
    Demo: () => (
      <div className="flex flex-wrap gap-4">
        <GameCard id="CARD.STRIKE_IRONCLAD" />
        <GameCard id="CARD.STRIKE_IRONCLAD" upgrades={1} />
      </div>
    ),
  },
  {
    slug: "game-tip", name: "GameTip",
    summary: "The game's hover tip: its panel texture stretched by the game's nine-slice, the title in gold and the description in cream with its coloured keywords and numbers. RelicStrip and PotionSlots show one per item (ItemTip, from the relic or potion stats extract-art reads). Without the extracted panel it uses the kit's own, as here.",
    usage: `<ItemTip id="RELIC.ANCHOR" />\n<GameTip title="Lucky Pebble" rarity={{ label: "Uncommon Relic", colour: "#87ceeb" }} runs={[{ text: "Gain " }, { text: "3", style: "blue" }, { text: " Block." }]} />`,
    Demo: () => (
      <div className="flex flex-wrap items-start gap-4">
        <GameTip title="Lucky Pebble" rarity={{ label: "Uncommon Relic", colour: "#87ceeb" }} runs={[{ text: "At the start of each combat, gain " }, { text: "3", style: "blue" }, { text: " " }, { text: "Block", style: "gold" }, { text: "." }]} />
        <GameTip title="Murky Tonic" runs={[{ text: "Heal " }, { text: "5", style: "blue" }, { text: " HP." }]} />
      </div>
    ),
  },
  {
    slug: "map-node", name: "MapNode", summary: "A map room node in available, visited or locked state.",
    usage: `<MapNode room="elite" state="available" />`,
    Demo: () => (
      <div className="flex flex-wrap items-center gap-3">
        {(["monster", "elite", "rest", "shop", "treasure", "event", "boss", "unknown"] as const).map((r) => <MapNode key={r} room={r} />)}
        <MapNode room="monster" state="visited" />
        <MapNode room="shop" state="locked" />
      </div>
    ),
  },
  {
    slug: "stat-tile", name: "StatTile", summary: "A combat total as a tinted tile: a muted label over a big number in its kind's colour. Unknown values render a question mark. `playerClass` (a character id) draws a dealt tile in that class's colour, still at 4.5:1.",
    usage: `<StatTiles label="Fight totals">\n  <StatTile label="Dealt" value={12} tone="dealt" playerClass="CHARACTER.IRONCLAD" />\n  <StatTile label="Taken" value={19} tone="taken" />\n  <StatTile label="Saved" value={11} tone="saved" />\n  <StatTile label="Healed" value={6} tone="healed" />\n</StatTiles>`,
    Demo: () => (
      <div className="max-w-xs">
        <StatTiles label="Fight totals">
          <StatTile label="Dealt" value={12} tone="dealt" playerClass="CHARACTER.IRONCLAD" />
          <StatTile label="Taken" value={19} tone="taken" />
          <StatTile label="Saved" value={11} tone="saved" />
          <StatTile label="Healed" value={6} tone="healed" />
        </StatTiles>
      </div>
    ),
  },
  {
    slug: "source-bar", name: "SourceBar", summary: "A damage source: icon where there is art, name, bold amount and a thin bar underneath, coloured by side. Taken bars are striped; `playerClass` draws dealt in the player's class colour.",
    usage: `<ul>\n  <SourceBar name="Strike" amount={6} fraction={6 / 8} playerClass="CHARACTER.IRONCLAD" icon={<SpireIcon id="CARD.STRIKE_IRONCLAD" size={22} />} />\n  <SourceBar name="Twig Slime (S)" amount={8} fraction={1} tone="taken" />\n</ul>`,
    Demo: () => (
      <ul aria-label="Top sources" className="m-0 grid max-w-xs list-none gap-2.5 p-0">
        <SourceBar name="Strike" amount={6} fraction={6 / 8} icon={strike} playerClass="CHARACTER.IRONCLAD" />
        <SourceBar name="Bash" amount={6} fraction={6 / 8} playerClass="CHARACTER.IRONCLAD" />
        <SourceBar name="Twig Slime (S)" amount={8} fraction={1} tone="taken" />
        <SourceBar name="Leaf Slime (S)" amount={3} fraction={3 / 8} tone="taken" />
      </ul>
    ),
  },
  {
    slug: "round-card", name: "RoundCard", summary: "One combat round: its heading, dealt and taken totals, a bar split by their shares (or, with `scale`, taken and dealt either side of a line placed by the fight's biggest round each way), then its lines. `onToggle` makes it collapsible. Taken is striped and `playerClass` draws dealt in the class colour. `forecast` adds the coming enemy turn: its round in gold, the expected loss (`−12–18 +?`) and a dashed, lightly hatched taken bar at the same damage per pixel; `forecast={null}` keeps its room so nothing moves when it comes or goes.",
    usage: `<RoundCard round={2} dealt={3} taken={15}>\n  <LogRow amount="8" tone="taken" fraction={8 / 11}>Leaf Slime (M)</LogRow>\n</RoundCard>\n\n// The current round, with the coming enemy turn.\n<RoundCard round={5} dealt={20} taken={6} scale={{ dealt: 60, taken: 24 }}\n  playerClass="CHARACTER.SILENT" forecast={{ round: 5, min: 12, max: 18, hidden: true }} />`,
    Demo: () => (
      <div className="grid gap-3">
        <RoundCard round={2} dealt={3} taken={15}>
          <LogRow amount="11 saved" tone="saved" fraction={1}>Twig Slime (M)</LogRow>
          <LogRow amount="8" tone="taken" fraction={8 / 11}>Leaf Slime (M)</LogRow>
        </RoundCard>
        <ForecastDemo />
      </div>
    ),
  },
  {
    slug: "log-row", name: "LogRow", summary: "A combat log line as a table row: icon, text, amount and a bar in its own column, so bars never sit behind text. Narrow cards get a narrower bar. Taken bars are striped; `playerClass` (the dealer's character id) draws dealt in their class colour, for co-op logs.",
    usage: `<LogRow icon={<SpireIcon id="CARD.STRIKE_IRONCLAD" size={22} />} amount="6" tone="dealt" fraction={6 / 11}>\n  Strike → Leaf Slime (M)\n</LogRow>`,
    Demo: () => (
      <ol className="@container m-0 grid list-none p-0">
        <LogRow icon={strike} amount="6" tone="dealt" fraction={6 / 11}>Strike → Leaf Slime (M)</LogRow>
        <LogRow icon={heal} amount="+6" tone="healed" fraction={6 / 11} />
        <LogRow amount="11 saved" tone="saved" fraction={1}>Twig Slime (M)</LogRow>
        <LogRow amount="8" tone="taken" fraction={8 / 11}>Leaf Slime (M)</LogRow>
        <LogRow icon={<SpireIcon id="POTION.FIRE_POTION" size={22} />}>Fire Potion used → Leaf Slime (M)</LogRow>
      </ol>
    ),
  },
  {
    slug: "combat-log", name: "CombatLog", summary: "A whole combat log from plain data: a heading, then a RoundCard of LogRows per round. `variant=\"chronology\"` is the Damage Charts mod's log: one panel of collapsible round rows parted by hairlines, each with its written-out totals and the scaled bar from a shared centre line, \"Expand all\" / \"Collapse all\", an optional outcome line, and a round's `forecast` for the coming enemy turn.",
    usage: `<CombatLog rounds={[{ round: 1, dealt: 9, taken: 4, rows: [\n  { key: 1, text: "Strike → Leaf Slime (M)", amount: "6", tone: "dealt", fraction: 6 / 11 },\n  { key: 2, text: "Twig Slime (S)", amount: "4", tone: "taken", fraction: 4 / 11 },\n] }]} />\n\n// One panel, collapsed by round, like the mod. The last round opens by default.\n<CombatLog variant="chronology" playerClass="CHARACTER.IRONCLAD" rounds={rounds}\n  outcome="Won in 3 rounds" />`,
    Demo: () => (
      <div className="grid gap-8">
        <CombatLog rounds={fightRounds} headingLevel={3} />
        <CombatLog
          variant="chronology"
          title="Chronology"
          headingLevel={3}
          playerClass="CHARACTER.IRONCLAD"
          rounds={[...fightRounds, { round: 3, dealt: 11, taken: 0, rows: [{ key: 9, icon: strike, text: "Strike → Leaf Slime (M)", amount: "11", tone: "dealt", fraction: 1 }], forecast: { round: 3, min: 7, max: 10 } }]}
          outcome="Fight in progress: round 3"
        />
      </div>
    ),
  },
];
