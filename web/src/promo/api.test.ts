import { beforeEach, describe, expect, it, vi } from "vitest";
import type { EventRecord, PromoDraft, RevisionRequest } from "./types";

const getEvent = vi.hoisted(() => vi.fn());
const getPromotions = vi.hoisted(() => vi.fn());
const postPromotion = vi.hoisted(() => vi.fn());
const postRevision = vi.hoisted(() => vi.fn());
const postSend = vi.hoisted(() => vi.fn());

vi.mock("../api", () => ({
	client: {
		api: {
			events: {
				":id": {
					$get: getEvent,
				},
				":eventId": {
					promotions: {
						$get: getPromotions,
						$post: postPromotion,
						":promotionId": {
							revisions: { $post: postRevision },
							send: { $post: postSend },
						},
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
	fetchPromotions,
	generatePromotion,
	revisePromotion,
	sendPromotion,
	toEventInformation,
} from "./api";

function jsonResponse(body: unknown, status = 200) {
	return {
		ok: status >= 200 && status < 300,
		status,
		json: () => Promise.resolve(body),
	};
}

const EVENT_ID = "16fd2706-8baf-433b-82eb-8c7fada847da";
const PROMOTION_ID = "44444444-4444-4444-8444-444444444444";

const EVENT_RESPONSE_BODY = {
	id: EVENT_ID,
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
} as const satisfies EventRecord;

const DRAFT = {
	id: PROMOTION_ID,
	eventId: EVENT_ID,
	promoBriefId: null,
	sentDate: null,
	emailSubject: "Join Spring Meetup",
	emailBody: "Come to Community Hall.",
	socialCaption: "See you there",
	revisionInstruction: null,
	createdAt: "2026-12-28T00:00:00+00:00",
	updatedAt: "2026-12-28T00:00:00+00:00",
} as const satisfies PromoDraft;

const REVISION = {
	revisionInstruction: "Make it shorter and friendlier",
	revisionsRemaining: 3,
} as const satisfies RevisionRequest;

const TARGET = { eventId: EVENT_ID, promotionId: PROMOTION_ID } as const;

const AUTH_HEADERS = {
	headers: { Authorization: "Bearer test-token" },
} as const;

beforeEach(() => {
	vi.resetAllMocks();
});

describe("toEventInformation", () => {
	it("should format the date and time in the event timezone when startsAt is set", () => {
		expect(toEventInformation(EVENT_RESPONSE_BODY)).toEqual({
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

	it("should shift the time when the event timezone is not UTC", () => {
		const eventInformation = toEventInformation({
			...EVENT_RESPONSE_BODY,
			timezone: "America/New_York",
		});

		expect(eventInformation.time).toBe("13:30");
		expect(eventInformation.endTime).toBe("15:30");
	});

	it("should show a placeholder date and time when startsAt is missing", () => {
		const eventInformation = toEventInformation({
			...EVENT_RESPONSE_BODY,
			startsAt: null,
		});

		expect(eventInformation.date).toBe("—");
		expect(eventInformation.time).toBe("—");
	});
});

describe("fetchEventInformation", () => {
	it("should map the event onto EventInformation when the request succeeds", async () => {
		getEvent.mockResolvedValue(jsonResponse(EVENT_RESPONSE_BODY));

		await expect(fetchEventInformation(EVENT_ID)).resolves.toEqual({
			status: "loaded",
			eventInformation: toEventInformation(EVENT_RESPONSE_BODY),
		});
		expect(getEvent).toHaveBeenCalledWith(
			{ param: { id: EVENT_ID } },
			AUTH_HEADERS,
		);
	});

	it("should accept the timestamp when it is returned as UTC Z", async () => {
		getEvent.mockResolvedValue(
			jsonResponse({
				...EVENT_RESPONSE_BODY,
				startsAt: "2099-01-15T18:30:00.000Z",
			}),
		);

		await expect(fetchEventInformation(EVENT_ID)).resolves.toMatchObject({
			status: "loaded",
			eventInformation: {
				date: "Thursday, 15 January 2099",
				time: "18:30",
			},
		});
	});

	it("should return not_found when the event is missing", async () => {
		getEvent.mockResolvedValue(
			jsonResponse({ error: { code: "not_found" } }, 404),
		);

		await expect(fetchEventInformation(EVENT_ID)).resolves.toEqual({
			status: "not_found",
		});
	});

	it("should return unauthorized when the event request is 401", async () => {
		getEvent.mockResolvedValue(
			jsonResponse({ error: { message: "Sign in required" } }, 401),
		);

		await expect(fetchEventInformation(EVENT_ID)).resolves.toEqual({
			status: "unauthorized",
		});
	});
});

describe("fetchPromotions", () => {
	it("should return the promotions when the request succeeds", async () => {
		getPromotions.mockResolvedValue(jsonResponse([DRAFT]));

		await expect(fetchPromotions(EVENT_ID)).resolves.toEqual({
			status: "loaded",
			promotions: [DRAFT],
		});
		expect(getPromotions).toHaveBeenCalledWith(
			{ param: { eventId: EVENT_ID } },
			AUTH_HEADERS,
		);
	});

	it("should return unauthorized when the request is 401", async () => {
		getPromotions.mockResolvedValue(jsonResponse({}, 401));

		await expect(fetchPromotions(EVENT_ID)).resolves.toEqual({
			status: "unauthorized",
		});
	});

	it("should return a fallback error when the error body is unreadable", async () => {
		getPromotions.mockResolvedValue({
			status: 500,
			json: () => Promise.reject(new Error("Not JSON")),
		});

		await expect(fetchPromotions(EVENT_ID)).resolves.toEqual({
			status: "error",
			message: "Could not load the promotions.",
		});
	});
});

describe("generatePromotion", () => {
	it("should return the generated draft when the request succeeds", async () => {
		postPromotion.mockResolvedValue(jsonResponse(DRAFT));

		await expect(generatePromotion(EVENT_ID)).resolves.toEqual({
			status: "generated",
			draft: DRAFT,
		});
		expect(postPromotion).toHaveBeenCalledWith(
			{ param: { eventId: EVENT_ID }, json: {} },
			AUTH_HEADERS,
		);
	});

	it("should return missing event details when the response is 409", async () => {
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

		await expect(generatePromotion(EVENT_ID)).resolves.toEqual({
			status: "missing",
			message: "Add the missing event details before generating",
			fields: { registrationLink: "Field is required." },
		});
	});

	it("should return a retryable error when the response is 502", async () => {
		postPromotion.mockResolvedValue(
			jsonResponse(
				{
					error: {
						code: "draft_could_not_be_created",
						message: "Model output is not valid JSON",
					},
				},
				502,
			),
		);

		await expect(generatePromotion(EVENT_ID)).resolves.toEqual({
			status: "error",
			message: "Model output is not valid JSON",
		});
	});
});

describe("revisePromotion", () => {
	it("should post to the promotion's revisions route when revising", async () => {
		const revised = { ...DRAFT, emailSubject: "Spring Meetup this week" };
		postRevision.mockResolvedValue(jsonResponse(revised));

		await expect(
			revisePromotion({ ...TARGET, revision: REVISION }),
		).resolves.toEqual({ status: "revised", draft: revised });
		expect(postRevision).toHaveBeenCalledWith(
			{ param: TARGET, json: REVISION },
			AUTH_HEADERS,
		);
	});

	it("should return not_allowed when the revision limit is reached", async () => {
		postRevision.mockResolvedValue(
			jsonResponse(
				{ error: { code: "not_allowed", message: "Revision limit reached." } },
				405,
			),
		);

		await expect(
			revisePromotion({
				...TARGET,
				revision: { ...REVISION, revisionsRemaining: 0 },
			}),
		).resolves.toEqual({
			status: "not_allowed",
			message: "Revision limit reached.",
		});
	});

	it("should return conflict when the response is 409", async () => {
		postRevision.mockResolvedValue(
			jsonResponse(
				{ error: { code: "conflict", message: "Already sent." } },
				409,
			),
		);

		await expect(
			revisePromotion({ ...TARGET, revision: REVISION }),
		).resolves.toEqual({ status: "conflict", message: "Already sent." });
	});
});

describe("sendPromotion", () => {
	it("should return the sent promotion when the request succeeds", async () => {
		const promotion = { ...DRAFT, sentDate: "2026-12-28T12:00:00.000Z" };
		postSend.mockResolvedValue(jsonResponse(promotion));

		await expect(sendPromotion(TARGET)).resolves.toEqual({
			status: "sent",
			promotion,
		});
		expect(postSend).toHaveBeenCalledWith(
			{ param: TARGET, json: {} },
			AUTH_HEADERS,
		);
	});

	it("should return conflict when the response is 409", async () => {
		postSend.mockResolvedValue(
			jsonResponse(
				{
					error: {
						code: "conflict",
						message: "This promotion has already been marked sent",
					},
				},
				409,
			),
		);

		await expect(sendPromotion(TARGET)).resolves.toEqual({
			status: "conflict",
			message: "This promotion has already been marked sent",
		});
	});
});
