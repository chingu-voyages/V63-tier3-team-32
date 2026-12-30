import { describe, expect, it } from "vitest";
import { toRow } from "./mapping.js";

describe("toRow", () => {
	it("should store the given date when a registration is mapped to a row", () => {
		const row = toRow({
			registration: { name: "Ada Lovelace" },
			eventId: "16fd2706-8baf-433b-82eb-8c7fada847da",
			registrationId: "K7Q2MX",
			date: "2026-12-24",
		});

		expect(row.date).toBe("2026-12-24");
	});
});
