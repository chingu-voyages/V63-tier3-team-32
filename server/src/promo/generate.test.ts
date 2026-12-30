import type { Database, Tables } from "@event-planner/db-types";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createClient } from "@supabase/supabase-js";
import { afterEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import type { ModelRequest, ModelResponse } from "../ai/client.js";
import type { PromoDraftOutput } from "./schemas.js";
import { DEFAULT_PROMO_PREFERENCES } from "./schemas.js";

const { getModelResponse } = vi.hoisted(() => ({
	getModelResponse: vi.fn<(request: ModelRequest) => Promise<ModelResponse>>(),
}));

vi.mock("../ai/client.js", () => ({
	getModelResponse,
}));

import { EventNotFoundError } from "../events/errors.js";
import {
	PromoAlreadySentError,
	PromoDraftNotFoundError,
} from "./email-promotion.js";
import {
	EventNotPublishedError,
	generatePromoDraftForEvent,
	RevisionLimitReachedError,
	revisePromoDraftForEvent,
} from "./generate.js";
import {
	getEventPromotionDetails,
	PromoDetailsMissingError,
} from "./mapping.js";
import {
	buildRevisionUserPrompt,
	buildUserPrompt,
	formatEventTimes,
	formatLocalDateTime,
	PROMO_DRAFT_SYSTEM_PROMPT,
	PROMO_REVISION_SYSTEM_PROMPT,
} from "./prompt.js";

const START = formatLocalDateTime("2026-04-10T18:00:00+00:00", "Europe/London");
const END = formatLocalDateTime("2026-04-10T20:00:00+00:00", "Europe/London");

if (!START || !END) {
	throw new Error("Fixture dates must localize");
}

const VALID_DRAFT = {
	emailSubject: `Join Spring Meetup on ${START.date}`,
	emailBody: `Come to Community Hall on ${START.date} from ${START.time} to ${END.time}. Register at https://example.com/register.`,
	socialCaption: `Spring Meetup ${END.date} ${START.time} ${END.time} at Community Hall. https://example.com/register`,
} as const satisfies PromoDraftOutput;

const DRAFT_WITHOUT_LINK = {
	emailSubject: `Join Spring Meetup on ${START.date}`,
	emailBody: `Come to Community Hall on ${START.date} from ${START.time} to ${END.time}.`,
	socialCaption: `Spring Meetup ${END.date} ${START.time} ${END.time} at Community Hall.`,
} as const satisfies PromoDraftOutput;

const VALID_JSON = JSON.stringify(VALID_DRAFT);

function event(overrides: Partial<Tables<"events">> = {}): Tables<"events"> {
	return {
		id: "11111111-1111-1111-1111-111111111111",
		organizer_id: "22222222-2222-2222-2222-222222222222",
		name: "Spring Meetup",
		starts_at: "2026-04-10T18:00:00+00:00",
		ends_at: "2026-04-10T20:00:00+00:00",
		timezone: "Europe/London",
		location: "Community Hall",
		description: null,
		category: "others",
		format: "in_person",
		target_attendance: 10,
		ticket_price: 0,
		registration_link: "https://example.com/register",
		status: "upcoming",
		revenue: null,
		created_at: "2026-03-01T00:00:00+00:00",
		updated_at: "2026-03-01T00:00:00+00:00",
		...overrides,
	};
}

function brief(
	overrides: Partial<Tables<"promo_briefs">> = {},
): Tables<"promo_briefs"> {
	return {
		id: "33333333-3333-3333-3333-333333333333",
		event_id: "11111111-1111-1111-1111-111111111111",
		date: "2026-04-01",
		audience: "Working Professionals",
		purpose: "Event Updates & Announcements",
		tone: "Professional & Polite",
		call_to_action: "Save your seat",
		created_at: "2026-03-02T00:00:00+00:00",
		updated_at: "2026-03-02T00:00:00+00:00",
		...overrides,
	};
}

function promotion(
	overrides: Partial<Tables<"email_promotion">> = {},
): Tables<"email_promotion"> {
	return {
		id: "44444444-4444-4444-8444-444444444444",
		event_id: "11111111-1111-1111-1111-111111111111",
		promo_brief_id: null,
		sent_date: null,
		email_subject: VALID_DRAFT.emailSubject,
		email_body: VALID_DRAFT.emailBody,
		social_caption: VALID_DRAFT.socialCaption,
		revision_instruction: null,
		created_at: "2026-03-03T00:00:00+00:00",
		updated_at: "2026-03-03T00:00:00+00:00",
		...overrides,
	};
}

type MockDatabaseRows = Readonly<{
	event: Tables<"events"> | null;
	brief?: Tables<"promo_briefs"> | null;
	promotion?: Tables<"email_promotion"> | null;
}>;

const PromotionChangesSchema = z
	.object({
		event_id: z.string(),
		promo_brief_id: z.string().nullable(),
		sent_date: z.string().nullable(),
		email_subject: z.string(),
		email_body: z.string(),
		social_caption: z.string(),
		revision_instruction: z.string().nullable(),
	})
	.partial();

// A real client with a stubbed fetch answers lookups with the given rows
// and echoes saved promotions back.
function mockDb(rows: MockDatabaseRows): SupabaseClient<Database> {
	const fetchRows: typeof fetch = async (input, init) => {
		const request = new Request(input, init);
		if (new URL(request.url).pathname.endsWith("/email_promotion")) {
			const changes = PromotionChangesSchema.parse(await request.json());
			const unsaved = promotion({
				email_subject: "",
				email_body: "",
				social_caption: "",
			});
			const saved = { ...(rows.promotion ?? unsaved), ...changes };
			const isSingle = request.headers
				.get("Accept")
				?.includes("application/vnd.pgrst.object+json");
			return Response.json(isSingle ? saved : [saved]);
		}
		if (!rows.event) return Response.json([]);
		return Response.json([
			{
				...rows.event,
				promo_briefs: rows.brief ?? null,
				email_promotion: rows.promotion ? [rows.promotion] : [],
			},
		]);
	};
	return createClient<Database>("http://localhost", "test-key", {
		global: { fetch: fetchRows },
		auth: { persistSession: false, autoRefreshToken: false },
	});
}

const PROMPT_EVENT = getEventPromotionDetails(event(), brief());
const PROMPT_INPUT = {
	event: PROMPT_EVENT,
	times: formatEventTimes(PROMPT_EVENT),
};

const INCOMPLETE_EVENT = event({
	starts_at: null,
	ends_at: null,
	registration_link: null,
});

const REVISION = {
	eventId: event().id,
	promotionId: promotion().id,
	revisionInstruction: "Make it shorter",
	revisionsRemaining: 3,
} as const;

function replyWith(modelOutput: string) {
	getModelResponse.mockResolvedValueOnce({ modelOutput });
}

function lastUserInput() {
	return getModelResponse.mock.lastCall?.[0].userInput;
}

function generate() {
	const db = mockDb({ event: event(), brief: brief() });
	return generatePromoDraftForEvent({ db, eventId: event().id });
}

function revise() {
	const db = mockDb({ event: event(), brief: brief(), promotion: promotion() });
	return revisePromoDraftForEvent({ db, ...REVISION });
}

afterEach(() => {
	getModelResponse.mockReset();
});

describe("generatePromoDraftForEvent", () => {
	it("should call the model with the promo prompts when generating a draft", async () => {
		replyWith(VALID_JSON);

		await generate();

		expect(getModelResponse).toHaveBeenCalledExactlyOnceWith({
			userInput: buildUserPrompt(PROMPT_INPUT),
			systemPrompt: PROMO_DRAFT_SYSTEM_PROMPT,
		});
	});

	it("should include the formatted promo date when generating a draft", async () => {
		replyWith(VALID_JSON);

		await generate();

		expect(lastUserInput()).toContain("Promo date: Wednesday, 1 April 2026");
	});

	it("should store the three draft fields when the model output is valid JSON", async () => {
		replyWith(VALID_JSON);

		await expect(generate()).resolves.toMatchObject({
			...VALID_DRAFT,
			promoBriefId: brief().id,
		});
	});

	it("should turn escaped newline sequences into line breaks when the draft contains them", async () => {
		replyWith(
			JSON.stringify({
				...VALID_DRAFT,
				emailBody: `${VALID_DRAFT.emailBody}\\n\\nSee you there.`,
			}),
		);

		await expect(generate()).resolves.toMatchObject({
			emailBody: `${VALID_DRAFT.emailBody}\n\nSee you there.`,
		});
	});

	it("should parse the draft when the JSON is fenced", async () => {
		replyWith(`\`\`\`json\n${VALID_JSON}\n\`\`\``);

		await expect(generate()).resolves.toMatchObject(VALID_DRAFT);
	});

	it("should throw PromoGenerationError when the JSON is invalid", async () => {
		replyWith("not json");

		await expect(generate()).rejects.toMatchObject({
			name: "PromoGenerationError",
			reason: "invalid_json",
		});
	});

	it("should throw PromoGenerationError when keys are missing", async () => {
		replyWith(JSON.stringify({ emailSubject: "Hi" }));

		await expect(generate()).rejects.toMatchObject({
			name: "PromoGenerationError",
			reason: "schema",
		});
	});

	it("should throw PromoGenerationError when a draft field is empty", async () => {
		replyWith(
			JSON.stringify({
				emailSubject: "",
				emailBody: "Body",
				socialCaption: "Caption",
			}),
		);

		await expect(generate()).rejects.toMatchObject({
			name: "PromoGenerationError",
			reason: "schema",
		});
	});

	it("should throw PromoGenerationError when the draft omits the registration link", async () => {
		replyWith(JSON.stringify(DRAFT_WITHOUT_LINK));

		await expect(generate()).rejects.toMatchObject({
			name: "PromoGenerationError",
			reason: "missing_details",
		});
	});

	it("should use the raw timestamps when the event times cannot be localized", async () => {
		const unlocalized = event({ timezone: "Not/AZone" });
		const db = mockDb({ event: unlocalized, brief: brief() });
		replyWith(
			JSON.stringify({
				...VALID_DRAFT,
				emailBody: `Community Hall ${unlocalized.starts_at} ${unlocalized.ends_at} https://example.com/register`,
			}),
		);

		await generatePromoDraftForEvent({ db, eventId: unlocalized.id });

		expect(lastUserInput()).toContain(
			`Start timestamp: ${unlocalized.starts_at}`,
		);
	});

	it("should throw EventNotFoundError when the event is missing", async () => {
		const db = mockDb({ event: null });

		await expect(
			generatePromoDraftForEvent({ db, eventId: event().id }),
		).rejects.toBeInstanceOf(EventNotFoundError);
		expect(getModelResponse).not.toHaveBeenCalled();
	});

	it("should throw EventNotPublishedError when the event is a draft", async () => {
		const db = mockDb({ event: event({ status: "draft" }) });

		await expect(
			generatePromoDraftForEvent({ db, eventId: event().id }),
		).rejects.toBeInstanceOf(EventNotPublishedError);
		expect(getModelResponse).not.toHaveBeenCalled();
	});

	it("should not call the model when startsAt, endsAt, or registrationLink is missing", async () => {
		const db = mockDb({ event: INCOMPLETE_EVENT, brief: brief() });

		await expect(
			generatePromoDraftForEvent({ db, eventId: INCOMPLETE_EVENT.id }),
		).rejects.toMatchObject({
			name: "PromoDetailsMissingError",
			missing: ["startsAt", "endsAt", "registrationLink"],
		});
		expect(getModelResponse).not.toHaveBeenCalled();
	});

	it("should use default preferences when the brief is null", async () => {
		const db = mockDb({ event: event(), brief: null });
		replyWith(VALID_JSON);

		const result = await generatePromoDraftForEvent({
			db,
			eventId: event().id,
		});

		expect(result).toMatchObject({ ...VALID_DRAFT, promoBriefId: null });
		const userInput = lastUserInput();
		expect(userInput).toContain(
			`Audience: ${DEFAULT_PROMO_PREFERENCES.audience}`,
		);
		expect(userInput).toContain(
			`Purpose: ${DEFAULT_PROMO_PREFERENCES.purpose}`,
		);
		expect(userInput).toContain(`Tone: ${DEFAULT_PROMO_PREFERENCES.tone}`);
		expect(userInput).toContain(
			`Call to action: ${DEFAULT_PROMO_PREFERENCES.callToAction}`,
		);
	});
});

describe("revisePromoDraftForEvent", () => {
	it("should throw EventNotFoundError when the event is missing", async () => {
		const db = mockDb({ event: null });

		await expect(
			revisePromoDraftForEvent({ db, ...REVISION }),
		).rejects.toBeInstanceOf(EventNotFoundError);
	});

	it("should throw EventNotPublishedError when the event is a draft", async () => {
		const db = mockDb({ event: event({ status: "draft" }) });

		await expect(
			revisePromoDraftForEvent({ db, ...REVISION }),
		).rejects.toBeInstanceOf(EventNotPublishedError);
	});

	it("should throw PromoDraftNotFoundError when the draft is missing", async () => {
		const db = mockDb({ event: event(), promotion: null });

		await expect(
			revisePromoDraftForEvent({ db, ...REVISION, revisionsRemaining: 0 }),
		).rejects.toBeInstanceOf(PromoDraftNotFoundError);
	});

	it("should throw PromoAlreadySentError when the draft was sent", async () => {
		const db = mockDb({
			event: event(),
			promotion: promotion({ sent_date: "2026-03-04T00:00:00+00:00" }),
		});

		await expect(
			revisePromoDraftForEvent({ db, ...REVISION, revisionsRemaining: 0 }),
		).rejects.toBeInstanceOf(PromoAlreadySentError);
	});

	it("should throw RevisionLimitReachedError when no revisions remain", async () => {
		const db = mockDb({ event: event(), promotion: promotion() });

		await expect(
			revisePromoDraftForEvent({ db, ...REVISION, revisionsRemaining: 0 }),
		).rejects.toBeInstanceOf(RevisionLimitReachedError);
		expect(getModelResponse).not.toHaveBeenCalled();
	});

	it("should not call the model when event details are missing", async () => {
		const db = mockDb({
			event: INCOMPLETE_EVENT,
			brief: brief(),
			promotion: promotion(),
		});

		await expect(
			revisePromoDraftForEvent({ db, ...REVISION }),
		).rejects.toBeInstanceOf(PromoDetailsMissingError);
		expect(getModelResponse).not.toHaveBeenCalled();
	});

	it("should send the stored draft to the model when the event is complete", async () => {
		replyWith(VALID_JSON);

		const result = await revise();

		expect(result).toMatchObject({
			...VALID_DRAFT,
			id: REVISION.promotionId,
			revisionInstruction: REVISION.revisionInstruction,
		});
		expect(getModelResponse).toHaveBeenCalledExactlyOnceWith({
			userInput: buildRevisionUserPrompt({
				...PROMPT_INPUT,
				draft: VALID_DRAFT,
				revisionInstruction: REVISION.revisionInstruction,
			}),
			systemPrompt: PROMO_REVISION_SYSTEM_PROMPT,
		});
	});

	it("should include the formatted promo date when revising a draft", async () => {
		replyWith(VALID_JSON);

		await revise();

		expect(lastUserInput()).toContain("Promo date: Wednesday, 1 April 2026");
	});

	it("should reject the revision when it omits required event details", async () => {
		replyWith(JSON.stringify(DRAFT_WITHOUT_LINK));

		await expect(revise()).rejects.toMatchObject({
			name: "PromoGenerationError",
			reason: "missing_details",
		});
	});
});
