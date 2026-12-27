import { client } from "../api";
import { getOrganizerAuthHeaders } from "../auth";
import type {
	EventInformation,
	EventPromotionPreferenceForm,
	PromoDraft,
	RevisionRequest,
} from "./types";

type ApiErrorResponse = {
	error?: { code?: string; message?: string; fields?: Record<string, string> };
};

async function readApiErrorResponse(
	response: Response,
): Promise<ApiErrorResponse> {
	try {
		return (await response.json()) as ApiErrorResponse;
	} catch {
		return {};
	}
}

type EventRecord = {
	name?: string;
	startsAt?: string | null;
	endsAt?: string | null;
	timezone?: string | null;
	location?: string | null;
	registrationLink?: string | null;
};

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

/** Maps GET /api/events/:id (startsAt + timezone). */
export function toEventInformation(record: EventRecord): EventInformation {
	const timeZone = record.timezone || "UTC";
	const startsAt = record.startsAt;
	const endsAt = record.endsAt;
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
		name: record.name ?? "Event",
		date,
		time,
		startsAt: startsAt ?? null,
		endsAt: endsAt ?? null,
		endTime,
		location: record.location ?? "—",
		registrationLink: record.registrationLink ?? null,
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
	const eventResponse = await client.api.events[":id"].$get(
		{ param: { id: eventId } },
		{ headers: await getOrganizerAuthHeaders() },
	);
	const statusCode = eventResponse.status as number;

	if (statusCode === 401) return { status: "unauthorized" };
	if (statusCode === 404) return { status: "not_found" };
	if (!eventResponse.ok) {
		const errorBody = await readApiErrorResponse(eventResponse);
		return {
			status: "error",
			message: errorBody.error?.message ?? "Could not load the event.",
		};
	}

	return {
		status: "loaded",
		eventInformation: toEventInformation(
			(await eventResponse.json()) as EventRecord,
		),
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
	const preferenceResponse = await client.api.events[":eventId"][
		"promo-brief"
	].$get({ param: { eventId } }, { headers: await getOrganizerAuthHeaders() });

	const statusCode = preferenceResponse.status as number;

	if (statusCode === 401) return { status: "unauthorized" };
	if (statusCode === 404) return { status: "none" };

	if (!preferenceResponse.ok) {
		const errorBody = await readApiErrorResponse(preferenceResponse);
		return {
			status: "error",
			message: errorBody.error?.message ?? "Could not load the promo brief.",
		};
	}

	const loadedPreferences =
		(await preferenceResponse.json()) as EventPromotionPreferenceForm;
	return {
		status: "loaded",
		preferences: {
			promoDate: loadedPreferences.promoDate,
			audience: loadedPreferences.audience,
			purpose: loadedPreferences.purpose,
			tone: loadedPreferences.tone,
			callToAction: loadedPreferences.callToAction,
		},
	};
}

export type SavePreferencesResult =
	| { status: "saved"; preferences: EventPromotionPreferenceForm }
	| { status: "unauthorized" }
	| { status: "invalid"; message: string; fields: Record<string, string> }
	| { status: "error"; message: string };

export async function savePreferences(
	eventId: string,
	preferences: EventPromotionPreferenceForm,
): Promise<SavePreferencesResult> {
	const saveResponse = await client.api.events[":eventId"]["promo-brief"].$put(
		{ param: { eventId }, json: preferences },
		{ headers: await getOrganizerAuthHeaders() },
	);

	const statusCode = saveResponse.status as number;

	if (statusCode === 401) return { status: "unauthorized" };

	if (statusCode === 400) {
		const errorBody = await readApiErrorResponse(saveResponse);
		return {
			status: "invalid",
			message: errorBody.error?.message ?? "Invalid request",
			fields: errorBody.error?.fields ?? {},
		};
	}

	if (!saveResponse.ok) {
		const errorBody = await readApiErrorResponse(saveResponse);
		return {
			status: "error",
			message: errorBody.error?.message ?? "Could not save the promo brief.",
		};
	}

	const savedPreferences =
		(await saveResponse.json()) as EventPromotionPreferenceForm;
	return {
		status: "saved",
		preferences: {
			promoDate: savedPreferences.promoDate,
			audience: savedPreferences.audience,
			purpose: savedPreferences.purpose,
			tone: savedPreferences.tone,
			callToAction: savedPreferences.callToAction,
		},
	};
}

export type GeneratePromotionResult =
	| { status: "generated"; draft: PromoDraft }
	| { status: "unauthorized" }
	| { status: "missing"; message: string; fields: Record<string, string> }
	| { status: "error"; message: string };

export async function generatePromotion(
	eventId: string,
): Promise<GeneratePromotionResult> {
	const generateResponse = await client.api.events[":eventId"].promotions.$post(
		{ param: { eventId }, json: {} },
		{ headers: await getOrganizerAuthHeaders() },
	);

	const statusCode = generateResponse.status as number;

	if (statusCode === 401) return { status: "unauthorized" };

	if (statusCode === 409) {
		const errorBody = await readApiErrorResponse(generateResponse);
		return {
			status: "missing",
			message:
				errorBody.error?.message ??
				"Add the missing event details before generating",
			fields: errorBody.error?.fields ?? {},
		};
	}

	if (!generateResponse.ok) {
		const errorBody = await readApiErrorResponse(generateResponse);
		return {
			status: "error",
			message:
				errorBody.error?.message ??
				"Could not generate the promotion draft. Retry.",
		};
	}

	const draft = (await generateResponse.json()) as PromoDraft;
	return {
		status: "generated",
		draft: {
			emailSubject: draft.emailSubject,
			emailBody: draft.emailBody,
			socialCaption: draft.socialCaption,
		},
	};
}

export type RevisePromotionResult =
	| { status: "revised"; draft: PromoDraft }
	| { status: "unauthorized" }
	| { status: "missing"; message: string; fields: Record<string, string> }
	| { status: "not_allowed"; message: string }
	| { status: "error"; message: string };

export async function revisePromotion(
	eventId: string,
	revisionRequest: RevisionRequest,
): Promise<RevisePromotionResult> {
	const reviseResponse = await client.api.events[":eventId"].promotions.$post(
		{
			param: { eventId },
			json: revisionRequest,
		},
		{ headers: await getOrganizerAuthHeaders() },
	);

	const statusCode = reviseResponse.status as number;

	if (statusCode === 401) return { status: "unauthorized" };

	if (statusCode === 405) {
		const errorBody = await readApiErrorResponse(reviseResponse);
		return {
			status: "not_allowed",
			message: errorBody.error?.message ?? "Revision limit reached.",
		};
	}

	if (statusCode === 409) {
		const errorBody = await readApiErrorResponse(reviseResponse);
		return {
			status: "missing",
			message:
				errorBody.error?.message ??
				"Add the missing event details before revising",
			fields: errorBody.error?.fields ?? {},
		};
	}

	if (!reviseResponse.ok) {
		const errorBody = await readApiErrorResponse(reviseResponse);
		return {
			status: "error",
			message:
				errorBody.error?.message ??
				"Could not revise the promotion draft. Retry.",
		};
	}

	const draft = (await reviseResponse.json()) as PromoDraft;
	return {
		status: "revised",
		draft: {
			emailSubject: draft.emailSubject,
			emailBody: draft.emailBody,
			socialCaption: draft.socialCaption,
		},
	};
}
