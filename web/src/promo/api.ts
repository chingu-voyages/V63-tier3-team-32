import { client } from "../api";
import { getOrganizerAuthHeaders, isUnauthorized } from "../auth";
import type {
	EventInformation,
	EventPromotionPreferenceForm,
	EventRecord,
	PromoDraft,
	RevisionRequest,
} from "./types";

type ApiError = {
	message: string | null;
	fields: Record<string, string>;
};

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === "object" && value !== null;
}

function readFields(fields: unknown) {
	if (!isRecord(fields)) return {};
	return Object.fromEntries(
		Object.entries(fields).filter(
			(entry): entry is [string, string] => typeof entry[1] === "string",
		),
	);
}

async function readApiError(response: Response): Promise<ApiError> {
	const body: unknown = await response.json().catch(() => null);
	if (!isRecord(body) || !isRecord(body.error)) {
		return { message: null, fields: {} };
	}
	const { message, fields } = body.error;
	return {
		message: typeof message === "string" ? message : null,
		fields: readFields(fields),
	};
}

async function readErrorMessage(response: Response, fallback: string) {
	const { message } = await readApiError(response);
	return message ?? fallback;
}

async function authOptions() {
	return { headers: await getOrganizerAuthHeaders() };
}

function formatInstant(
	iso: string,
	timeZone: string,
	options: Intl.DateTimeFormatOptions,
): string | null {
	if (Number.isNaN(Date.parse(iso))) return null;
	try {
		return new Intl.DateTimeFormat("en-GB", { ...options, timeZone }).format(
			new Date(iso),
		);
	} catch {
		return null;
	}
}

type EventDetailsRecord = Readonly<
	Pick<
		EventRecord,
		| "name"
		| "startsAt"
		| "endsAt"
		| "timezone"
		| "location"
		| "registrationLink"
	>
>;

/** Maps GET /api/events/:id (startsAt + timezone). */
export function toEventInformation(
	record: EventDetailsRecord,
): EventInformation {
	const timeZone = record.timezone || "UTC";
	const { startsAt, endsAt } = record;
	const date = startsAt
		? (formatInstant(startsAt, timeZone, { dateStyle: "full" }) ?? "—")
		: "—";
	const time = startsAt
		? (formatInstant(startsAt, timeZone, { timeStyle: "short" }) ?? "—")
		: "—";
	const endTime = endsAt
		? (formatInstant(endsAt, timeZone, { timeStyle: "short" }) ?? "—")
		: "—";

	return {
		name: record.name,
		date,
		time,
		startsAt,
		endsAt,
		endTime,
		location: record.location ?? "—",
		registrationLink: record.registrationLink,
	};
}

function toPreferences(
	brief: Readonly<EventPromotionPreferenceForm>,
): EventPromotionPreferenceForm {
	return {
		promoDate: brief.promoDate,
		audience: brief.audience,
		purpose: brief.purpose,
		tone: brief.tone,
		callToAction: brief.callToAction,
	};
}

export type FetchEventInformationResult =
	| { status: "loaded"; eventInformation: EventInformation }
	| { status: "not_found" }
	| { status: "unauthorized" }
	| { status: "error"; message: string };

export async function fetchEventInformation(
	eventId: string,
): Promise<FetchEventInformationResult> {
	const response = await client.api.events[":id"].$get(
		{ param: { id: eventId } },
		await authOptions(),
	);

	if (isUnauthorized(response)) return { status: "unauthorized" };
	if (response.status === 404) return { status: "not_found" };
	if (response.status !== 200) {
		return {
			status: "error",
			message: await readErrorMessage(response, "Could not load the event."),
		};
	}

	return {
		status: "loaded",
		eventInformation: toEventInformation(await response.json()),
	};
}

export type FetchPreferencesResult =
	| { status: "loaded"; preferences: EventPromotionPreferenceForm }
	| { status: "none" }
	| { status: "unauthorized" }
	| { status: "error"; message: string };

export async function fetchPreferences(
	eventId: string,
): Promise<FetchPreferencesResult> {
	const response = await client.api.events[":eventId"]["promo-brief"].$get(
		{ param: { eventId } },
		await authOptions(),
	);

	if (isUnauthorized(response)) return { status: "unauthorized" };
	if (response.status === 404) return { status: "none" };
	if (response.status !== 200) {
		return {
			status: "error",
			message: await readErrorMessage(
				response,
				"Could not load the promo brief.",
			),
		};
	}

	return {
		status: "loaded",
		preferences: toPreferences(await response.json()),
	};
}

export type SavePreferencesResult =
	| { status: "saved"; preferences: EventPromotionPreferenceForm }
	| { status: "unauthorized" }
	| { status: "invalid"; message: string; fields: Record<string, string> }
	| { status: "error"; message: string };

export async function savePreferences({
	eventId,
	preferences,
}: Readonly<{
	eventId: string;
	preferences: Readonly<EventPromotionPreferenceForm>;
}>): Promise<SavePreferencesResult> {
	const response = await client.api.events[":eventId"]["promo-brief"].$put(
		{ param: { eventId }, json: preferences },
		await authOptions(),
	);

	if (isUnauthorized(response)) return { status: "unauthorized" };

	if (response.status === 400) {
		const { message, fields } = await readApiError(response);
		return { status: "invalid", message: message ?? "Invalid request", fields };
	}

	if (response.status !== 200) {
		return {
			status: "error",
			message: await readErrorMessage(
				response,
				"Could not save the promo brief.",
			),
		};
	}

	return { status: "saved", preferences: toPreferences(await response.json()) };
}

export type FetchPromotionsResult =
	| { status: "loaded"; promotions: PromoDraft[] }
	| { status: "unauthorized" }
	| { status: "error"; message: string };

export async function fetchPromotions(
	eventId: string,
): Promise<FetchPromotionsResult> {
	const response = await client.api.events[":eventId"].promotions.$get(
		{ param: { eventId } },
		await authOptions(),
	);

	if (isUnauthorized(response)) return { status: "unauthorized" };
	if (response.status !== 200) {
		return {
			status: "error",
			message: await readErrorMessage(
				response,
				"Could not load the promotions.",
			),
		};
	}

	return { status: "loaded", promotions: await response.json() };
}

export type GeneratePromotionResult =
	| { status: "generated"; draft: PromoDraft }
	| { status: "unauthorized" }
	| { status: "missing"; message: string; fields: Record<string, string> }
	| { status: "error"; message: string };

export async function generatePromotion(
	eventId: string,
): Promise<GeneratePromotionResult> {
	const response = await client.api.events[":eventId"].promotions.$post(
		{ param: { eventId }, json: {} },
		await authOptions(),
	);

	if (isUnauthorized(response)) return { status: "unauthorized" };

	if (response.status === 409) {
		const { message, fields } = await readApiError(response);
		return {
			status: "missing",
			message: message ?? "Add the missing event details before generating",
			fields,
		};
	}

	if (response.status !== 200) {
		return {
			status: "error",
			message: await readErrorMessage(
				response,
				"Could not generate the promotion draft. Retry.",
			),
		};
	}

	return { status: "generated", draft: await response.json() };
}

type PromotionTarget = Readonly<{
	eventId: string;
	promotionId: string;
}>;

export type RevisePromotionResult =
	| { status: "revised"; draft: PromoDraft }
	| { status: "unauthorized" }
	| { status: "conflict"; message: string }
	| { status: "not_allowed"; message: string }
	| { status: "error"; message: string };

export async function revisePromotion({
	eventId,
	promotionId,
	revision,
}: PromotionTarget &
	Readonly<{
		revision: Readonly<RevisionRequest>;
	}>): Promise<RevisePromotionResult> {
	const response = await client.api.events[":eventId"].promotions[
		":promotionId"
	].revisions.$post(
		{ param: { eventId, promotionId }, json: revision },
		await authOptions(),
	);

	if (isUnauthorized(response)) return { status: "unauthorized" };

	if (response.status === 405) {
		return {
			status: "not_allowed",
			message: await readErrorMessage(response, "Revision limit reached."),
		};
	}

	if (response.status === 409) {
		return {
			status: "conflict",
			message: await readErrorMessage(
				response,
				"This promotion cannot be revised.",
			),
		};
	}

	if (response.status !== 200) {
		return {
			status: "error",
			message: await readErrorMessage(
				response,
				"Could not revise the promotion draft. Retry.",
			),
		};
	}

	return { status: "revised", draft: await response.json() };
}

export type SendPromotionResult =
	| { status: "sent"; promotion: PromoDraft }
	| { status: "unauthorized" }
	| { status: "conflict"; message: string }
	| { status: "error"; message: string };

export async function sendPromotion({
	eventId,
	promotionId,
}: PromotionTarget): Promise<SendPromotionResult> {
	const response = await client.api.events[":eventId"].promotions[
		":promotionId"
	].send.$post(
		{ param: { eventId, promotionId }, json: {} },
		await authOptions(),
	);

	if (isUnauthorized(response)) return { status: "unauthorized" };

	if (response.status === 409) {
		return {
			status: "conflict",
			message: await readErrorMessage(
				response,
				"This promotion has already been marked sent.",
			),
		};
	}

	if (response.status !== 200) {
		return {
			status: "error",
			message: await readErrorMessage(
				response,
				"Could not mark the promotion as sent.",
			),
		};
	}

	return { status: "sent", promotion: await response.json() };
}
