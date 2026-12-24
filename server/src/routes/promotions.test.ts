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

import { ModelCallError } from "../ai/errors.js";
import {
	EventNotPublishedError,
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

function postPromotions(path: string, body: unknown = {}) {
	return app.request(path, {
		method: "POST",
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify(body),
	});
}

afterEach(() => {
	generatePromoDraftForEvent.mockReset();
});

describe("POST /api/events/:eventId/promotions", () => {
	it("returns the generated draft for an empty JSON object", async () => {
		generatePromoDraftForEvent.mockResolvedValueOnce(draft);

		const res = await postPromotions(`/api/events/${eventId}/promotions`);

		expect(res.status).toBe(200);
		expect(await res.json()).toEqual(draft);
		expect(generatePromoDraftForEvent).toHaveBeenCalledWith({}, eventId);
	});

	it("returns the revised draft when revisions remain", async () => {
		generatePromoDraftForEvent.mockResolvedValueOnce(draft);
		const body = {
			draft,
			revisionInstruction: "Make it shorter",
			revisionsRemaining: 3,
		};

		const res = await postPromotions(`/api/events/${eventId}/promotions`, body);

		expect(res.status).toBe(200);
		expect(await res.json()).toEqual(draft);
		expect(generatePromoDraftForEvent).toHaveBeenCalledWith({}, eventId, {
			draft,
			revisionInstruction: "Make it shorter",
		});
	});

	it("returns 405 when no revisions remain and does not call the model", async () => {
		const res = await postPromotions(`/api/events/${eventId}/promotions`, {
			draft,
			revisionInstruction: "Make it shorter",
			revisionsRemaining: 0,
		});

		expect(res.status).toBe(405);
		expect(await res.json()).toMatchObject({
			error: { code: "not_allowed", message: "Revision limit reached." },
		});
		expect(generatePromoDraftForEvent).not.toHaveBeenCalled();
	});

	it("returns 400 for an invalid revision body", async () => {
		const res = await postPromotions(`/api/events/${eventId}/promotions`, {
			draft,
			revisionInstruction: "   ",
			revisionsRemaining: 2,
		});

		expect(res.status).toBe(400);
		expect(await res.json()).toMatchObject({
			error: { code: "validation_error" },
		});
		expect(generatePromoDraftForEvent).not.toHaveBeenCalled();
	});

	it("returns 400 for malformed JSON", async () => {
		const res = await app.request(`/api/events/${eventId}/promotions`, {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: "{",
		});

		expect(res.status).toBe(400);
		expect(await res.json()).toMatchObject({
			error: { code: "validation_error", message: "Invalid request body" },
		});
		expect(generatePromoDraftForEvent).not.toHaveBeenCalled();
	});

	it("returns 404 for a bad event id", async () => {
		const res = await postPromotions("/api/events/nope/promotions");

		expect(res.status).toBe(404);
		expect(generatePromoDraftForEvent).not.toHaveBeenCalled();
	});

	it("returns 404 when the event is missing", async () => {
		generatePromoDraftForEvent.mockRejectedValueOnce(
			new PromoEventNotFoundError(eventId),
		);

		const res = await postPromotions(`/api/events/${eventId}/promotions`);

		expect(res.status).toBe(404);
		expect(await res.json()).toMatchObject({
			error: { code: "not_found" },
		});
	});

	it("returns 409 when the event is still a draft", async () => {
		generatePromoDraftForEvent.mockRejectedValueOnce(
			new EventNotPublishedError(),
		);

		const res = await postPromotions(`/api/events/${eventId}/promotions`);

		expect(res.status).toBe(409);
		expect(await res.json()).toMatchObject({
			error: { code: "conflict" },
		});
	});

	it("returns 409 when required event details are missing", async () => {
		generatePromoDraftForEvent.mockRejectedValueOnce(
			new PromoDetailsMissingError(["registrationLink"]),
		);

		const res = await postPromotions(`/api/events/${eventId}/promotions`);

		expect(res.status).toBe(409);
		expect(await res.json()).toMatchObject({
			error: {
				code: "conflict",
				fields: { registrationLink: "Field is required." },
			},
		});
	});

	it("returns 502 with the draft parse message", async () => {
		const log = vi.spyOn(console, "error").mockImplementation(() => {});
		generatePromoDraftForEvent.mockRejectedValueOnce(
			new PromoGenerationError(
				"invalid_json",
				"Model output is not valid JSON",
			),
		);

		const res = await postPromotions(`/api/events/${eventId}/promotions`);

		expect(res.status).toBe(502);
		expect(await res.json()).toMatchObject({
			error: {
				code: "draft_generation_failed",
				message: "Model output is not valid JSON",
			},
		});
		expect(log).toHaveBeenCalled();
		log.mockRestore();
	});

	it("returns 502 with the OpenRouter error message", async () => {
		const log = vi.spyOn(console, "error").mockImplementation(() => {});
		generatePromoDraftForEvent.mockRejectedValueOnce(
			new ModelCallError(
				"payment_required",
				"OpenRouter reports insufficient credits. Add credits at https://openrouter.ai/settings/credits and retry.",
			),
		);

		const res = await postPromotions(`/api/events/${eventId}/promotions`);

		expect(res.status).toBe(502);
		expect(await res.json()).toMatchObject({
			error: {
				code: "draft_generation_failed",
				message: expect.stringContaining("insufficient credits"),
			},
		});
		expect(log).toHaveBeenCalled();
		log.mockRestore();
	});
});
