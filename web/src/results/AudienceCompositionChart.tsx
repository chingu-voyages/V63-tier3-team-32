import type { ChartColor } from "./RegistrationsPieChart";
import { RegistrationsPieChart } from "./RegistrationsPieChart";
import type { SegmentTurnout } from "./types";

type AudienceCompositionChartProps = Readonly<{
	turnoutBySegment: ReadonlyArray<SegmentTurnout>;
}>;

const AUDIENCE_COLORS = {
	"Working Professionals": "var(--color-primary)",
	"Students & Academicians": "#3d8b6e",
	"Entrepreneurs & Business Leaders": "var(--color-accent)",
	"Arts, Music & Entertainment Enthusiasts": "#c4a035",
	"Lifestyle & Hobby Enthusiasts": "#6b5b95",
	"General Public & Communities": "#c45c6a",
	unknown: "#6b7c85",
} as const satisfies Record<SegmentTurnout["segment"], ChartColor>;

export function AudienceCompositionChart({
	turnoutBySegment,
}: AudienceCompositionChartProps) {
	const audienceSlices = turnoutBySegment.map(({ segment, registrations }) => ({
		category: segment,
		registrations,
		fill: AUDIENCE_COLORS[segment],
	}));

	return <RegistrationsPieChart slices={audienceSlices} />;
}
