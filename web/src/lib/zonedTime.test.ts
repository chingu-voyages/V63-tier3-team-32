import { describe, expect, it } from "vitest";
import { isoToZonedParts, zonedToIso } from "./zonedTime";

describe("zonedToIso", () => {
	it.each([
		["Europe/London", "2026-12-04", "18:30", "2026-12-04T18:30:00.000Z"],
		["Europe/London", "2026-07-01", "18:30", "2026-07-01T17:30:00.000Z"],
		["America/New_York", "2026-12-04", "18:30", "2026-12-04T23:30:00.000Z"],
		["America/New_York", "2026-07-01", "18:30", "2026-07-01T22:30:00.000Z"],
		["Asia/Kolkata", "2026-12-04", "18:30", "2026-12-04T13:00:00.000Z"],
		["Pacific/Auckland", "2026-12-04", "09:00", "2026-12-03T20:00:00.000Z"],
		["UTC", "2026-12-04", "00:00", "2026-12-04T00:00:00.000Z"],
	])("reads %s %s %s as the right instant", (zone, date, time, expected) => {
		expect(zonedToIso(date, time, zone)).toBe(expected);
	});

	it("handles the day the clocks go back in London", () => {
		// 01:30 happens twice on 2026-10-25; either instant reads 01:30 locally.
		const iso = zonedToIso("2026-10-25", "01:30", "Europe/London");
		const local = new Intl.DateTimeFormat("en-GB", {
			timeZone: "Europe/London",
			timeStyle: "short",
		}).format(new Date(iso));
		expect(local).toBe("01:30");
	});
});

describe("isoToZonedParts", () => {
	it.each([
		["Europe/London", "2026-12-04T18:30:00.000Z", "2026-12-04", "18:30"],
		["America/New_York", "2026-12-04T23:30:00.000Z", "2026-12-04", "18:30"],
		["Asia/Kolkata", "2026-12-04T13:00:00.000Z", "2026-12-04", "18:30"],
		["Pacific/Auckland", "2026-12-03T20:00:00.000Z", "2026-12-04", "09:00"],
		["UTC", "2026-12-04T00:00:00.000Z", "2026-12-04", "00:00"],
	])("reads %s %s as %s %s", (zone, iso, date, time) => {
		expect(isoToZonedParts(iso, zone)).toEqual({ date, time });
	});
});
