import type { Database, Tables } from "@event-planner/db-types";
import type { SupabaseClient } from "@supabase/supabase-js";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_PROMO_PREFERENCES } from "./schemas.js";

const { getModelResponse } = vi.hoisted(() => ({
	getModelResponse: vi.fn(),
}));

vi.mock("../ai/client.js", () => ({
	getModelResponse,
}));

import { getModelResponse as mockedGetModelResponse } from "../ai/client.js";
import {
	EventNotPublishedError,
	generatePromoDraft,
	generatePromoDraftForEvent,
	PromoDetailsMissingError,
} from "./generate.js";
import { getEventPromotionDetails } from "./mapping.js";
import {
	buildRevisionUserPrompt,
	buildUserPrompt,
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
};

const DRAFT_WITHOUT_LINK = {
	emailSubject: `Join Spring Meetup on ${START.date}`,
	emailBody: `Come to Community Hall on ${START.date} from ${START.time} to ${END.time}.`,
	socialCaption: `Spring Meetup ${END.date} ${START.time} ${END.time} at Community Hall.`,
};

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

function mockDb(options: {
	event: Tables<"events"> | null;
	brief?: Tables<"promo_briefs"> | null;
}): SupabaseClient<Database> {
	const from = vi.fn((table: string) => {
		const maybeSingle = vi
			.fn()
			.mockResolvedValue(
				table === "events"
					? { data: options.event, error: null }
					: { data: options.brief ?? null, error: null },
			);
		return {
			select: vi.fn().mockReturnValue({
				eq: vi.fn().mockReturnValue({ maybeSingle }),
			}),
		};
	});
	return { from } as unknown as SupabaseClient<Database>;
}

function generationInput() {
	return getEventPromotionDetails(event(), brief());
}

afterEach(() => {
	getModelResponse.mockReset();
});

describe("generatePromoDraft", () => {
	it("calls getModelResponse with the built user prompt and promo system prompt", async () => {
		const input = generationInput();
		getModelResponse.mockResolvedValueOnce({
			modelOutput: VALID_JSON,
			incompleteDetails: null,
		});

		await generatePromoDraft(input);

		expect(mockedGetModelResponse).toHaveBeenCalledTimes(1);
		expect(mockedGetModelResponse).toHaveBeenCalledWith({
			userInput: buildUserPrompt(input),
			systemPrompt: PROMO_DRAFT_SYSTEM_PROMPT,
		});
	});

	it("parses valid JSON into the three draft fields", async () => {
		getModelResponse.mockResolvedValueOnce({
			modelOutput: VALID_JSON,
			incompleteDetails: null,
		});

		await expect(generatePromoDraft(generationInput())).resolves.toEqual(
			VALID_DRAFT,
		);
	});

	it("turns escaped newline sequences in draft fields into line breaks", async () => {
		getModelResponse.mockResolvedValueOnce({
			modelOutput: JSON.stringify({
				...VALID_DRAFT,
				emailBody: `${VALID_DRAFT.emailBody}\\n\\nSee you there.`,
			}),
			incompleteDetails: null,
		});

		await expect(generatePromoDraft(generationInput())).resolves.toMatchObject({
			emailBody: `${VALID_DRAFT.emailBody}\n\nSee you there.`,
		});
	});

	it("parses fenced JSON", async () => {
		getModelResponse.mockResolvedValueOnce({
			modelOutput: `\`\`\`json\n${VALID_JSON}\n\`\`\``,
			incompleteDetails: null,
		});

		await expect(generatePromoDraft(generationInput())).resolves.toEqual(
			VALID_DRAFT,
		);
	});

	it("throws PromoGenerationError for invalid JSON", async () => {
		getModelResponse.mockResolvedValueOnce({
			modelOutput: "not json",
			incompleteDetails: null,
		});

		await expect(generatePromoDraft(generationInput())).rejects.toMatchObject({
			name: "PromoGenerationError",
			reason: "invalid_json",
		});
	});

	it("throws PromoGenerationError when keys are missing", async () => {
		getModelResponse.mockResolvedValueOnce({
			modelOutput: JSON.stringify({ emailSubject: "Hi" }),
			incompleteDetails: null,
		});

		await expect(generatePromoDraft(generationInput())).rejects.toMatchObject({
			name: "PromoGenerationError",
			reason: "schema",
		});
	});

	it("throws PromoGenerationError for empty strings", async () => {
		getModelResponse.mockResolvedValueOnce({
			modelOutput: JSON.stringify({
				emailSubject: "",
				emailBody: "Body",
				socialCaption: "Caption",
			}),
			incompleteDetails: null,
		});

		await expect(generatePromoDraft(generationInput())).rejects.toMatchObject({
			name: "PromoGenerationError",
			reason: "schema",
		});
	});

	it("throws PromoGenerationError when the draft omits the registration link", async () => {
		getModelResponse.mockResolvedValueOnce({
			modelOutput: JSON.stringify(DRAFT_WITHOUT_LINK),
			incompleteDetails: null,
		});

		await expect(generatePromoDraft(generationInput())).rejects.toMatchObject({
			name: "PromoGenerationError",
			reason: "missing_details",
		});
	});

	it("sends the revision prompt when revision args are present", async () => {
		const input = generationInput();
		const revision = {
			draft: VALID_DRAFT,
			revisionInstruction: "Make it shorter",
		};
		getModelResponse.mockResolvedValueOnce({
			modelOutput: VALID_JSON,
			incompleteDetails: null,
		});

		await generatePromoDraft(input, revision);

		expect(mockedGetModelResponse).toHaveBeenCalledTimes(1);
		expect(mockedGetModelResponse).toHaveBeenCalledWith({
			userInput: buildRevisionUserPrompt(
				input,
				revision.draft,
				revision.revisionInstruction,
			),
			systemPrompt: PROMO_REVISION_SYSTEM_PROMPT,
		});
		const userInput = getModelResponse.mock.calls[0]?.[0]?.userInput as string;
		expect(userInput).toContain(revision.revisionInstruction);
		expect(userInput).toContain(JSON.stringify(VALID_DRAFT));
		expect(userInput).toContain("Community Hall");
		expect(userInput).toContain("https://example.com/register");
	});

	it("still rejects a revision draft that omits required event details", async () => {
		getModelResponse.mockResolvedValueOnce({
			modelOutput: JSON.stringify(DRAFT_WITHOUT_LINK),
			incompleteDetails: null,
		});

		await expect(
			generatePromoDraft(generationInput(), {
				draft: VALID_DRAFT,
				revisionInstruction: "Make it shorter",
			}),
		).rejects.toMatchObject({
			name: "PromoGenerationError",
			reason: "missing_details",
		});
	});

	it("accepts a draft that includes location, link, and formatted date and time", async () => {
		getModelResponse.mockResolvedValueOnce({
			modelOutput: VALID_JSON,
			incompleteDetails: null,
		});

		await expect(generatePromoDraft(generationInput())).resolves.toEqual(
			VALID_DRAFT,
		);
	});
});

describe("generatePromoDraftForEvent", () => {
	it("does not call the LLM for a draft", async () => {
		const db = mockDb({
			event: event({ status: "draft" }),
			brief: brief(),
		});

		await expect(
			generatePromoDraftForEvent(db, event().id),
		).rejects.toBeInstanceOf(EventNotPublishedError);
		expect(getModelResponse).not.toHaveBeenCalled();
	});

	it("does not call the LLM when startsAt, endsAt, or registrationLink is missing", async () => {
		const db = mockDb({
			event: event({
				starts_at: null,
				ends_at: null,
				registration_link: null,
			}),
			brief: brief(),
		});

		await expect(
			generatePromoDraftForEvent(db, event().id),
		).rejects.toMatchObject({
			name: "PromoDetailsMissingError",
			missing: ["startsAt", "endsAt", "registrationLink"],
		});
		await expect(
			generatePromoDraftForEvent(db, event().id),
		).rejects.toBeInstanceOf(PromoDetailsMissingError);
		expect(getModelResponse).not.toHaveBeenCalled();
	});

	it("uses default preferences when the brief is null", async () => {
		const db = mockDb({ event: event(), brief: null });
		getModelResponse.mockResolvedValueOnce({
			modelOutput: VALID_JSON,
			incompleteDetails: null,
		});

		const result = await generatePromoDraftForEvent(db, event().id);

		expect(result).toEqual(VALID_DRAFT);
		expect(getModelResponse).toHaveBeenCalledTimes(1);
		const userInput = getModelResponse.mock.calls[0]?.[0]?.userInput as string;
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

	it("does not call the LLM on revision when event details are missing", async () => {
		const db = mockDb({
			event: event({
				starts_at: null,
				ends_at: null,
				registration_link: null,
			}),
			brief: brief(),
		});

		await expect(
			generatePromoDraftForEvent(db, event().id, {
				draft: VALID_DRAFT,
				revisionInstruction: "Make it shorter",
			}),
		).rejects.toBeInstanceOf(PromoDetailsMissingError);
		expect(getModelResponse).not.toHaveBeenCalled();
	});
});
