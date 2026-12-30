import type { Margin, XAxisProps } from "recharts";
import {
	CartesianGrid,
	Line,
	LineChart,
	ResponsiveContainer,
	XAxis,
	YAxis,
} from "recharts";
import { ChartTooltip } from "./ChartTooltip";
import { formatEarlierRegistrations } from "./figures-display";
import type { DailyRegistrations } from "./types";

type DailyRegistrationsChartProps = Readonly<{
	registrationsByDay: ReadonlyArray<DailyRegistrations>;
	earlierRegistrations: number;
	totalRegistrations: number;
}>;

const DAILY_CHART_MARGIN = {
	top: 8,
	right: 12,
	left: 0,
	bottom: 0,
} as const satisfies Margin;

const DAILY_CHART_TICK = {
	fill: "var(--color-muted)",
} as const satisfies XAxisProps["tick"];

function formatDaysBeforeEvent(daysBeforeEvent: number) {
	return daysBeforeEvent === 0 ? "Event" : `${daysBeforeEvent}d`;
}

export function DailyRegistrationsChart({
	registrationsByDay,
	earlierRegistrations,
	totalRegistrations,
}: DailyRegistrationsChartProps) {
	if (registrationsByDay.length === 0) {
		return (
			<p className="text-muted">Add a start date to see daily sign-ups.</p>
		);
	}

	if (totalRegistrations === 0) {
		return <p className="text-muted">No registrations yet.</p>;
	}

	const dailyRegistrationPoints = registrationsByDay.map((day) => ({
		...day,
		daysBeforeEventLabel: formatDaysBeforeEvent(day.daysBeforeEvent),
	}));

	return (
		<>
			<div className="h-80 w-full">
				<ResponsiveContainer width="100%" height="100%">
					<LineChart data={dailyRegistrationPoints} margin={DAILY_CHART_MARGIN}>
						<CartesianGrid stroke="var(--color-line)" vertical={false} />
						<XAxis
							dataKey="daysBeforeEventLabel"
							minTickGap={12}
							tick={DAILY_CHART_TICK}
						/>
						<YAxis allowDecimals={false} tick={DAILY_CHART_TICK} width={36} />
						<ChartTooltip
							labelFormatter={(daysBeforeEventLabel) =>
								dailyRegistrationPoints.find(
									(point) =>
										point.daysBeforeEventLabel === daysBeforeEventLabel,
								)?.date ?? ""
							}
						/>
						<Line
							type="monotone"
							dataKey="registrations"
							name="Registrations"
							stroke="var(--color-primary)"
							strokeWidth={2}
							dot={{ r: 3, fill: "var(--color-primary)" }}
						/>
					</LineChart>
				</ResponsiveContainer>
			</div>
			{earlierRegistrations > 0 && (
				<p className="text-muted">
					{formatEarlierRegistrations(earlierRegistrations)}
				</p>
			)}
		</>
	);
}
