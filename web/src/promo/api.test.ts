import { beforeEach, describe, expect, it, vi } from "vitest";

const getEvent = vi.hoisted(() => vi.fn());
const postPromotion = vi.hoisted(() => vi.fn());

vi.mock("../api", () => ({
	client: {
		api: {
			events: {
				":id": {
					$get: getEvent,
				},
				":eventId": {
					promotions: {
						$post: postPromotion,
					},
				},
			},
		},
	},
}));

vi.mock("../supabase", () => ({
	getSupabaseClient: () => ({
		auth: {
			getSession: async () => ({
				data: { session: { access_token: "test-token" } },
			}),
		},
	}),
}));

import {
	fetchEventInformation,
	generatePromotion,
	revisePromotion,
	toEventInformation,
} from "./api";

function jsonResponse(body: unknown, status = 200) {
	return {
		ok: status >= 200 && status < 300,
		status,
		json: () => Promise.resolve(body),
	};
}

/** Same shape as GET /api/events/:id (toEvent), including unused extra fields. */
const eventResponseBody = {
	id: "16fd2706-8baf-433b-82eb-8c7fada847da",
	name: "Spring Meetup",
	startsAt: "2099-01-15T18:30:00+00:00",
	endsAt: "2099-01-15T20:30:00+00:00",
	timezone: "Europe/London",
	location: "Community Hall",
	description: "An evening of talks",
	category: "tech",
	format: "hybrid",
	targetAttendance: 80,
	ticketPrice: 12.5,
	registrationLink: "https://example.com/register",
	status: "upcoming",
	revenue: null,
	createdAt: "2026-01-01T00:00:00+00:00",
	updatedAt: "2026-01-01T00:00:00+00:00",
};

const authHeaders = { headers: { Authorization: "Bearer test-token" } };

describe("toEventInformation", () => {
	it("formats startsAt into date and time in the event timezone", () => {
		expect(toEventInformation(eventResponseBody)).toEqual({
			name: "Spring Meetup",
			date: "Thursday, 15 January 2099",
			time: "18:30",
			startsAt: "2099-01-15T18:30:00+00:00",
			endsAt: "2099-01-15T20:30:00+00:00",
			endTime: "20:30",
			location: "Community Hall",
			registrationLink: "https://example.com/register",
		});
	});

	it("shifts time when the event timezone is not UTC", () => {
		const eventInformation = toEventInformation({
			...eventResponseBody,
			timezone: "America/New_York",
		});
		expect(eventInformation.time).toBe("13:30");
		expect(eventInformation.endTime).toBe("15:30");
	});

	it("does not invent date or time when startsAt is missing", () => {
		expect(
			toEventInformation({ ...eventResponseBody, startsAt: null }).date,
		).toBe("—");
		expect(
			toEventInformation({ ...eventResponseBody, startsAt: null }).time,
		).toBe("—");
	});
});

describe("fetchEventInformation", () => {
	beforeEach(() => {
		getEvent.mockReset();
	});

	it("maps a GET /api/events/:id body onto EventInformation", async () => {
		getEvent.mockResolvedValue(jsonResponse(eventResponseBody));

		await expect(
			fetchEventInformation("16fd2706-8baf-433b-82eb-8c7fada847da"),
		).resolves.toEqual({
			status: "loaded",
			eventInformation: {
				name: "Spring Meetup",
				date: "Thursday, 15 January 2099",
				time: "18:30",
				startsAt: "2099-01-15T18:30:00+00:00",
				endsAt: "2099-01-15T20:30:00+00:00",
				endTime: "20:30",
				location: "Community Hall",
				registrationLink: "https://example.com/register",
			},
		});
		expect(getEvent).toHaveBeenCalledWith(
			{ param: { id: "16fd2706-8baf-433b-82eb-8c7fada847da" } },
			authHeaders,
		);
	});

	it("accepts a timestamptz value returned as UTC Z", async () => {
		getEvent.mockResolvedValue(
			jsonResponse({
				...eventResponseBody,
				startsAt: "2099-01-15T18:30:00.000Z",
			}),
		);

		await expect(
			fetchEventInformation("16fd2706-8baf-433b-82eb-8c7fada847da"),
		).resolves.toMatchObject({
			status: "loaded",
			eventInformation: {
				date: "Thursday, 15 January 2099",
				time: "18:30",
			},
		});
	});

	it("returns not_found when the event is missing", async () => {
		getEvent.mockResolvedValue(
			jsonResponse({ error: { code: "not_found" } }, 404),
		);

		await expect(
			fetchEventInformation("16fd2706-8baf-433b-82eb-8c7fada847da"),
		).resolves.toEqual({ status: "not_found" });
	});

	it("returns unauthorized when the event request is 401", async () => {
		getEvent.mockResolvedValue(
			jsonResponse({ error: { message: "Sign in required" } }, 401),
		);

		await expect(
			fetchEventInformation("16fd2706-8baf-433b-82eb-8c7fada847da"),
		).resolves.toEqual({ status: "unauthorized" });
	});
});

describe("generatePromotion", () => {
	beforeEach(() => {
		postPromotion.mockReset();
	});

	it("returns the three draft fields", async () => {
		const draft = {
			emailSubject: "Join Spring Meetup",
			emailBody: "Come to Community Hall.",
			socialCaption: "See you there",
		};
		postPromotion.mockResolvedValue(jsonResponse(draft));

		await expect(
			generatePromotion("16fd2706-8baf-433b-82eb-8c7fada847da"),
		).resolves.toEqual({ status: "generated", draft });
		expect(postPromotion).toHaveBeenCalledWith(
			{
				param: { eventId: "16fd2706-8baf-433b-82eb-8c7fada847da" },
				json: {},
			},
			authHeaders,
		);
	});

	it("maps a 409 to missing event details", async () => {
		postPromotion.mockResolvedValue(
			jsonResponse(
				{
					error: {
						code: "conflict",
						message: "Add the missing event details before generating",
						fields: { registrationLink: "Field is required." },
					},
				},
				409,
			),
		);

		await expect(
			generatePromotion("16fd2706-8baf-433b-82eb-8c7fada847da"),
		).resolves.toEqual({
			status: "missing",
			message: "Add the missing event details before generating",
			fields: { registrationLink: "Field is required." },
		});
	});

	it("maps a 502 to a retryable error", async () => {
		postPromotion.mockResolvedValue(
			jsonResponse(
				{
					error: {
						code: "draft_generation_failed",
						message: "Model output is not valid JSON",
					},
				},
				502,
			),
		);

		await expect(
			generatePromotion("16fd2706-8baf-433b-82eb-8c7fada847da"),
		).resolves.toEqual({
			status: "error",
			message: "Model output is not valid JSON",
		});
	});
});

describe("revisePromotion", () => {
	beforeEach(() => {
		postPromotion.mockReset();
	});

	it("POSTs the revision body and returns the three draft fields", async () => {
		const draft = {
			emailSubject: "Join Spring Meetup",
			emailBody: "Come to Community Hall.",
			socialCaption: "See you there",
		};
		const revised = {
			emailSubject: "Spring Meetup this week",
			emailBody: "Drop by Community Hall.",
			socialCaption: "See you soon",
		};
		postPromotion.mockResolvedValue(jsonResponse(revised));

		const revisionRequest = {
			draft,
			revisionInstruction: "Make it shorter and friendlier",
			revisionsRemaining: 3 as const,
		};

		await expect(
			revisePromotion("16fd2706-8baf-433b-82eb-8c7fada847da", revisionRequest),
		).resolves.toEqual({ status: "revised", draft: revised });
		expect(postPromotion).toHaveBeenCalledWith(
			{
				param: { eventId: "16fd2706-8baf-433b-82eb-8c7fada847da" },
				json: revisionRequest,
			},
			authHeaders,
		);
	});

	it("maps a 405 revision limit to not_allowed", async () => {
		postPromotion.mockResolvedValue(
			jsonResponse(
				{
					error: {
						code: "not_allowed",
						message: "Revision limit reached.",
					},
				},
				405,
			),
		);

		await expect(
			revisePromotion("16fd2706-8baf-433b-82eb-8c7fada847da", {
				draft: {
					emailSubject: "Join Spring Meetup",
					emailBody: "Come to Community Hall.",
					socialCaption: "See you there",
				},
				revisionInstruction: "Shorter",
				revisionsRemaining: 0,
			}),
		).resolves.toEqual({
			status: "not_allowed",
			message: "Revision limit reached.",
		});
	});
});
