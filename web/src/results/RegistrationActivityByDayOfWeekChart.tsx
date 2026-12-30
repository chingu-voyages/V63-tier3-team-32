import {
	Bar,
	BarChart,
	CartesianGrid,
	Legend,
	ResponsiveContainer,
	XAxis,
	YAxis,
} from "recharts";
import {
	BAR_CHART_CATEGORY_AXIS,
	BAR_CHART_GRID,
	BAR_CHART_LAYOUT,
	BAR_CHART_VALUE_AXIS,
} from "./bar-chart-style";
import { ChartTooltip } from "./ChartTooltip";
import type { WeekdayRegistrations } from "./types";

type RegistrationActivityByDayOfWeekChartProps = Readonly<{
	registrationsByDayOfWeek: ReadonlyArray<WeekdayRegistrations>;
}>;

export function RegistrationActivityByDayOfWeekChart({
	registrationsByDayOfWeek,
}: RegistrationActivityByDayOfWeekChartProps) {
	const hasRegistrations = registrationsByDayOfWeek.some(
		(weekdayRegistrations) => weekdayRegistrations.registrations > 0,
	);

	if (!hasRegistrations) {
		return <p className="text-muted">No registrations yet.</p>;
	}

	return (
		<div className="h-80 w-full">
			<ResponsiveContainer width="100%" height="100%">
				<BarChart data={registrationsByDayOfWeek} {...BAR_CHART_LAYOUT}>
					<CartesianGrid {...BAR_CHART_GRID} />
					<XAxis {...BAR_CHART_VALUE_AXIS} />
					<YAxis {...BAR_CHART_CATEGORY_AXIS} dataKey="dayOfWeek" />
					<ChartTooltip />
					<Legend />
					<Bar
						dataKey="registrations"
						name="Registrations"
						fill="var(--color-primary)"
						radius={[0, 4, 4, 0]}
					/>
				</BarChart>
			</ResponsiveContainer>
		</div>
	);
}
