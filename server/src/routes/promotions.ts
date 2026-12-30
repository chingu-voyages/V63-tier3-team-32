import type { Context } from "hono";
import { Hono } from "hono";
import { HTTPException } from "hono/http-exception";
import { z } from "zod";
import { ModelCallError } from "../ai/errors.js";
import { EventNotFoundError } from "../events/errors.js";
import { apiError } from "../lib/errors.js";
import { validate } from "../lib/validate.js";
import { requireOrganizer } from "../middleware/auth.js";
import {
	listEmailPromotions,
	markPromoSent,
	PromoAlreadySentError,
	PromoDraftNotFoundError,
} from "../promo/email-promotion.js";
import {
	EventNotPublishedError,
	generatePromoDraftForEvent,
	PromoGenerationError,
	RevisionLimitReachedError,
	revisePromoDraftForEvent,
} from "../promo/generate.js";
import { PromoDetailsMissingError } from "../promo/mapping.js";
import {
	GeneratePromoDraftRequestSchema,
	RevisePromoDraftRequestSchema,
	SendPromoRequestSchema,
} from "../promo/schemas.js";

const EVENT_NOT_FOUND = "Event could not be found.";
const PROMOTION_NOT_FOUND = "Promotion could not be found.";

function promotionError(c: Context, error: unknown) {
	if (error instanceof EventNotFoundError) {
		return apiError(c, 404, "not_found", EVENT_NOT_FOUND);
	}
	if (error instanceof PromoDraftNotFoundError) {
		return apiError(c, 404, "not_found", PROMOTION_NOT_FOUND);
	}
	if (error instanceof PromoAlreadySentError) {
		return apiError(
			c,
			409,
			"conflict",
			"This promotion has already been marked sent. Create a new promotion.",
		);
	}
	if (error instanceof EventNotPublishedError) {
		return apiError(c, 409, "conflict", error.message);
	}
	if (error instanceof RevisionLimitReachedError) {
		return apiError(c, 405, "not_allowed", error.message);
	}
	if (error instanceof PromoDetailsMissingError) {
		const fields = Object.fromEntries(
			error.missing.map((field) => [field, "Field is required."]),
		);
		return apiError(
			c,
			409,
			"conflict",
			"Add the missing event details before generating",
			fields,
		);
	}
	if (error instanceof PromoGenerationError) {
		console.error(
			"promo generate: draft rejected",
			error.reason,
			error.message,
			error.cause,
		);
		return apiError(c, 502, "draft_could_not_be_created", error.message);
	}
	if (error instanceof ModelCallError) {
		console.error(
			"Error occured creating promotion draft: model call failed",
			error.code,
			error.message,
			error.cause,
		);
		return apiError(c, 502, "draft_could_not_be_created", error.message);
	}
	throw error;
}

// Mounted at /api/events/:eventId/promotions in app.ts.
// Routes are chained so Hono can infer their types for the web client.
export const promotionsRoute = new Hono()
	.get("/", requireOrganizer, async (c) => {
		const eventId = z.uuid().safeParse(c.req.param("eventId"));

		if (!eventId.success) {
			return apiError(c, 404, "not_found", EVENT_NOT_FOUND);
		}

		try {
			const promotions = await listEmailPromotions({
				db: c.var.db,
				eventId: eventId.data,
			});
			return c.json(promotions, 200);
		} catch (error) {
			return promotionError(c, error);
		}
	})
	.post(
		"/",
		requireOrganizer,
		validate("json", GeneratePromoDraftRequestSchema),
		async (c) => {
			const eventId = z.uuid().safeParse(c.req.param("eventId"));
			if (!eventId.success) {
				return apiError(c, 404, "not_found", EVENT_NOT_FOUND);
			}

			try {
				const promotion = await generatePromoDraftForEvent({
					db: c.var.db,
					eventId: eventId.data,
				});
				return c.json(promotion, 200);
			} catch (error) {
				return promotionError(c, error);
			}
		},
	)
	.post(
		"/:promotionId/revisions",
		requireOrganizer,
		validate("json", RevisePromoDraftRequestSchema),
		async (c) => {
			const eventId = z.uuid().safeParse(c.req.param("eventId"));
			if (!eventId.success) {
				return apiError(c, 404, "not_found", EVENT_NOT_FOUND);
			}
			const promotionId = z.uuid().safeParse(c.req.param("promotionId"));
			if (!promotionId.success) {
				return apiError(c, 404, "not_found", PROMOTION_NOT_FOUND);
			}

			const { revisionInstruction, revisionsRemaining } = c.req.valid("json");
			try {
				const promotion = await revisePromoDraftForEvent({
					db: c.var.db,
					eventId: eventId.data,
					promotionId: promotionId.data,
					revisionInstruction,
					revisionsRemaining,
				});
				return c.json(promotion, 200);
			} catch (error) {
				return promotionError(c, error);
			}
		},
	)
	.post(
		"/:promotionId/send",
		requireOrganizer,
		validate("json", SendPromoRequestSchema),
		async (c) => {
			const eventId = z.uuid().safeParse(c.req.param("eventId"));
			if (!eventId.success) {
				return apiError(c, 404, "not_found", EVENT_NOT_FOUND);
			}
			const promotionId = z.uuid().safeParse(c.req.param("promotionId"));
			if (!promotionId.success) {
				return apiError(c, 404, "not_found", PROMOTION_NOT_FOUND);
			}

			const db = c.var.db;
			try {
				const { data: event, error } = await db
					.from("events")
					.select("status")
					.eq("id", eventId.data)
					.maybeSingle();
				if (error) throw new Error(`Reading event: ${error.message}`);
				if (!event) throw new EventNotFoundError(eventId.data);
				if (event.status !== "upcoming") throw new EventNotPublishedError();

				const promotion = await markPromoSent({
					db,
					eventId: eventId.data,
					promotionId: promotionId.data,
				});
				return c.json(promotion, 200);
			} catch (error) {
				return promotionError(c, error);
			}
		},
	)
	.onError((err, c) => {
		// The validator throws on a body that is not JSON.
		if (err instanceof HTTPException && err.status === 400) {
			return apiError(c, 400, "validation_error", "Invalid request body");
		}
		console.error("promo generate: unexpected error", err);
		return c.json(
			{ error: { code: "internal_error", message: "Something went wrong" } },
			500,
		);
	});
