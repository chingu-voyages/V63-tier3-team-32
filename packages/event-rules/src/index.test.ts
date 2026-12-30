import { describe, expect, it } from "vitest";
import {
	calendarDate,
	DATE_IN_PAST,
	hasLetter,
	hasNullChar,
	hasStarted,
	isRegistrationLink,
	MIN_DURATION,
	ONLINE_NEEDS_LINK,
	START_IN_PAST,
	timeErrors,
	todayInTimeZone,
	venueError,
} from "./index";

const now = new Date("2026-12-23T15:00:00.000Z");

describe("hasLetter", () => {
	it.each(["Spring Meetup", "Meetup 2027", "A", "Événement"])(
		"accepts %j",
		(value) => {
			expect(hasLetter(value)).toBe(true);
		},
	);

	it.each(["12345", "2027", "---", ""])("rejects %j", (value) => {
		expect(hasLetter(value)).toBe(false);
	});
});

describe("hasNullChar", () => {
	it("detects a null character", () => {
		expect(hasNullChar("QA\0Name")).toBe(true);
		expect(hasNullChar("\0")).toBe(true);
	});

	it("accepts ordinary text", () => {
		expect(hasNullChar("Spring Meetup")).toBe(false);
	});
});

describe("isRegistrationLink", () => {
	it.each([
		"https://example.com/register",
		"http://example.com",
		"https://sub.example.co.uk/path",
	])("accepts %j", (value) => {
		expect(isRegistrationLink(value)).toBe(true);
	});

	it.each([
		"https://g..",
		"https://g../register",
		"ftp://example.com",
		"not a url",
		"https://localhost/register",
		"https://127.0.0.1/register",
		"example.com",
	])("rejects %j", (value) => {
		expect(isRegistrationLink(value)).toBe(false);
	});
});

describe("venueError", () => {
	it("accepts a meeting link for an online event", () => {
		expect(venueError("online", "https://zoom.us/j/123456")).toBeUndefined();
	});

	it.each(["Community Hall", "zoom.us/j/123456", "https://zoom.us/j/1 pin 42"])(
		"rejects %j for an online event",
		(value) => {
			expect(venueError("online", value)).toBe(ONLINE_NEEDS_LINK);
		},
	);

	it.each(["in_person", "hybrid"])("allows any venue for %s", (format) => {
		expect(venueError(format, "Community Hall")).toBeUndefined();
	});
});

describe("hasStarted", () => {
	it("is true once the start time has passed", () => {
		expect(hasStarted("2026-12-23T14:59:00.000Z", now)).toBe(true);
		expect(hasStarted("2026-12-23T15:00:00.000Z", now)).toBe(true);
	});

	it("is false before the start, and when there is no start", () => {
		expect(hasStarted("2026-12-23T15:01:00.000Z", now)).toBe(false);
		expect(hasStarted(null, now)).toBe(false);
	});
});

describe("calendarDate", () => {
	it("should return the next day when the time zone is ahead of UTC past midnight", () => {
		expect(calendarDate("2026-12-23T15:00:00.000Z", "Pacific/Auckland")).toBe(
			"2026-12-24",
		);
	});

	it("should return the previous day when the time zone is behind UTC before midnight", () => {
		expect(
			calendarDate("2026-12-23T02:00:00.000Z", "America/Los_Angeles"),
		).toBe("2026-12-22");
	});
});

describe("timeErrors", () => {
	const zone = "UTC";

	it("allows a later time today and a 30 minute gap", () => {
		expect(
			timeErrors(
				{
					startsAt: "2026-12-23T16:00:00.000Z",
					endsAt: "2026-12-23T16:30:00.000Z",
					timezone: zone,
				},
				now,
			),
		).toEqual({});
	});

	it("rejects a start at or before now", () => {
		expect(
			timeErrors(
				{
					startsAt: "2026-12-23T14:00:00.000Z",
					endsAt: "2026-12-23T16:00:00.000Z",
					timezone: zone,
				},
				now,
			),
		).toEqual({ startsAt: START_IN_PAST });
	});

	it("rejects a start or end before today", () => {
		expect(
			timeErrors(
				{
					startsAt: "2026-12-22T18:00:00.000Z",
					endsAt: "2026-12-22T20:00:00.000Z",
					timezone: zone,
				},
				now,
			),
		).toEqual({ startsAt: START_IN_PAST, endsAt: DATE_IN_PAST });
	});

	it("uses the event timezone for today", () => {
		// 2026-12-23 15:00 UTC is still 2026-12-23 in London, but already the 24th in Auckland.
		expect(todayInTimeZone("Pacific/Auckland", now)).toBe("2026-12-24");
		expect(
			timeErrors(
				{
					startsAt: "2026-12-23T08:00:00.000Z",
					endsAt: "2026-12-23T10:00:00.000Z",
					timezone: "Pacific/Auckland",
				},
				now,
			),
		).toEqual({ startsAt: START_IN_PAST, endsAt: DATE_IN_PAST });
	});

	it("requires the end to be at least 30 minutes after the start", () => {
		expect(
			timeErrors(
				{
					startsAt: "2026-12-24T18:00:00.000Z",
					endsAt: "2026-12-24T18:29:00.000Z",
					timezone: zone,
				},
				now,
			),
		).toEqual({ endsAt: MIN_DURATION });
	});
});
