import { Hono } from "hono";
import { z } from "zod";
import { ModelCallError } from "../ai/errors.js";
import { apiError } from "../lib/errors.js";
import { requireOrganizer } from "../middleware/auth.js";
import {
	generatePromoDraftForEvent,
	PromoDetailsMissingError,
	PromoEventNotFoundError,
	PromoGenerationError,
} from "../promo/generate.js";

// Mounted at /api/events/:eventId/promotions in app.ts.
export const promotionsRoute = new Hono().post(
	"/",
	requireOrganizer,
	async (c) => {
		const eventId = z.uuid().safeParse(c.req.param("eventId"));
		if (!eventId.success) {
			return apiError(c, 404, "not_found", "Event could not be found.");
		}

		try {
			const draft = await generatePromoDraftForEvent(c.var.db, eventId.data);
			return c.json(draft, 200);
		} catch (error) {
			if (error instanceof PromoEventNotFoundError) {
				return apiError(c, 404, "not_found", "Event could not be found.");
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
			if (
				error instanceof PromoGenerationError ||
				error instanceof ModelCallError
			) {
				return apiError(
					c,
					502,
					"draft_generation_failed",
					"Could not generate the promotion draft. Retry.",
				);
			}
			throw error;
		}
	},
);
