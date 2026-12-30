import { REGISTRATION_SOURCE_LABELS } from "../lib/registrationSource";
import type { ChartColor } from "./RegistrationsPieChart";
import { RegistrationsPieChart } from "./RegistrationsPieChart";
import type { SourceTurnout } from "./types";

type RegistrationsBySourceChartProps = Readonly<{
	turnoutBySource: ReadonlyArray<SourceTurnout>;
}>;

const SOURCE_COLORS = {
	email: "var(--color-primary)",
	social: "var(--color-accent)",
	referral: "#3d8b6e",
	other: "#6b5b95",
	unknown: "#6b7c85",
} as const satisfies Record<SourceTurnout["source"], ChartColor>;

export function RegistrationsBySourceChart({
	turnoutBySource,
}: RegistrationsBySourceChartProps) {
	const sourceSlices = turnoutBySource.map(({ source, registrations }) => ({
		category: REGISTRATION_SOURCE_LABELS[source],
		registrations,
		fill: SOURCE_COLORS[source],
	}));

	return <RegistrationsPieChart slices={sourceSlices} />;
}
