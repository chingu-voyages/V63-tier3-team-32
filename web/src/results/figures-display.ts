const MISSING_FIGURE = "—";

export function formatKpiCount(count: number): string {
	return new Intl.NumberFormat("en-GB").format(count);
}

export function formatTurnoutRate(turnoutRate: number | null): string {
	return turnoutRate === null
		? MISSING_FIGURE
		: `${Math.round(turnoutRate * 100)}%`;
}

export function formatKpiRate(rate: number | null): string {
	return rate === null ? MISSING_FIGURE : `${(rate * 100).toFixed(1)}%`;
}

export function formatRevenue(revenue: number | null): string {
	return revenue === null ? MISSING_FIGURE : revenue.toFixed(2);
}

export function formatEarlierRegistrations(count: number): string {
	const noun = count === 1 ? "registration" : "registrations";
	return `${formatKpiCount(count)} ${noun} before this period`;
}
