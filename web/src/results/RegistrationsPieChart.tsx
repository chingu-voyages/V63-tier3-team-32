import type { PieLabelRenderProps } from "recharts";
import { Pie, PieChart, ResponsiveContainer, Text } from "recharts";
import { ChartTooltip } from "./ChartTooltip";

export type ChartColor = `var(--color-${string})` | `#${string}`;

type RegistrationsSlice = Readonly<{
	category: string;
	registrations: number;
	fill: ChartColor;
}>;

type RegistrationsPieChartProps = Readonly<{
	slices: ReadonlyArray<RegistrationsSlice>;
}>;

function renderPercentageLabel({ x, y, cx, percent }: PieLabelRenderProps) {
	if (percent === undefined) return "";
	return (
		<Text
			x={x}
			y={y}
			textAnchor={x > cx ? "start" : "end"}
			verticalAnchor="middle"
			fill="var(--color-fg)"
		>
			{`${Math.round(percent * 100)}%`}
		</Text>
	);
}

export function RegistrationsPieChart({ slices }: RegistrationsPieChartProps) {
	const visibleSlices = slices.filter((slice) => slice.registrations > 0);

	if (visibleSlices.length === 0) {
		return <p className="text-muted">No registrations yet.</p>;
	}

	return (
		<div className="h-72 w-full">
			<ResponsiveContainer width="100%" height="100%">
				<PieChart>
					<Pie
						data={visibleSlices}
						dataKey="registrations"
						nameKey="category"
						cx="50%"
						cy="50%"
						outerRadius="70%"
						label={renderPercentageLabel}
					/>
					<ChartTooltip />
				</PieChart>
			</ResponsiveContainer>
		</div>
	);
}
