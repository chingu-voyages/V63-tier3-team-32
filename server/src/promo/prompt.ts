import type { EventPromotionDetails } from "./mapping.js";
import type { PromoDraftOutput } from "./schemas.js";

export const PROMO_DRAFT_SYSTEM_PROMPT = `You write promotion emails for events in a JSON formatted response.

Use only the preferences and event details in the user message. Do not extrapolate information like date, time, timezone, location, registration link, speaker, price, venue detail, or any other fact that is not provided.

Return a JSON object and nothing else. Do not wrap the JSON in markdown fences. Do not any text before or after the JSON. The object must have exactly these three keys, each with a non-empty string value:
{"emailSubject":"...","emailBody":"...","socialCaption":"..."}

1. 'emailSubject' is a short email subject line.
2. 'emailBody' is the full email, including the requested call to action.
3. 'socialCaption' is a short social-media post.

Use the start date, start time, end date, end time, timezone, location, and registration link exactly as they appear in the user message. Include the event name. If a description is listed, you may use that wording; if it is omitted, do not invent one. The promotion shoudl target for the requested audience and aligned to the purpose, match the requested tone, and use the requested call to action. The promo date is when the promotion will be sent to the audience; it is not the event date.
`;

export const PROMO_REVISION_SYSTEM_PROMPT = `You revise promotion emails for events in a JSON formatted response.

Use only the preferences, event details, current draft, and organiser revision instruction in the user message. Do not extrapolate information like date, time, timezone, location, registration link, speaker, price, venue detail, or any other detail that is not provided.

Return a JSON object and nothing else. Do not wrap the JSON in markdown fences. Do not add any text before or after the JSON. The object must have exactly these three keys, each with a non-empty string value:
{"emailSubject":"...","emailBody":"...","socialCaption":"..."}

Apply only the organiser revision instruction to the current draft. Keep the start date, start time, end date, end time, timezone, location, and registration link exactly as they appear in the event details. Do not change those event details.
`;

const OUTPUT_INSTRUCTIONS = `Return only a JSON object with exactly these keys and string values:
{"emailSubject":"...","emailBody":"...","socialCaption":"..."}
Do not wrap the JSON in markdown fences. Do not add any other text.`;

type FormattedLocalDateTime = Readonly<{
	date: string;
	time: string;
}>;

export type EventTimes =
	| Readonly<{
			kind: "local";
			start: FormattedLocalDateTime;
			end: FormattedLocalDateTime;
	  }>
	| Readonly<{ kind: "timestamp"; startsAt: string; endsAt: string }>;

type PromptInput = Readonly<{
	event: Readonly<EventPromotionDetails>;
	times: EventTimes;
}>;

type RevisionPromptInput = PromptInput &
	Readonly<{
		draft: Readonly<PromoDraftOutput>;
		revisionInstruction: string;
	}>;

function formatDate(date: Date, timeZone: string) {
	return new Intl.DateTimeFormat("en-GB", {
		dateStyle: "full",
		timeZone,
	}).format(date);
}

export function formatLocalDateTime(
	timestamp: string,
	timeZone: string,
): FormattedLocalDateTime | null {
	const date = new Date(timestamp);
	if (Number.isNaN(date.getTime())) return null;
	try {
		return {
			date: formatDate(date, timeZone),
			time: new Intl.DateTimeFormat("en-GB", {
				timeStyle: "short",
				timeZone,
			}).format(date),
		};
	} catch {
		return null;
	}
}

export function formatEventTimes(
	event: Readonly<
		Pick<EventPromotionDetails, "startsAt" | "endsAt" | "timezone">
	>,
): EventTimes {
	const start = formatLocalDateTime(event.startsAt, event.timezone);
	const end = formatLocalDateTime(event.endsAt, event.timezone);
	if (start && end) return { kind: "local", start, end };
	return { kind: "timestamp", startsAt: event.startsAt, endsAt: event.endsAt };
}

function formatPromoDate(promoDate: string) {
	const date = new Date(`${promoDate}T00:00:00Z`);
	return Number.isNaN(date.getTime()) ? promoDate : formatDate(date, "UTC");
}

function preferencesBlock(
	preferences: Readonly<EventPromotionDetails["preferences"]>,
) {
	return `Promotion preferences:
Promo date: ${formatPromoDate(preferences.promoDate)}
Audience: ${preferences.audience}
Purpose: ${preferences.purpose}
Tone: ${preferences.tone}
Call to action: ${preferences.callToAction}`;
}

function descriptionLine(description: string | null) {
	const text = description?.trim() ?? "";
	if (text.length === 0) return "";
	return `\nDescription: ${text}`;
}

function eventTimesBlock(times: EventTimes) {
	switch (times.kind) {
		case "local":
			return `Start date: ${times.start.date}
Start time: ${times.start.time}
End date: ${times.end.date}
End time: ${times.end.time}`;
		case "timestamp":
			return `Start timestamp: ${times.startsAt}
End timestamp: ${times.endsAt}`;
	}
}

function eventDetailsBlock({ event, times }: PromptInput) {
	return `Event details. Use the start date, start time, end date, end time, timezone, location, and registration link exactly as written below:

Name: ${event.name}
${eventTimesBlock(times)}
Timezone: ${event.timezone}
Location: ${event.location}${descriptionLine(event.description)}
Registration link: ${event.registrationLink}`;
}

/**
 * Interpolates promo preferences and confirmed event details into the user
 * template. Required details must already be present; this does not fill gaps.
 */
export function buildUserPrompt(input: PromptInput): string {
	return `Write the promotion for this event.

${preferencesBlock(input.event.preferences)}

${eventDetailsBlock(input)}

${OUTPUT_INSTRUCTIONS}`;
}

/**
 * Interpolates promo preferences, confirmed event details, the current draft,
 * and the organiser revision instruction into the revision user template.
 */
export function buildRevisionUserPrompt({
	event,
	times,
	draft,
	revisionInstruction,
}: RevisionPromptInput): string {
	return `Revise the promotion for this event.

${preferencesBlock(event.preferences)}

${eventDetailsBlock({ event, times })}

Current draft:
${JSON.stringify(draft)}

Organiser revision instruction:
${revisionInstruction}

${OUTPUT_INSTRUCTIONS}`;
}
