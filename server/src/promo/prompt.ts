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

type FormattedLocalDateTime = {
	date: string;
	time: string;
};

export function formatLocalDateTime(
	iso: string,
	timeZone: string,
): FormattedLocalDateTime | null {
	if (Number.isNaN(Date.parse(iso))) return null;
	try {
		const when = new Date(iso);
		return {
			date: new Intl.DateTimeFormat("en-GB", {
				dateStyle: "full",
				timeZone,
			}).format(when),
			time: new Intl.DateTimeFormat("en-GB", {
				timeStyle: "short",
				timeZone,
			}).format(when),
		};
	} catch {
		return null;
	}
}

function descriptionLine(description: string | null): string {
	const text = description?.trim() ?? "";
	if (text.length === 0) return "";
	return `\nDescription: ${text}`;
}

function formattedEventInformation(
	input: EventPromotionDetails,
	start: FormattedLocalDateTime,
	end: FormattedLocalDateTime,
): string {
	return `
	Name: ${input.name}
	Start date: ${start.date}
	Start time: ${start.time}
	End date: ${end.date}
	End time: ${end.time}
	Timezone: ${input.timezone}
	Location: ${input.location}${descriptionLine(input.description)}
	Registration link: ${input.registrationLink}`;
}

function defaultEventInformation(input: EventPromotionDetails): string {
	return `
	Name: ${input.name}
	Start timestamp: ${input.startsAt}
	End timestamp: ${input.endsAt}
	Timezone: ${input.timezone}
	Location: ${input.location}${descriptionLine(input.description)}
	Registration link: ${input.registrationLink}
	`;
}

function eventDetailsBlock(event: EventPromotionDetails): string {
	const start = formatLocalDateTime(event.startsAt, event.timezone);
	const end = formatLocalDateTime(event.endsAt, event.timezone);
	return start && end
		? formattedEventInformation(event, start, end)
		: defaultEventInformation(event);
}

/**
 * Interpolates promo preferences and confirmed event details into the user
 * template. Required details must already be present; this does not fill gaps.
 */
export function buildUserPrompt(event: EventPromotionDetails): string {
	const { preferences } = event;
	const eventInformation = eventDetailsBlock(event);

	return `Write the promotion for this event.

					Promotion preferences:
					Audience: ${preferences.audience}
					Purpose: ${preferences.purpose}
					Tone: ${preferences.tone}
					Call to action: ${preferences.callToAction}

					Event details. Use the start date, start time, end date, end time, timezone, location, and registration link exactly as written below:

					${eventInformation}

					Return only a JSON object with exactly these keys and string values:
					{"emailSubject":"...","emailBody":"...","socialCaption":"..."}
					Do not wrap the JSON in markdown fences. Do not add any other text.`;
}

/**
 * Interpolates promo preferences, confirmed event details, the current draft,
 * and the organiser revision instruction into the revision user template.
 */
export function buildRevisionUserPrompt(
	event: EventPromotionDetails,
	draft: PromoDraftOutput,
	revisionInstruction: string,
): string {
	const { preferences } = event;

	return `Revise the promotion for this event.

					Promotion preferences:
					Audience: ${preferences.audience}
					Purpose: ${preferences.purpose}
					Tone: ${preferences.tone}
					Call to action: ${preferences.callToAction}

					Event details. Use the start date, start time, end date, end time, timezone, location, and registration link exactly as written below:

					${eventDetailsBlock(event)}

					Current draft:
					${JSON.stringify(draft)}

					Organiser revision instruction:
					${revisionInstruction}

					Return only a JSON object with exactly these keys and string values:
					{"emailSubject":"...","emailBody":"...","socialCaption":"..."}
					Do not wrap the JSON in markdown fences. Do not add any other text.`;
}
