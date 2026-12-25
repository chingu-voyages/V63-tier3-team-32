import { Hono } from "hono";
import { HTTPException } from "hono/http-exception";
import { z } from "zod";
import { ModelCallError } from "../ai/errors.js";
import { apiError } from "../lib/errors.js";
import { validate } from "../lib/validate.js";
import { requireOrganizer } from "../middleware/auth.js";
import {
	EventNotPublishedError,
	generatePromoDraftForEvent,
	PromoDetailsMissingError,
	PromoEventNotFoundError,
	PromoGenerationError,
} from "../promo/generate.js";
import {
	type PostPromoDraftRequest,
	PostPromoDraftRequestSchema,
	type RevisePromoDraftRequest,
} from "../promo/schemas.js";

function isRevisionRequest(
	body: PostPromoDraftRequest,
): body is RevisePromoDraftRequest {
	return "draft" in body;
}

// Mounted at /api/events/:eventId/promotions in app.ts.
// Routes are chained so Hono can infer their types for the web client.
export const promotionsRoute = new Hono()
	.post(
		"/",
		requireOrganizer,
		validate("json", PostPromoDraftRequestSchema),
		async (c) => {
			const eventId = z.uuid().safeParse(c.req.param("eventId"));
			if (!eventId.success) {
				return apiError(c, 404, "not_found", "Event could not be found.");
			}

			try {
				const body = c.req.valid("json");
				const revision = isRevisionRequest(body) ? body : undefined;
				if (revision && !(revision.revisionsRemaining > 0)) {
					return apiError(c, 405, "not_allowed", "Revision limit reached.");
				}

				const draft = revision
					? await generatePromoDraftForEvent(c.var.db, eventId.data, {
							draft: revision.draft,
							revisionInstruction: revision.revisionInstruction,
						})
					: await generatePromoDraftForEvent(c.var.db, eventId.data);

				return c.json(draft, 200);
			} catch (error) {
				if (error instanceof PromoEventNotFoundError) {
					return apiError(c, 404, "not_found", "Event could not be found.");
				}
				if (error instanceof EventNotPublishedError) {
					return apiError(c, 409, "conflict", error.message);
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
					return apiError(c, 502, "draft_generation_failed", error.message);
				}
				if (error instanceof ModelCallError) {
					console.error(
						"promo generate: model call failed",
						error.code,
						error.message,
						error.cause,
					);
					return apiError(c, 502, "draft_generation_failed", error.message);
				}
				throw error;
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
