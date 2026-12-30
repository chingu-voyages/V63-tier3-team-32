import type { Database, Tables } from "@event-planner/db-types";
import type { SupabaseClient } from "@supabase/supabase-js";
import { EventNotFoundError } from "../events/errors.js";
import type { PromoDraftOutput } from "./schemas.js";

export class PromoDraftNotFoundError extends Error {
	constructor() {
		super("Promotion draft not found");
		this.name = "PromoDraftNotFoundError";
	}
}

export class PromoAlreadySentError extends Error {
	constructor() {
		super("This promotion has already been marked sent");
		this.name = "PromoAlreadySentError";
	}
}

type EventPromotionsParams = Readonly<{
	db: SupabaseClient<Database>;
	eventId: string;
}>;

type PromotionParams = EventPromotionsParams &
	Readonly<{
		promotionId: string;
	}>;

type InsertPromoDraftParams = EventPromotionsParams &
	Readonly<{
		promoBriefId: string | null;
		draft: Readonly<PromoDraftOutput>;
	}>;

type UpdatePromoDraftParams = PromotionParams &
	Readonly<{
		draft: Readonly<PromoDraftOutput>;
		revisionInstruction: string;
	}>;

function toEmailPromotion(row: Readonly<Tables<"email_promotion">>) {
	return {
		id: row.id,
		eventId: row.event_id,
		promoBriefId: row.promo_brief_id,
		sentDate: row.sent_date ? new Date(row.sent_date).toISOString() : null,
		emailSubject: row.email_subject,
		emailBody: row.email_body,
		socialCaption: row.social_caption,
		revisionInstruction: row.revision_instruction,
		createdAt: row.created_at,
		updatedAt: row.updated_at,
	};
}

export type EmailPromotion = ReturnType<typeof toEmailPromotion>;

function toDraftColumns(draft: Readonly<PromoDraftOutput>) {
	return {
		email_subject: draft.emailSubject,
		email_body: draft.emailBody,
		social_caption: draft.socialCaption,
	};
}

export async function listEmailPromotions({
	db,
	eventId,
}: EventPromotionsParams): Promise<EmailPromotion[]> {
	// Reading through the event tells a missing event apart from an empty list.
	const { data: event, error } = await db
		.from("events")
		.select("id, email_promotion(*)")
		.eq("id", eventId)
		.order("created_at", {
			referencedTable: "email_promotion",
			ascending: false,
		})
		.maybeSingle();
	if (error) throw new Error(`Listing promotions: ${error.message}`);
	if (!event) throw new EventNotFoundError(eventId);
	return event.email_promotion.map(toEmailPromotion);
}

export async function insertPromoDraft({
	db,
	eventId,
	promoBriefId,
	draft,
}: InsertPromoDraftParams): Promise<EmailPromotion> {
	const { data, error } = await db
		.from("email_promotion")
		.insert({
			event_id: eventId,
			promo_brief_id: promoBriefId,
			sent_date: null,
			...toDraftColumns(draft),
		})
		.select()
		.single();
	if (error) throw new Error(`Saving promo draft: ${error.message}`);
	return toEmailPromotion(data);
}

async function rejectUnmatchedDraft({
	db,
	eventId,
	promotionId,
}: PromotionParams): Promise<never> {
	const { data, error } = await db
		.from("email_promotion")
		.select("sent_date")
		.eq("id", promotionId)
		.eq("event_id", eventId)
		.maybeSingle();
	if (error) throw new Error(`Reading promo draft: ${error.message}`);
	if (data?.sent_date) throw new PromoAlreadySentError();
	throw new PromoDraftNotFoundError();
}

export async function updatePromoDraft({
	db,
	eventId,
	promotionId,
	draft,
	revisionInstruction,
}: UpdatePromoDraftParams): Promise<EmailPromotion> {
	const { data, error } = await db
		.from("email_promotion")
		.update({
			...toDraftColumns(draft),
			revision_instruction: revisionInstruction,
		})
		.eq("id", promotionId)
		.eq("event_id", eventId)
		.is("sent_date", null)
		.select()
		.maybeSingle();
	if (error) throw new Error(`Updating promo draft: ${error.message}`);
	if (!data) {
		return rejectUnmatchedDraft({ db, eventId, promotionId });
	}
	return toEmailPromotion(data);
}

export async function markPromoSent({
	db,
	eventId,
	promotionId,
}: PromotionParams): Promise<EmailPromotion> {
	const { data, error } = await db
		.from("email_promotion")
		.update({ sent_date: new Date().toISOString() })
		.eq("id", promotionId)
		.eq("event_id", eventId)
		.is("sent_date", null)
		.select()
		.maybeSingle();
	if (error) throw new Error(`Marking promo sent: ${error.message}`);
	if (!data) {
		return rejectUnmatchedDraft({ db, eventId, promotionId });
	}
	return toEmailPromotion(data);
}
