import type { Meta, StoryObj } from "@storybook/react-vite";
import { useState } from "react";
import { LogRow } from "../../../registry/spire/game/log-row";
import { RoundCard } from "../../../registry/spire/game/round-card";

const meta = {
  title: "Game/RoundCard",
  component: RoundCard,
  args: { round: 2, dealt: 3, taken: 15 },
  parameters: { layout: "padded" },
  decorators: [(Story) => <div className="w-full max-w-3xl"><Story /></div>],
} satisfies Meta<typeof RoundCard>;
export default meta;
type Story = StoryObj<typeof meta>;

const plus = <span className="font-spire-display text-lg font-bold text-spire-healed">+</span>;

export const WithRows: Story = {
  render: (args) => (
    <RoundCard {...args}>
      <LogRow icon={plus} amount="+6" tone="healed" fraction={6 / 11} />
      <LogRow amount="3" tone="dealt" fraction={3 / 11}>Lightning → Twig Slime (S)</LogRow>
      <LogRow amount="11 saved" tone="saved" fraction={1}>Twig Slime (M)</LogRow>
      <LogRow amount="8" tone="taken" fraction={8 / 11}>Leaf Slime (M)</LogRow>
      <LogRow amount="3" tone="taken" fraction={3 / 11}>Leaf Slime (S)</LogRow>
    </RoundCard>
  ),
};
export const Empty: Story = {};
export const NoDamage: Story = { args: { dealt: 0, taken: 0 } };
export const AllDealt: Story = { args: { round: 1, dealt: 42, taken: 0 } };
export const Phone: Story = { ...WithRows, decorators: [(Story) => <div className="w-[366px]"><Story /></div>] };
/** A fight's rounds against its biggest dealt and taken round: taken left of the line, dealt right, at one damage per pixel. */
export const ScaledFight: Story = {
  render: () => {
    const rounds = [[93, 0], [52, 0], [79, 11], [59, 15], [41, 24], [154, 15], [101, 0], [20, 0]] as const;
    const scale = { dealt: 154, taken: 24 };
    return (
      <div className="grid gap-3">
        {rounds.map(([dealt, taken], i) => (
          <RoundCard key={i} round={i + 1} dealt={dealt} taken={taken} scale={scale} />
        ))}
      </div>
    );
  },
};
export const Collapsible: Story = { ...WithRows, args: { onToggle: () => {}, open: true, bodyId: "round-2-rows" } };
/** An Ironclad's fight: dealt in the class red (`playerClass`), taken striped, so the two never read alike. */
export const IroncladFight: Story = {
  render: () => {
    const rounds = [[18, 0], [12, 7], [26, 14], [9, 24]] as const;
    return (
      <div className="grid gap-3">
        {rounds.map(([dealt, taken], i) => (
          <RoundCard key={i} round={i + 1} dealt={dealt} taken={taken} scale={{ dealt: 26, taken: 24 }} playerClass="CHARACTER.IRONCLAD" />
        ))}
      </div>
    );
  },
};
/** The coming enemy turn (`forecast`): its round in gold, the loss with a true minus, a dashed, lightly hatched taken bar. */
export const Forecast: Story = {
  args: { round: 5, dealt: 20, taken: 6, scale: { dealt: 60, taken: 24 }, forecast: { round: 5, min: 12, max: 18, hidden: true }, playerClass: "CHARACTER.SILENT" },
};
export const ForecastSingle: Story = { args: { ...Forecast.args, forecast: { round: 5, min: 9 } } };
export const ForecastBiggerThanScale: Story = { args: { ...Forecast.args, forecast: { round: 5, min: 40 } } };
/** The forecast comes and goes; `forecast={null}` keeps its room, so the round's bar and rows below never move. */
export const ForecastComesAndGoes: Story = {
  render: () => {
    const [on, setOn] = useState(true);
    return (
      <div className="grid gap-3">
        <button type="button" onClick={() => setOn((v) => !v)} className="justify-self-start rounded-md border border-spire-panel-edge bg-spire-panel px-3 py-1 text-spire-ink">
          {on ? "Hide forecast" : "Show forecast"}
        </button>
        <RoundCard round={5} dealt={20} taken={6} scale={{ dealt: 60, taken: 24 }} forecast={on ? { round: 5, min: 12, max: 18 } : null}>
          <LogRow amount="6" tone="dealt" fraction={6 / 8}>Strike → Cultist</LogRow>
          <LogRow amount="6" tone="taken" fraction={6 / 8}>Cultist</LogRow>
        </RoundCard>
      </div>
    );
  },
};
