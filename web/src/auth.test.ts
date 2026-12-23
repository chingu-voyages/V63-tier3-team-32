import { describe, expect, it } from "vitest";
import { isUnauthorized, safeReturnTo } from "./auth";

describe("isUnauthorized", () => {
	it("is true only for a 401 response", () => {
		expect(isUnauthorized({ status: 401 })).toBe(true);
		expect(isUnauthorized({ status: 403 })).toBe(false);
		expect(isUnauthorized({ status: 200 })).toBe(false);
	});
});

describe("safeReturnTo", () => {
	it("keeps an in-app path", () => {
		expect(safeReturnTo("/events/evt-1")).toBe("/events/evt-1");
	});

	it.each([null, "", "https://evil.example", "//evil.example", "/sign-in"])(
		"falls back to the events list for %j",
		(value) => {
			expect(safeReturnTo(value)).toBe("/events");
		},
	);
});
