import type { CSSProperties } from "react";
import type { TooltipProps } from "recharts";
import { Tooltip } from "recharts";

type ChartTooltipProps = Readonly<Pick<TooltipProps, "labelFormatter">>;

const TOOLTIP_CONTENT_STYLE = {
	backgroundColor: "var(--color-surface)",
	borderColor: "var(--color-line)",
	color: "var(--color-fg)",
	whiteSpace: "normal",
	maxWidth: 240,
} as const satisfies CSSProperties;

const TOOLTIP_TEXT_STYLE = {
	color: "var(--color-fg)",
} as const satisfies CSSProperties;

export function ChartTooltip({ labelFormatter }: ChartTooltipProps) {
	return (
		<Tooltip
			contentStyle={TOOLTIP_CONTENT_STYLE}
			labelStyle={TOOLTIP_TEXT_STYLE}
			itemStyle={TOOLTIP_TEXT_STYLE}
			labelFormatter={labelFormatter}
		/>
	);
}
