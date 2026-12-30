import type { ComponentProps } from "react";
import type {
	BarChart,
	CartesianGridProps,
	XAxisProps,
	YAxisProps,
} from "recharts";

export const BAR_CHART_LAYOUT = {
	layout: "vertical",
	margin: { top: 8, right: 12, left: 0, bottom: 8 },
} as const satisfies Pick<ComponentProps<typeof BarChart>, "layout" | "margin">;

export const BAR_CHART_GRID = {
	stroke: "var(--color-line)",
	horizontal: false,
} as const satisfies CartesianGridProps;

export const BAR_CHART_VALUE_AXIS = {
	type: "number",
	allowDecimals: false,
	tick: { fill: "var(--color-muted)" },
} as const satisfies XAxisProps;

export const BAR_CHART_CATEGORY_AXIS = {
	type: "category",
	interval: 0,
	tick: { fill: "var(--color-muted)", fontSize: 12 },
	width: 96,
} as const satisfies YAxisProps;
