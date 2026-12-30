import type { Enums, Tables, TablesInsert } from "@event-planner/db-types";
import type { CreatePromoBrief } from "./schemas.js";
import { DEFAULT_PROMO_PREFERENCES } from "./schemas.js";

export function toRow(
	promo: CreatePromoBrief,
	eventId: string,
): TablesInsert<"promo_briefs"> {
	return {
		event_id: eventId,
		date: promo.promoDate,
		audience: promo.audience,
		purpose: promo.purpose,
		tone: promo.tone,
		call_to_action: promo.callToAction,
	};
}

export function toPromoBrief(row: Tables<"promo_briefs">) {
	return {
		id: row.id,
		eventId: row.event_id,
		promoDate: row.date,
		audience: row.audience,
		purpose: row.purpose,
		tone: row.tone,
		callToAction: row.call_to_action,
		createdAt: row.created_at,
		updatedAt: row.updated_at,
	};
}

type RequiredEventDetail = "startsAt" | "endsAt" | "registrationLink";

export class PromoDetailsMissingError extends Error {
	readonly missing: RequiredEventDetail[];

	constructor(missing: RequiredEventDetail[]) {
		super(`Promo details incomplete: ${missing.join(", ")}`);
		this.name = "PromoDetailsMissingError";
		this.missing = missing;
	}
}

function present(value: string | null) {
	return value?.trim() ? value : null;
}

export type EventPromotionDetails = {
	preferences: {
		promoDate: string;
		audience: Enums<"audience">;
		purpose: string;
		tone: string;
		callToAction: string;
	};
	name: string;
	startsAt: string;
	endsAt: string;
	timezone: string;
	location: string;
	description: string | null;
	registrationLink: string;
};

function utcToday() {
	return new Date().toISOString().slice(0, 10);
}

type PromoBriefPreferences = Pick<
	Tables<"promo_briefs">,
	"date" | "audience" | "purpose" | "tone" | "call_to_action"
>;

type EventPromotionColumns = Pick<
	Tables<"events">,
	| "name"
	| "starts_at"
	| "ends_at"
	| "timezone"
	| "location"
	| "description"
	| "registration_link"
>;

export function getEventPromotionDetails(
	event: Readonly<EventPromotionColumns>,
	brief: Readonly<PromoBriefPreferences> | null,
): EventPromotionDetails {
	const startsAt = present(event.starts_at);
	const endsAt = present(event.ends_at);
	const registrationLink = present(event.registration_link);
	if (!startsAt || !endsAt || !registrationLink) {
		const missing: RequiredEventDetail[] = [];
		if (!startsAt) missing.push("startsAt");
		if (!endsAt) missing.push("endsAt");
		if (!registrationLink) missing.push("registrationLink");
		throw new PromoDetailsMissingError(missing);
	}

	const preferences = brief
		? {
				promoDate: brief.date,
				audience: brief.audience,
				purpose: brief.purpose,
				tone: brief.tone,
				callToAction: brief.call_to_action,
			}
		: {
				...DEFAULT_PROMO_PREFERENCES,
				promoDate: utcToday(),
			};

	return {
		preferences,
		name: event.name,
		startsAt,
		endsAt,
		timezone: event.timezone,
		location: event.location ?? "",
		description: event.description,
		registrationLink,
	};
}
