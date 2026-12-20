import type { Tables, TablesInsert } from "@event-planner/db-types";
import type { CreatePromoBrief } from "./schemas.js";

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
