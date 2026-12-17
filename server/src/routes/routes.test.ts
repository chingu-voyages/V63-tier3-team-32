import { describe, expect, it } from "vitest";
import app from "../app.js";

describe("registrations", () => {
	it("lists registrations for an event", async () => {
		const res = await app.request("/api/events/evt_1/registrations");
		expect(res.status).toBe(200);
		expect(await res.json()).toHaveLength(2);
	});
});
