import type { Database } from "@event-planner/db-types";
import { createClient } from "@supabase/supabase-js";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import type { ModelRequest, ModelResponse } from "../ai/client.js";
import { ModelCallError } from "../ai/errors.js";
import type { EmailPromotion } from "../promo/email-promotion.js";
import { formatLocalDateTime } from "../promo/prompt.js";
import type {
	CreatePromoBrief,
	PromoDraftOutput,
	RevisePromoDraftRequest,
} from "../promo/schemas.js";

const { getModelResponse } = vi.hoisted(() => ({
	getModelResponse: vi.fn<(request: ModelRequest) => Promise<ModelResponse>>(),
}));

vi.mock("../ai/client.js", () => ({ getModelResponse }));

import app from "../app.js";

const MISSING_ID = "00000000-0000-4000-8000-000000000000";

const EVENT = {
	name: "Spring Meetup",
	startsAt: "2099-01-15T18:00:00+00:00",
	endsAt: "2099-01-15T20:00:00+00:00",
	location: "Community Hall",
	targetAttendance: 10,
	timezone: "Europe/London",
	registrationLink: "https://example.com/register",
} as const;

const BRIEF = {
	promoDate: "2026-12-01",
	audience: "General Public & Communities",
	purpose: "Upcoming Event Announcement",
	tone: "Friendly & Energetic",
	callToAction: "Register now",
} as const satisfies CreatePromoBrief;

const START = formatLocalDateTime(EVENT.startsAt, EVENT.timezone);
const END = formatLocalDateTime(EVENT.endsAt, EVENT.timezone);

if (!START || !END) {
	throw new Error("Fixture dates must localize");
}

const EVENT_DETAILS = `${EVENT.location} on ${START.date} from ${START.time} to ${END.time}. ${EVENT.registrationLink}`;

const DRAFT = {
	emailSubject: "Join Spring Meetup",
	emailBody: `Come to ${EVENT_DETAILS}`,
	socialCaption: "Spring Meetup is coming.",
} as const satisfies PromoDraftOutput;

const REVISED_DRAFT = {
	emailSubject: "Spring Meetup this week",
	emailBody: `Drop by ${EVENT_DETAILS}`,
	socialCaption: "See you soon",
} as const satisfies PromoDraftOutput;

const REVISION = {
	revisionInstruction: "Make it shorter",
	revisionsRemaining: 3,
} as const satisfies RevisePromoDraftRequest;

const IdSchema = z.object({ id: z.string() });

const EmailPromotionSchema = z.strictObject({
	id: z.string(),
	eventId: z.string(),
	promoBriefId: z.string().nullable(),
	sentDate: z.string().nullable(),
	emailSubject: z.string(),
	emailBody: z.string(),
	socialCaption: z.string(),
	revisionInstruction: z.string().nullable(),
	createdAt: z.string(),
	updatedAt: z.string(),
}) satisfies z.ZodType<EmailPromotion>;

function requiredEnv(name: string) {
	const value = process.env[name];
	if (!value) throw new Error(`${name} must be set`);
	return value;
}

function client(keyName: string) {
	return createClient<Database>(
		requiredEnv("SUPABASE_URL"),
		requiredEnv(keyName),
		{ auth: { persistSession: false, autoRefreshToken: false } },
	);
}

async function signInGuest() {
	const { data, error } = await client(
		"SUPABASE_PUBLISHABLE_KEY",
	).auth.signInAnonymously();
	if (error || !data.session) throw new Error(`Sign-in failed: ${error}`);
	return data.session.access_token;
}

let organizer: string;

function get(path: string) {
	return app.request(path, {
		headers: { Authorization: `Bearer ${organizer}` },
	});
}

function send(method: "POST" | "PUT", path: string, body: unknown) {
	return app.request(path, {
		method,
		headers: {
			Authorization: `Bearer ${organizer}`,
			"Content-Type": "application/json",
		},
		body: JSON.stringify(body),
	});
}

async function readId(response: Response) {
	return IdSchema.parse(await response.json()).id;
}

async function readPromotion(response: Response) {
	expect(response.status).toBe(200);
	return EmailPromotionSchema.parse(await response.json());
}

async function createDraftEvent() {
	const created = await send("POST", "/api/events", EVENT);
	expect(created.status).toBe(201);
	return readId(created);
}

async function createEvent() {
	const id = await createDraftEvent();
	const published = await send("POST", `/api/events/${id}/publish`, EVENT);
	expect(published.status).toBe(200);
	return id;
}

function promotionsPath(eventId: string) {
	return `/api/events/${eventId}/promotions`;
}

function modelReply(draft: Readonly<PromoDraftOutput>) {
	return { modelOutput: JSON.stringify(draft) };
}

function lastUserInput() {
	return getModelResponse.mock.lastCall?.[0].userInput;
}

async function generateDraft(eventId: string) {
	getModelResponse.mockResolvedValueOnce(modelReply(DRAFT));
	return readPromotion(await send("POST", promotionsPath(eventId), {}));
}

function revise(eventId: string, promotionId: string) {
	return send(
		"POST",
		`${promotionsPath(eventId)}/${promotionId}/revisions`,
		REVISION,
	);
}

function markSent(eventId: string, promotionId: string) {
	return send("POST", `${promotionsPath(eventId)}/${promotionId}/send`, {});
}

async function readRow(promotionId: string) {
	const { data, error } = await client("SUPABASE_SECRET_KEY")
		.from("email_promotion")
		.select("*")
		.eq("id", promotionId)
		.single();
	if (error) throw new Error(error.message);
	return data;
}

beforeAll(async () => {
	organizer = await signInGuest();
});

afterEach(() => {
	vi.resetAllMocks();
	vi.restoreAllMocks();
});

describe("POST /api/events/:eventId/promotions", () => {
	it("should store a draft linked to the brief when a promotion is generated", async () => {
		const eventId = await createEvent();
		const briefId = await readId(
			await send("PUT", `/api/events/${eventId}/promo-brief`, BRIEF),
		);

		const draft = await generateDraft(eventId);

		expect(draft).toMatchObject({ ...DRAFT, sentDate: null });
		expect(await readRow(draft.id)).toMatchObject({
			promo_brief_id: briefId,
			sent_date: null,
			email_subject: DRAFT.emailSubject,
			email_body: DRAFT.emailBody,
			social_caption: DRAFT.socialCaption,
		});
	});

	it("should create a new draft when the previous promotion was sent", async () => {
		const eventId = await createEvent();
		const first = await generateDraft(eventId);
		await markSent(eventId, first.id);

		const next = await generateDraft(eventId);

		expect(next.id).not.toBe(first.id);
		expect(next.sentDate).toBeNull();
	});

	it("should return 400 when the body is a revision request", async () => {
		const response = await send("POST", promotionsPath(MISSING_ID), REVISION);

		expect(response.status).toBe(400);
		expect(getModelResponse).not.toHaveBeenCalled();
	});

	it("should return 400 when the JSON is malformed", async () => {
		const response = await app.request(promotionsPath(MISSING_ID), {
			method: "POST",
			headers: {
				Authorization: `Bearer ${organizer}`,
				"Content-Type": "application/json",
			},
			body: "{",
		});

		expect(response.status).toBe(400);
		expect(await response.json()).toMatchObject({
			error: { code: "validation_error", message: "Invalid request body" },
		});
	});

	it("should return 404 when the event id is invalid", async () => {
		const response = await send("POST", promotionsPath("nope"), {});

		expect(response.status).toBe(404);
	});

	it("should return 404 when the event is unknown", async () => {
		const response = await send("POST", promotionsPath(MISSING_ID), {});

		expect(response.status).toBe(404);
		expect(await response.json()).toMatchObject({
			error: { code: "not_found", message: "Event could not be found." },
		});
	});

	it("should return 409 when the event is still a draft", async () => {
		const eventId = await createDraftEvent();

		const response = await send("POST", promotionsPath(eventId), {});

		expect(response.status).toBe(409);
		expect(await response.json()).toMatchObject({
			error: { code: "conflict" },
		});
	});

	it("should return 409 when required event details are missing", async () => {
		const eventId = await createEvent();
		const { error } = await client("SUPABASE_SECRET_KEY")
			.from("events")
			.update({ registration_link: null })
			.eq("id", eventId);
		expect(error).toBeNull();

		const response = await send("POST", promotionsPath(eventId), {});

		expect(response.status).toBe(409);
		expect(await response.json()).toMatchObject({
			error: {
				code: "conflict",
				fields: { registrationLink: "Field is required." },
			},
		});
	});

	it("should return 502 with the parse message when the draft is rejected", async () => {
		const eventId = await createEvent();
		const log = vi.spyOn(console, "error").mockImplementation(() => {});
		getModelResponse.mockResolvedValueOnce({ modelOutput: "not json" });

		const response = await send("POST", promotionsPath(eventId), {});

		expect(response.status).toBe(502);
		expect(await response.json()).toMatchObject({
			error: {
				code: "draft_could_not_be_created",
				message: "Model output is not valid JSON",
			},
		});
		expect(log).toHaveBeenCalled();
	});

	it("should return 502 with the model message when the model call fails", async () => {
		const eventId = await createEvent();
		const log = vi.spyOn(console, "error").mockImplementation(() => {});
		getModelResponse.mockRejectedValueOnce(
			new ModelCallError(
				"payment_required",
				"OpenRouter reports insufficient credits.",
			),
		);

		const response = await send("POST", promotionsPath(eventId), {});

		expect(response.status).toBe(502);
		expect(await response.json()).toMatchObject({
			error: {
				code: "draft_could_not_be_created",
				message: "OpenRouter reports insufficient credits.",
			},
		});
		expect(log).toHaveBeenCalled();
	});
});

describe("GET /api/events/:eventId/promotions", () => {
	it("should list promotions newest first when the event has several", async () => {
		const eventId = await createEvent();
		const older = await generateDraft(eventId);
		const newer = await generateDraft(eventId);

		const response = await get(promotionsPath(eventId));

		expect(response.status).toBe(200);
		expect(await response.json()).toEqual([newer, older]);
	});

	it("should return an empty list when the event has no promotions", async () => {
		const eventId = await createEvent();

		const response = await get(promotionsPath(eventId));

		expect(response.status).toBe(200);
		expect(await response.json()).toEqual([]);
	});

	it("should return 404 when the event is unknown", async () => {
		const response = await get(promotionsPath(MISSING_ID));

		expect(response.status).toBe(404);
		expect(await response.json()).toMatchObject({
			error: { code: "not_found", message: "Event could not be found." },
		});
	});
});

describe("POST /api/events/:eventId/promotions/:promotionId/revisions", () => {
	it("should revise the stored draft in place when revisions remain", async () => {
		const eventId = await createEvent();
		const draft = await generateDraft(eventId);
		getModelResponse.mockResolvedValueOnce(modelReply(REVISED_DRAFT));

		const revised = await readPromotion(await revise(eventId, draft.id));

		expect(revised).toMatchObject({
			...REVISED_DRAFT,
			id: draft.id,
			sentDate: null,
		});
		expect(lastUserInput()).toContain(JSON.stringify(DRAFT));
		expect(await readRow(draft.id)).toMatchObject({
			email_subject: REVISED_DRAFT.emailSubject,
			email_body: REVISED_DRAFT.emailBody,
			social_caption: REVISED_DRAFT.socialCaption,
			revision_instruction: REVISION.revisionInstruction,
			sent_date: null,
		});
	});

	it("should load the event's promo brief when a draft is revised", async () => {
		const eventId = await createEvent();
		await send("PUT", `/api/events/${eventId}/promo-brief`, BRIEF);
		const draft = await generateDraft(eventId);
		getModelResponse.mockResolvedValueOnce(modelReply(REVISED_DRAFT));

		await revise(eventId, draft.id);

		expect(lastUserInput()).toContain(`Call to action: ${BRIEF.callToAction}`);
	});

	it("should leave the newer draft unchanged when the older one is revised", async () => {
		const eventId = await createEvent();
		const older = await generateDraft(eventId);
		const newer = await generateDraft(eventId);
		const newerBefore = await readRow(newer.id);
		getModelResponse.mockResolvedValueOnce(modelReply(REVISED_DRAFT));

		const revised = await readPromotion(await revise(eventId, older.id));

		expect(revised.id).toBe(older.id);
		expect(await readRow(newer.id)).toEqual(newerBefore);
	});

	it("should revise the newer draft when the older one was sent", async () => {
		const eventId = await createEvent();
		const older = await generateDraft(eventId);
		await markSent(eventId, older.id);
		const newer = await generateDraft(eventId);
		getModelResponse.mockResolvedValueOnce(modelReply(REVISED_DRAFT));

		const revised = await readPromotion(await revise(eventId, newer.id));

		expect(revised).toMatchObject({ ...REVISED_DRAFT, id: newer.id });
	});

	it("should return 405 without calling the model when no revisions remain", async () => {
		const eventId = await createEvent();
		const draft = await generateDraft(eventId);
		getModelResponse.mockClear();

		const response = await send(
			"POST",
			`${promotionsPath(eventId)}/${draft.id}/revisions`,
			{ ...REVISION, revisionsRemaining: 0 },
		);

		expect(response.status).toBe(405);
		expect(await response.json()).toMatchObject({
			error: { code: "not_allowed", message: "Revision limit reached." },
		});
		expect(getModelResponse).not.toHaveBeenCalled();
	});

	it("should return 409 when the promotion is already sent", async () => {
		const eventId = await createEvent();
		const draft = await generateDraft(eventId);
		await markSent(eventId, draft.id);
		getModelResponse.mockClear();

		const response = await revise(eventId, draft.id);

		expect(response.status).toBe(409);
		expect(getModelResponse).not.toHaveBeenCalled();
	});

	it("should keep the sent promotion when it is sent during the revision", async () => {
		const eventId = await createEvent();
		const draft = await generateDraft(eventId);
		getModelResponse.mockImplementationOnce(async () => {
			await markSent(eventId, draft.id);
			return modelReply(REVISED_DRAFT);
		});

		const response = await revise(eventId, draft.id);

		expect(response.status).toBe(409);
		expect(await readRow(draft.id)).toMatchObject({
			email_subject: DRAFT.emailSubject,
			sent_date: expect.any(String),
		});
	});

	it("should return 404 when the event is unknown", async () => {
		const response = await revise(MISSING_ID, MISSING_ID);

		expect(response.status).toBe(404);
		expect(await response.json()).toMatchObject({
			error: { message: "Event could not be found." },
		});
	});

	it("should return 404 when the promotion belongs to another event", async () => {
		const eventId = await createEvent();
		const otherEventId = await createEvent();
		const draft = await generateDraft(otherEventId);

		const response = await revise(eventId, draft.id);

		expect(response.status).toBe(404);
		expect(await response.json()).toMatchObject({
			error: { message: "Promotion could not be found." },
		});
	});

	it("should return 400 when the revision body is invalid", async () => {
		const response = await send(
			"POST",
			`${promotionsPath(MISSING_ID)}/${MISSING_ID}/revisions`,
			{ ...REVISION, revisionInstruction: "   " },
		);

		expect(response.status).toBe(400);
		expect(await response.json()).toMatchObject({
			error: { code: "validation_error" },
		});
		expect(getModelResponse).not.toHaveBeenCalled();
	});

	it("should return 502 and keep the draft when the revised draft is rejected", async () => {
		const eventId = await createEvent();
		const draft = await generateDraft(eventId);
		vi.spyOn(console, "error").mockImplementation(() => {});
		getModelResponse.mockResolvedValueOnce({ modelOutput: "{}" });

		const response = await revise(eventId, draft.id);

		expect(response.status).toBe(502);
		expect(await readRow(draft.id)).toMatchObject({
			email_subject: DRAFT.emailSubject,
			revision_instruction: null,
		});
	});
});

describe("POST /api/events/:eventId/promotions/:promotionId/send", () => {
	it("should stamp the current time when a draft is sent", async () => {
		const eventId = await createEvent();
		const draft = await generateDraft(eventId);
		const before = Date.now();

		const sent = await readPromotion(await markSent(eventId, draft.id));

		const sentTime = Date.parse(sent.sentDate ?? "");
		expect(sent).toMatchObject({ ...DRAFT, id: draft.id });
		expect(sentTime).toBeGreaterThanOrEqual(before);
		expect(sentTime).toBeLessThanOrEqual(Date.now());
	});

	it("should return 409 when the promotion is already sent", async () => {
		const eventId = await createEvent();
		const draft = await generateDraft(eventId);
		await markSent(eventId, draft.id);

		const response = await markSent(eventId, draft.id);

		expect(response.status).toBe(409);
	});

	it("should return 404 when the promotion is unknown", async () => {
		const eventId = await createEvent();

		const response = await markSent(eventId, MISSING_ID);

		expect(response.status).toBe(404);
	});

	it("should return 404 when the event is unknown", async () => {
		const response = await markSent(MISSING_ID, MISSING_ID);

		expect(response.status).toBe(404);
	});

	it("should return 409 when the event is unpublished", async () => {
		const eventId = await createDraftEvent();

		const response = await markSent(eventId, MISSING_ID);

		expect(response.status).toBe(409);
		expect(await response.json()).toMatchObject({
			error: { message: "Publish the event before promoting it" },
		});
	});

	it("should return 400 when the client supplies a sentDate", async () => {
		const response = await send(
			"POST",
			`${promotionsPath(MISSING_ID)}/${MISSING_ID}/send`,
			{ sentDate: "2026-12-20T14:30:00.000Z" },
		);

		expect(response.status).toBe(400);
	});
});
