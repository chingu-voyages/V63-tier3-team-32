import { describe, expect, it } from "vitest";
import { formatSentStamp } from "./sent-date";

describe("formatSentStamp", () => {
	it("should format the date and time when the value is an ISO timestamp", () => {
		const local = new Date(2026, 11, 28, 14, 30).toISOString();

		expect(formatSentStamp(local)).toBe("28 Dec 2026, 14:30");
	});

	it("should return the input when the value is not a date", () => {
		expect(formatSentStamp("soon")).toBe("soon");
	});
});
