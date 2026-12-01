import type { Meta, StoryObj } from "@storybook/react-vite";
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
/** A fight's rounds against its biggest dealt and taken round: dealt left of the line, taken right, at one damage per pixel. */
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
