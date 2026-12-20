import type { EventPromotionDetails } from "./mapping.js";

export type PromoDraftPromptInput = EventPromotionDetails;

/** System prompt for promotion copy. Separate from the invite-copy default. */
export const PROMO_DRAFT_SYSTEM_PROMPT = `You write promotion emails for events in a JSON formatted response.

Use only the preferences and confirmed event facts in the user message. Do not invent a date, time, timezone, location, registration link, speaker, price, venue detail, or any other fact that is not listed.

Return one JSON object and nothing else. Do not wrap the JSON in markdown fences. Do not write any commentary before or after the JSON. The object must have exactly these three keys, each with a non-empty string value:
{"emailSubject":"...","emailBody":"...","socialCaption":"..."}

emailSubject is a short email subject line.
emailBody is the full email, including the requested call to action.
socialCaption is a short social-media post.

Copy the confirmed start date, start time, end date, end time, timezone, location, and registration link exactly as they appear in the user message. Include the event name. If a description is listed, you may use that wording; if it is omitted, do not invent one. Write for the requested audience and purpose, match the requested tone, and use the requested call to action. The promo date is when the promotion will be sent to the audience; it is not the event date.`;

type FormattedWhen = {
	date: string;
	time: string;
};

function formatWhen(iso: string, timeZone: string): FormattedWhen | null {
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

function formattedFactsBlock(
	input: PromoDraftPromptInput,
	start: FormattedWhen,
	end: FormattedWhen,
): string {
	return `Confirmed event facts. Copy the start date, start time, end date, end time, timezone, location, and registration link exactly as written below:
Name: ${input.name}
Start date: ${start.date}
Start time: ${start.time}
End date: ${end.date}
End time: ${end.time}
Timezone: ${input.timezone}
Location: ${input.location}${descriptionLine(input.description)}
Registration link: ${input.registrationLink}`;
}

function storedFactsBlock(input: PromoDraftPromptInput): string {
	return `Confirmed event facts. Copy the stored start timestamp, end timestamp, timezone, location, and registration link unchanged. Do not convert or rewrite them:
Name: ${input.name}
Start timestamp: ${input.startsAt}
End timestamp: ${input.endsAt}
Timezone: ${input.timezone}
Location: ${input.location}${descriptionLine(input.description)}
Registration link: ${input.registrationLink}`;
}

/**
 * Interpolates promo preferences and confirmed event facts into the user
 * template. Required facts must already be present; this does not fill gaps.
 */
export function buildPromoDraftUserPrompt(
	input: PromoDraftPromptInput,
): string {
	const { preferences } = input;
	const start = formatWhen(input.startsAt, input.timezone);
	const end = formatWhen(input.endsAt, input.timezone);
	const facts =
		start && end
			? formattedFactsBlock(input, start, end)
			: storedFactsBlock(input);

	return `Write the promotion copy for this confirmed event.

Promotion preferences:
Promo date: ${preferences.promoDate}
Audience: ${preferences.audience}
Purpose: ${preferences.purpose}
Tone: ${preferences.tone}
Call to action: ${preferences.callToAction}

${facts}

Return only a JSON object with exactly these keys and string values:
{"emailSubject":"...","emailBody":"...","socialCaption":"..."}
Do not wrap the JSON in markdown fences. Do not add any other text.`;
}
