import { Hono } from "hono";
import { z } from "zod";
import { loadEventFigures } from "../figures/load.js";
import { apiError } from "../lib/errors.js";
import { requireOrganizer } from "../middleware/auth.js";

// Mounted under /api/events/:eventId/figures in app.ts.
export const figuresRoute = new Hono().get("/", requireOrganizer, async (c) => {
	const id = z.uuid().safeParse(c.req.param("eventId"));
	if (!id.success) return apiError(c, 404, "not_found", "Event not found");

	const { data, error } = await c.var.db
		.from("events")
		.select("id, target_attendance, revenue")
		.eq("id", id.data)
		.maybeSingle();
	if (error) throw new Error(`Reading event: ${error.message}`);
	// Row-level security also hides other Organizers' events.
	if (!data) return apiError(c, 404, "not_found", "Event not found");
	return c.json(await loadEventFigures(c.var.db, data), 200);
});
