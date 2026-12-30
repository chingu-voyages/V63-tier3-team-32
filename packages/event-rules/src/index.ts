export const NAME_NEEDS_LETTER = "Must include a letter";
export const INVALID_CHARACTER = "Contains an invalid character";
export const INVALID_REGISTRATION_LINK = "Enter a valid link";
export const ONLINE_NEEDS_LINK = "An online event needs a valid meeting link";
export const DATE_IN_PAST = "Cannot be in the past";
export const START_IN_PAST = "Must be later than now";
export const MIN_DURATION = "Must be at least 30 minutes after the start";
export const MIN_ATTENDANCE = 1;
export const MIN_DURATION_MS = 30 * 60 * 1000;

const HOST_LABEL = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;

export type EventTimes = {
	startsAt?: string | null;
	endsAt?: string | null;
	timezone: string;
};

export function hasLetter(value: string) {
	return /\p{L}/u.test(value);
}

export function hasNullChar(value: string) {
	return value.includes("\0");
}

// Format only: http(s) and a hostname with a real-looking domain. Not a reachability check.
export function isRegistrationLink(value: string) {
	let url: URL;
	try {
		url = new URL(value);
	} catch {
		return false;
	}
	if (url.protocol !== "http:" && url.protocol !== "https:") return false;
	const labels = url.hostname.toLowerCase().split(".");
	if (labels.length < 2 || labels.some((label) => !HOST_LABEL.test(label))) {
		return false;
	}
	const tld = labels.at(-1) ?? "";
	return /^[a-z]{2,63}$/.test(tld);
}

// An online event's venue is where people join, so it must be a link and nothing else.
export function venueError(format: string, location: string) {
	if (format !== "online") return undefined;
	const isLink = !/\s/.test(location) && isRegistrationLink(location);
	return isLink ? undefined : ONLINE_NEEDS_LINK;
}

export function todayInTimeZone(timeZone: string, now = new Date()) {
	return calendarDate(now.toISOString(), timeZone);
}

export function hasStarted(
	startsAt: string | null | undefined,
	now = new Date(),
): boolean {
	return startsAt ? Date.parse(startsAt) <= now.getTime() : false;
}

// A start must be later than now, dates today or later, and at least 30 minutes long.
export function timeErrors(
	times: Readonly<EventTimes>,
	now = new Date(),
): Record<string, string> {
	const errors: Record<string, string> = {};
	const today = todayInTimeZone(times.timezone, now);
	if (hasStarted(times.startsAt, now)) {
		errors.startsAt = START_IN_PAST;
	}
	if (times.endsAt && calendarDate(times.endsAt, times.timezone) < today) {
		errors.endsAt = DATE_IN_PAST;
	}
	if (
		times.startsAt &&
		times.endsAt &&
		Date.parse(times.endsAt) - Date.parse(times.startsAt) < MIN_DURATION_MS &&
		!errors.endsAt
	) {
		errors.endsAt = MIN_DURATION;
	}
	return errors;
}

/** The `YYYY-MM-DD` calendar date of a timestamp in the given time zone. */
export function calendarDate(timestamp: string, timeZone: string): string {
	const dateParts = new Intl.DateTimeFormat("en-US", {
		timeZone,
		year: "numeric",
		month: "2-digit",
		day: "2-digit",
	}).formatToParts(new Date(timestamp));
	const findDatePart = (partType: Intl.DateTimeFormatPartTypes) =>
		dateParts.find((datePart) => datePart.type === partType)?.value ?? "";
	return `${findDatePart("year")}-${findDatePart("month")}-${findDatePart("day")}`;
}
