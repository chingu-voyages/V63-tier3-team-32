import { client } from "../api";
import { supabase } from "../supabase";
import type { EventInformation, EventPromotionPreferenceForm } from "./types";

type ApiErrorResponse = {
	error?: { code?: string; message?: string; fields?: Record<string, string> };
};

async function organizerAuthHeaders(): Promise<Record<string, string>> {
	const { data } = await supabase.auth.getSession();
	const accessToken = data.session?.access_token;
	if (!accessToken) return {};
	return { Authorization: `Bearer ${accessToken}` };
}

async function readApiErrorResponse(
	response: Response,
): Promise<ApiErrorResponse> {
	try {
		return (await response.json()) as ApiErrorResponse;
	} catch {
		return {};
	}
}

const missingEventInformation: EventInformation = {
	name: "Event",
	date: "—",
	time: "—",
	location: "—",
	registrationLink: null,
};

export async function fetchEventInformation(
	eventId: string,
): Promise<EventInformation> {
	const eventResponse = await client.api.events[":id"].$get({
		param: { id: eventId },
	});
	if (!eventResponse.ok) return missingEventInformation;

	const loadedEventRecord = (await eventResponse.json()) as {
		name?: string;
		date?: string;
		time?: string;
		location?: string;
		registrationLink?: string | null;
		registration_link?: string | null;
	};

	return {
		name: loadedEventRecord.name ?? "Event",
		date: loadedEventRecord.date ?? "—",
		time: loadedEventRecord.time ?? "—",
		location: loadedEventRecord.location ?? "—",
		registrationLink:
			loadedEventRecord.registrationLink ??
			loadedEventRecord.registration_link ??
			null,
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
	].$get({ param: { eventId } }, { headers: await organizerAuthHeaders() });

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
		{ headers: await organizerAuthHeaders() },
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
