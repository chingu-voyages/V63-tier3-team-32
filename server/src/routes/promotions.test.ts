import { Hono } from "hono";
import { afterEach, describe, expect, it, vi } from "vitest";

const { generatePromoDraftForEvent } = vi.hoisted(() => ({
	generatePromoDraftForEvent: vi.fn(),
}));

vi.mock("../promo/generate.js", async (importOriginal) => {
	const actual = await importOriginal<typeof import("../promo/generate.js")>();
	return { ...actual, generatePromoDraftForEvent };
});

vi.mock("../middleware/auth.js", () => ({
	requireOrganizer: async (
		c: { set: (key: string, value: unknown) => void },
		next: () => Promise<void>,
	) => {
		c.set("organizerId", "22222222-2222-2222-2222-222222222222");
		c.set("db", {});
		await next();
	},
}));

import {
	PromoDetailsMissingError,
	PromoEventNotFoundError,
	PromoGenerationError,
} from "../promo/generate.js";
import { promotionsRoute } from "./promotions.js";

const eventId = "26c0b2d4-7f26-4124-b734-0f037b951cb3";
const draft = {
	emailSubject: "Join Spring Meetup",
	emailBody: "Come to Community Hall and register.",
	socialCaption: "Spring Meetup is coming.",
};

const app = new Hono().route(
	"/api/events/:eventId/promotions",
	promotionsRoute,
);

afterEach(() => {
	generatePromoDraftForEvent.mockReset();
});

describe("POST /api/events/:eventId/promotions", () => {
	it("returns the generated draft", async () => {
		generatePromoDraftForEvent.mockResolvedValueOnce(draft);

		const res = await app.request(`/api/events/${eventId}/promotions`, {
			method: "POST",
		});

		expect(res.status).toBe(200);
		expect(await res.json()).toEqual(draft);
		expect(generatePromoDraftForEvent).toHaveBeenCalledWith({}, eventId);
	});

	it("returns 404 for a bad event id", async () => {
		const res = await app.request("/api/events/nope/promotions", {
			method: "POST",
		});

		expect(res.status).toBe(404);
		expect(generatePromoDraftForEvent).not.toHaveBeenCalled();
	});

	it("returns 404 when the event is missing", async () => {
		generatePromoDraftForEvent.mockRejectedValueOnce(
			new PromoEventNotFoundError(eventId),
		);

		const res = await app.request(`/api/events/${eventId}/promotions`, {
			method: "POST",
		});

		expect(res.status).toBe(404);
		expect(await res.json()).toMatchObject({
			error: { code: "not_found" },
		});
	});

	it("returns 409 when required event details are missing", async () => {
		generatePromoDraftForEvent.mockRejectedValueOnce(
			new PromoDetailsMissingError(["registrationLink"]),
		);

		const res = await app.request(`/api/events/${eventId}/promotions`, {
			method: "POST",
		});

		expect(res.status).toBe(409);
		expect(await res.json()).toMatchObject({
			error: {
				code: "conflict",
				fields: { registrationLink: "Field is required." },
			},
		});
	});

	it("returns 502 when the model output is invalid", async () => {
		generatePromoDraftForEvent.mockRejectedValueOnce(
			new PromoGenerationError("Model output is not valid JSON"),
		);

		const res = await app.request(`/api/events/${eventId}/promotions`, {
			method: "POST",
		});

		expect(res.status).toBe(502);
		expect(await res.json()).toMatchObject({
			error: { code: "draft_generation_failed" },
		});
	});
});
