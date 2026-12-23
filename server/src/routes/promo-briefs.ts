import { Hono } from "hono";
import { HTTPException } from "hono/http-exception";
import { z } from "zod";
import { apiError } from "../lib/errors.js";
import { validate } from "../lib/validate.js";
import { requireOrganizer } from "../middleware/auth.js";
import { toPromoBrief, toRow } from "../promo/mapping.js";
import { CreatePromoBriefSchema } from "../promo/schemas.js";

// Mounted at /api/events/:eventId/promo-brief in app.ts.
// requireOrganizer / validate / apiError come from PR #98.
export const promoBriefRoute = new Hono()
	.get("/", requireOrganizer, async (c) => {
		const eventId = z.uuid().safeParse(c.req.param("eventId"));
		if (!eventId.success) {
			return apiError(c, 404, "not_found", "Event not found");
		}

		const { data: event, error: eventError } = await c.var.db
			.from("events")
			.select("id")
			.eq("id", eventId.data)
			.maybeSingle();

		if (eventError) throw new Error(`Reading event: ${eventError.message}`);
		if (!event) return apiError(c, 404, "not_found", "Event not found");

		const { data, error } = await c.var.db
			.from("promo_briefs")
			.select("*")
			.eq("event_id", eventId.data)
			.maybeSingle();

		if (error) throw new Error(`Reading promo brief: ${error.message}`);
		if (!data) return apiError(c, 404, "not_found", "Promo brief not found");

		return c.json(toPromoBrief(data), 200);
	})

	.put(
		"/",
		requireOrganizer,
		validate("json", CreatePromoBriefSchema),
		async (c) => {
			const eventId = z.uuid().safeParse(c.req.param("eventId"));

			if (!eventId.success) {
				return apiError(c, 404, "not_found", "Event not found");
			}

			const { data: event, error: eventError } = await c.var.db
				.from("events")
				.select("id, status")
				.eq("id", eventId.data)
				.maybeSingle();

			if (eventError) throw new Error(`Reading event: ${eventError.message}`);
			if (!event) return apiError(c, 404, "not_found", "Event not found");
			if (event.status !== "upcoming") {
				return apiError(
					c,
					409,
					"conflict",
					"Publish the event before promoting it",
				);
			}

			const row = toRow(c.req.valid("json"), eventId.data);

			const { data, error } = await c.var.db
				.from("promo_briefs")
				.upsert(row, { onConflict: "event_id" })
				.select()
				.single();

			if (error) throw new Error(`Saving promo brief: ${error.message}`);
			return c.json(toPromoBrief(data), 200);
		},
	);

promoBriefRoute.onError((err, c) => {
	if (err instanceof HTTPException && err.status === 400) {
		return apiError(c, 400, "validation_error", "Invalid request body");
	}
	console.error(err);
	return c.json(
		{ error: { code: "internal_error", message: "Something went wrong" } },
		500,
	);
});
