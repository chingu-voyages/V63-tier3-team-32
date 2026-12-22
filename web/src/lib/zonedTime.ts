// The instant (as an ISO string) at which the wall clock in `timeZone` reads
// `date` (YYYY-MM-DD) and `time` (HH:mm).
export function zonedToIso(date: string, time: string, timeZone: string) {
	const [year = 0, month = 1, day = 1] = date.split("-").map(Number);
	const [hour = 0, minute = 0] = time.split(":").map(Number);
	const wall = Date.UTC(year, month - 1, day, hour, minute);

	const format = new Intl.DateTimeFormat("en-US", {
		timeZone,
		hourCycle: "h23",
		year: "numeric",
		month: "numeric",
		day: "numeric",
		hour: "numeric",
		minute: "numeric",
		second: "numeric",
	});
	// How far the zone's wall clock is ahead of UTC at instant `t`.
	const offsetAt = (t: number) => {
		const parts = format.formatToParts(new Date(t));
		const part = (type: string) =>
			Number(parts.find((p) => p.type === type)?.value);
		return (
			Date.UTC(
				part("year"),
				part("month") - 1,
				part("day"),
				part("hour"),
				part("minute"),
				part("second"),
			) - t
		);
	};

	// The second pass settles times next to a daylight-saving change.
	const guess = wall - offsetAt(wall);
	return new Date(wall - offsetAt(guess)).toISOString();
}

// The wall clock in `timeZone` at instant `iso`, as date (YYYY-MM-DD) and
// time (HH:mm) for date and time inputs.
export function isoToZonedParts(iso: string, timeZone: string) {
	const parts = new Intl.DateTimeFormat("en-US", {
		timeZone,
		hourCycle: "h23",
		year: "numeric",
		month: "2-digit",
		day: "2-digit",
		hour: "2-digit",
		minute: "2-digit",
	}).formatToParts(new Date(iso));
	const part = (type: Intl.DateTimeFormatPartTypes) =>
		parts.find((p) => p.type === type)?.value ?? "";
	const hour = part("hour") === "24" ? "00" : part("hour");
	return {
		date: `${part("year")}-${part("month")}-${part("day")}`,
		time: `${hour.padStart(2, "0")}:${part("minute").padStart(2, "0")}`,
	};
}
