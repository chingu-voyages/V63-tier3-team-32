import type { Database } from "@event-planner/db-types";
import type { SupabaseClient } from "@supabase/supabase-js";
import { getModelResponse } from "../ai/client.js";
import { EventNotFoundError } from "../events/errors.js";
import type { EmailPromotion } from "./email-promotion.js";
import {
	insertPromoDraft,
	PromoAlreadySentError,
	PromoDraftNotFoundError,
	updatePromoDraft,
} from "./email-promotion.js";
import type { EventPromotionDetails } from "./mapping.js";
import { getEventPromotionDetails } from "./mapping.js";
import type { EventTimes } from "./prompt.js";
import {
	buildRevisionUserPrompt,
	buildUserPrompt,
	formatEventTimes,
	PROMO_DRAFT_SYSTEM_PROMPT,
	PROMO_REVISION_SYSTEM_PROMPT,
} from "./prompt.js";
import type { PromoDraftOutput, RevisePromoDraftRequest } from "./schemas.js";
import { PromoDraftOutputSchema } from "./schemas.js";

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

export class EventNotPublishedError extends Error {
	constructor() {
		super("Publish the event before promoting it");
		this.name = "EventNotPublishedError";
	}
}

export class RevisionLimitReachedError extends Error {
	constructor() {
		super("Revision limit reached.");
		this.name = "RevisionLimitReachedError";
	}
}

function stripMarkdownFences(text: string): string {
	const trimmed = text.trim();
	const fenced = /^```(?:json)?\s*([\s\S]*?)\s*```$/i.exec(trimmed);
	const inner = fenced?.[1];
	return inner === undefined ? trimmed : inner.trim();
}

function parsePromoDraftOutput(modelOutput: string): PromoDraftOutput {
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

function eventTimeStrings(times: EventTimes) {
	switch (times.kind) {
		case "local":
			return [
				times.start.date,
				times.start.time,
				times.end.date,
				times.end.time,
			];
		case "timestamp":
			return [times.startsAt, times.endsAt];
	}
}

/** Rejects drafts that drop or rewrite required event details. */
function assertEventDetails(
	draft: Readonly<PromoDraftOutput>,
	requiredDetails: ReadonlyArray<string>,
) {
	const combined = `${draft.emailSubject}\n${draft.emailBody}\n${draft.socialCaption}`;
	const hasMissingDetails = requiredDetails.some(
		(value) => !combined.includes(value),
	);
	if (hasMissingDetails) {
		throw new PromoGenerationError(
			"missing_details",
			"The model response has missing event details",
		);
	}
}

type DraftRequest =
	| Readonly<{
			kind: "generation";
			event: Readonly<EventPromotionDetails>;
	  }>
	| Readonly<{
			kind: "revision";
			event: Readonly<EventPromotionDetails>;
			draft: Readonly<PromoDraftOutput>;
			revisionInstruction: string;
	  }>;

function buildModelRequest(request: DraftRequest, times: EventTimes) {
	switch (request.kind) {
		case "generation":
			return {
				userInput: buildUserPrompt({ event: request.event, times }),
				systemPrompt: PROMO_DRAFT_SYSTEM_PROMPT,
			};
		case "revision":
			return {
				userInput: buildRevisionUserPrompt({
					event: request.event,
					times,
					draft: request.draft,
					revisionInstruction: request.revisionInstruction,
				}),
				systemPrompt: PROMO_REVISION_SYSTEM_PROMPT,
			};
	}
}

async function requestPromoDraft(request: DraftRequest) {
	const { event } = request;
	const times = formatEventTimes(event);
	const { modelOutput } = await getModelResponse(
		buildModelRequest(request, times),
	);
	const draft = parsePromoDraftOutput(modelOutput);
	assertEventDetails(draft, [
		event.location,
		event.registrationLink,
		...eventTimeStrings(times),
	]);
	return draft;
}

type EventParams = Readonly<{
	db: SupabaseClient<Database>;
	eventId: string;
}>;

type RevisePromoDraftForEventParams = EventParams &
	Readonly<RevisePromoDraftRequest> &
	Readonly<{
		promotionId: string;
	}>;

export async function generatePromoDraftForEvent({
	db,
	eventId,
}: EventParams): Promise<EmailPromotion> {
	const { data: event, error } = await db
		.from("events")
		.select(
			"status, name, starts_at, ends_at, timezone, location, description, registration_link, promo_briefs(id, date, audience, purpose, tone, call_to_action)",
		)
		.eq("id", eventId)
		.maybeSingle();
	if (error) throw new Error(`Reading event: ${error.message}`);
	if (!event) throw new EventNotFoundError(eventId);
	if (event.status !== "upcoming") throw new EventNotPublishedError();

	const draft = await requestPromoDraft({
		kind: "generation",
		event: getEventPromotionDetails(event, event.promo_briefs),
	});
	return insertPromoDraft({
		db,
		eventId,
		promoBriefId: event.promo_briefs?.id ?? null,
		draft,
	});
}

export async function revisePromoDraftForEvent({
	db,
	eventId,
	promotionId,
	revisionInstruction,
	revisionsRemaining,
}: RevisePromoDraftForEventParams): Promise<EmailPromotion> {
	const { data: event, error } = await db
		.from("events")
		.select(
			"status, name, starts_at, ends_at, timezone, location, description, registration_link, promo_briefs(date, audience, purpose, tone, call_to_action), email_promotion(email_subject, email_body, social_caption, sent_date)",
		)
		.eq("id", eventId)
		.eq("email_promotion.id", promotionId)
		.maybeSingle();
	if (error) throw new Error(`Reading event: ${error.message}`);
	if (!event) throw new EventNotFoundError(eventId);
	if (event.status !== "upcoming") throw new EventNotPublishedError();

	const current = event.email_promotion[0];
	if (!current) throw new PromoDraftNotFoundError();
	if (current.sent_date) throw new PromoAlreadySentError();
	if (revisionsRemaining === 0) throw new RevisionLimitReachedError();

	const draft = await requestPromoDraft({
		kind: "revision",
		event: getEventPromotionDetails(event, event.promo_briefs),
		draft: {
			emailSubject: current.email_subject,
			emailBody: current.email_body,
			socialCaption: current.social_caption,
		},
		revisionInstruction,
	});
	return updatePromoDraft({
		db,
		eventId,
		promotionId,
		draft,
		revisionInstruction,
	});
}
