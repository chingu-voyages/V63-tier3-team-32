import type { Tables, TablesInsert } from "@event-planner/db-types";
import { type CreatePromoBrief, DEFAULT_PROMO_PREFERENCES } from "./schemas.js";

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

export type DraftGenerationVerificationResult =
	| { ok: true }
	| { ok: false; missing: ("startsAt" | "endsAt" | "registrationLink")[] };

function isMissing(value: string | null) {
	return value === null || value.trim() === "";
}

export function verifyDraftGenerationInputDetails(
	event: Tables<"events">,
): DraftGenerationVerificationResult {
	const missing: ("startsAt" | "endsAt" | "registrationLink")[] = [];
	if (isMissing(event.starts_at)) missing.push("startsAt");
	if (isMissing(event.ends_at)) missing.push("endsAt");
	if (isMissing(event.registration_link)) missing.push("registrationLink");
	if (missing.length > 0) return { ok: false, missing };
	return { ok: true };
}

export type EventPromotionDetails = {
	preferences: {
		promoDate: string;
		audience: string;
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

export function getEventPromotionDetails(
	event: Tables<"events">,
	brief: Tables<"promo_briefs"> | null,
): EventPromotionDetails {
	const verification = verifyDraftGenerationInputDetails(event);
	if (!verification.ok) {
		throw new Error(
			`Required event details are missing: ${verification.missing.join(", ")}`,
		);
	}

	const startsAt = event.starts_at;
	const endsAt = event.ends_at;
	const registrationLink = event.registration_link;
	if (startsAt === null || endsAt === null || registrationLink === null) {
		throw new Error("Required event details are missing");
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
