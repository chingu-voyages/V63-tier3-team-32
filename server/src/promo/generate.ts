import type { Database } from "@event-planner/db-types";
import type { SupabaseClient } from "@supabase/supabase-js";
import { getModelResponse } from "../ai/client.js";
import {
	type EventPromotionDetails,
	getEventPromotionDetails,
	verifyDraftGenerationInputDetails,
} from "./mapping.js";
import {
	buildRevisionUserPrompt,
	buildUserPrompt,
	formatLocalDateTime,
	PROMO_DRAFT_SYSTEM_PROMPT,
	PROMO_REVISION_SYSTEM_PROMPT,
} from "./prompt.js";
import { type PromoDraftOutput, PromoDraftOutputSchema } from "./schemas.js";

export type PromoDraftRevision = {
	draft: PromoDraftOutput;
	revisionInstruction: string;
};

export type PromoGenerationReason =
	| "invalid_json"
	| "schema"
	| "missing_details";

/** Thrown when model text is not valid JSON, fails schema, or drops event details. */
export class PromoGenerationError extends Error {
	readonly reason: PromoGenerationReason;

	constructor(
		reason: PromoGenerationReason,
		message: string,
		options?: { cause?: unknown },
	) {
		super(message, options);
		this.name = "PromoGenerationError";
		this.reason = reason;
	}
}

export class PromoEventNotFoundError extends Error {
	readonly eventId: string;

	constructor(eventId: string) {
		super(`Event not found: ${eventId}`);
		this.name = "PromoEventNotFoundError";
		this.eventId = eventId;
	}
}

export class PromoDetailsMissingError extends Error {
	readonly missing: ("startsAt" | "endsAt" | "registrationLink")[];

	constructor(missing: ("startsAt" | "endsAt" | "registrationLink")[]) {
		super(`Promo details incomplete: ${missing.join(", ")}`);
		this.name = "PromoDetailsMissingError";
		this.missing = missing;
	}
}

export class EventNotPublishedError extends Error {
	constructor() {
		super("Publish the event before promoting it");
		this.name = "EventNotPublishedError";
	}
}

function stripMarkdownFences(text: string): string {
	const trimmed = text.trim();
	const fenced = /^```(?:json)?\s*([\s\S]*?)\s*```$/i.exec(trimmed);
	const inner = fenced?.[1];
	return inner === undefined ? trimmed : inner.trim();
}

export function parsePromoDraftOutput(modelOutput: string): PromoDraftOutput {
	let parsed: unknown;
	try {
		parsed = JSON.parse(stripMarkdownFences(modelOutput));
	} catch (cause) {
		throw new PromoGenerationError(
			"invalid_json",
			"Model output is not valid JSON",
			{ cause },
		);
	}

	const result = PromoDraftOutputSchema.safeParse(parsed);
	if (!result.success) {
		throw new PromoGenerationError(
			"schema",
			"Model output failed promo draft schema",
			{ cause: result.error },
		);
	}
	return {
		emailSubject: unescapeDraftText(result.data.emailSubject),
		emailBody: unescapeDraftText(result.data.emailBody),
		socialCaption: unescapeDraftText(result.data.socialCaption),
	};
}

function unescapeDraftText(text: string) {
	return text
		.replace(/\\r\\n/g, "\n")
		.replace(/\\n/g, "\n")
		.replace(/\\r/g, "\n");
}

function requiredEventDetailStrings(input: EventPromotionDetails): string[] {
	const start = formatLocalDateTime(input.startsAt, input.timezone);
	const end = formatLocalDateTime(input.endsAt, input.timezone);
	const when =
		start && end
			? [start.date, start.time, end.date, end.time]
			: [input.startsAt, input.endsAt];
	return [input.location, input.registrationLink, ...when];
}

/** Rejects drafts that drop or rewrite required event details. */
export function hasEventDetails(
	draft: PromoDraftOutput,
	input: EventPromotionDetails,
): void {
	const combined = `${draft.emailSubject}\n${draft.emailBody}\n${draft.socialCaption}`;
	const missing = requiredEventDetailStrings(input).filter(
		(value) => !combined.includes(value),
	);
	if (missing.length > 0) {
		throw new PromoGenerationError(
			"missing_details",
			"The model response has missing event details",
		);
	}
}

export async function generatePromoDraft(
	input: EventPromotionDetails,
	revision?: PromoDraftRevision,
): Promise<PromoDraftOutput> {
	const { modelOutput } = await getModelResponse(
		revision
			? {
					userInput: buildRevisionUserPrompt(
						input,
						revision.draft,
						revision.revisionInstruction,
					),
					systemPrompt: PROMO_REVISION_SYSTEM_PROMPT,
				}
			: {
					userInput: buildUserPrompt(input),
					systemPrompt: PROMO_DRAFT_SYSTEM_PROMPT,
				},
	);
	const draft = parsePromoDraftOutput(modelOutput);
	hasEventDetails(draft, input);
	return draft;
}

export async function generatePromoDraftForEvent(
	db: SupabaseClient<Database>,
	eventId: string,
	revision?: PromoDraftRevision,
): Promise<PromoDraftOutput> {
	const { data: event, error: eventError } = await db
		.from("events")
		.select("*")
		.eq("id", eventId)
		.maybeSingle();

	if (eventError) throw new Error(`Reading event: ${eventError.message}`);
	if (!event) throw new PromoEventNotFoundError(eventId);
	if (event.status !== "upcoming") throw new EventNotPublishedError();

	const res = verifyDraftGenerationInputDetails(event);
	if (!res.ok) throw new PromoDetailsMissingError(res.missing);

	const { data: promo_brief_details, error: dbError } = await db
		.from("promo_briefs")
		.select("*")
		.eq("event_id", eventId)
		.maybeSingle();

	if (dbError) {
		throw new Error(`Reading promo brief: ${dbError.message}`);
	}

	return generatePromoDraft(
		getEventPromotionDetails(event, promo_brief_details),
		revision,
	);
}
