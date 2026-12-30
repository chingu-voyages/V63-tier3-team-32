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
import { formatTurnoutRate } from "./figures-display";
import type { SegmentTurnout } from "./types";

type RegistrationsVsAttendanceChartProps = Readonly<{
	turnoutBySegment: ReadonlyArray<SegmentTurnout>;
}>;

const SHORT_AUDIENCE_LABELS = {
	"Working Professionals": "Professionals",
	"Students & Academicians": "Students",
	"Entrepreneurs & Business Leaders": "Business",
	"Arts, Music & Entertainment Enthusiasts": "Arts",
	"Lifestyle & Hobby Enthusiasts": "Lifestyle",
	"General Public & Communities": "Public",
	unknown: "unknown",
} as const satisfies Record<SegmentTurnout["segment"], string>;

function formatAttendanceLabel({
	segment,
	registrations,
	checkedIn,
}: Readonly<SegmentTurnout>) {
	const turnoutRate = registrations > 0 ? checkedIn / registrations : null;
	return `${segment}: ${checkedIn} / ${registrations} (${formatTurnoutRate(turnoutRate)})`;
}

export function RegistrationsVsAttendanceChart({
	turnoutBySegment,
}: RegistrationsVsAttendanceChartProps) {
	const hasRegistrations = turnoutBySegment.some(
		(segmentTurnout) => segmentTurnout.registrations > 0,
	);

	if (!hasRegistrations) {
		return <p className="text-muted">No registrations yet.</p>;
	}

	const audienceAttendanceBars = turnoutBySegment.map((segmentTurnout) => ({
		...segmentTurnout,
		shortAudienceLabel: SHORT_AUDIENCE_LABELS[segmentTurnout.segment],
		noShows: segmentTurnout.registrations - segmentTurnout.checkedIn,
	}));

	return (
		<div className="h-80 w-full">
			<ResponsiveContainer width="100%" height="100%">
				<BarChart data={audienceAttendanceBars} {...BAR_CHART_LAYOUT}>
					<CartesianGrid {...BAR_CHART_GRID} />
					<XAxis {...BAR_CHART_VALUE_AXIS} />
					<YAxis {...BAR_CHART_CATEGORY_AXIS} dataKey="shortAudienceLabel" />
					<ChartTooltip
						labelFormatter={(shortAudienceLabel) => {
							const audienceBar = audienceAttendanceBars.find(
								(bar) => bar.shortAudienceLabel === shortAudienceLabel,
							);
							return audienceBar ? formatAttendanceLabel(audienceBar) : "";
						}}
					/>
					<Legend />
					<Bar
						dataKey="checkedIn"
						name="Attended"
						stackId="registrations"
						fill="var(--color-accent)"
					/>
					<Bar
						dataKey="noShows"
						name="Did not attend"
						stackId="registrations"
						fill="var(--color-primary)"
						radius={[0, 4, 4, 0]}
					/>
				</BarChart>
			</ResponsiveContainer>
		</div>
	);
}
