import { Hono } from "hono";
import { HTTPException } from "hono/http-exception";
import { z } from "zod";
import {
	toEvent,
	toPublishEvent,
	toRow,
	toUpdateEvent,
} from "../events/mapping.js";
import {
	checkComplete,
	checkPublish,
	checkUpdate,
	eventLocked,
	updateTouchesDetails,
} from "../events/rules.js";
import {
	CompleteEventSchema,
	CreateEventSchema,
	ListEventsQuerySchema,
	PublishEventSchema,
	UpdateEventSchema,
} from "../events/schemas.js";
import { apiError } from "../lib/errors.js";
import { validate } from "../lib/validate.js";
import { requireOrganizer } from "../middleware/auth.js";

// Auth is applied per route: a router-wide use() would also cover the nested
// routes mounted under /api/events in app.ts.
// Routes are chained (.get().get()) so Hono can infer their types for the web client.
export const eventsRoute = new Hono()
	// GET /api/events?status=
	.get(
		"/",
		requireOrganizer,
		validate("query", ListEventsQuerySchema),
		async (c) => {
			const { status } = c.req.valid("query");
			let query = c.var.db.from("events").select("*").order("starts_at");
			if (status) query = query.eq("status", status);

			const { data, error } = await query;
			if (error) throw new Error(`Listing events: ${error.message}`);
			return c.json(data.map(toEvent), 200);
		},
	)
	// POST /api/events
	.post(
		"/",
		requireOrganizer,
		validate("json", CreateEventSchema),
		async (c) => {
			const row = toRow(c.req.valid("json"), c.var.organizerId);
			const { data, error } = await c.var.db
				.from("events")
				.insert(row)
				.select()
				.single();
			if (error) throw new Error(`Creating event: ${error.message}`);
			return c.json(toEvent(data), 201);
		},
	)
	// GET /api/events/:id
	.get("/:id", requireOrganizer, async (c) => {
		const id = z.uuid().safeParse(c.req.param("id"));
		if (!id.success) return apiError(c, 404, "not_found", "Event not found");

		const { data, error } = await c.var.db
			.from("events")
			.select("*")
			.eq("id", id.data)
			.maybeSingle();
		if (error) throw new Error(`Reading event: ${error.message}`);
		// Row-level security also hides other Organizers' events.
		if (!data) return apiError(c, 404, "not_found", "Event not found");
		return c.json(toEvent(data), 200);
	})
	// POST /api/events/:id/complete
	.post(
		"/:id/complete",
		requireOrganizer,
		validate("json", CompleteEventSchema),
		async (c) => {
			const id = z.uuid().safeParse(c.req.param("id"));
			if (!id.success) return apiError(c, 404, "not_found", "Event not found");

			const current = await c.var.db
				.from("events")
				.select("*")
				.eq("id", id.data)
				.maybeSingle();
			if (current.error) {
				throw new Error(`Reading event: ${current.error.message}`);
			}
			if (!current.data) {
				return apiError(c, 404, "not_found", "Event not found");
			}

			const problem = checkComplete(current.data, new Date());
			if (problem) return apiError(c, 409, "conflict", problem);

			// The status filter makes a concurrent second completion match no row.
			const { data, error } = await c.var.db
				.from("events")
				.update({ status: "completed", revenue: c.req.valid("json").revenue })
				.eq("id", id.data)
				.eq("status", "upcoming")
				.select()
				.maybeSingle();
			if (error) throw new Error(`Completing event: ${error.message}`);
			if (!data) {
				return apiError(c, 409, "conflict", "The event is already completed");
			}
			return c.json(toEvent(data), 200);
		},
	)
	// POST /api/events/:id/publish
	.post(
		"/:id/publish",
		requireOrganizer,
		validate("json", PublishEventSchema),
		async (c) => {
			const id = z.uuid().safeParse(c.req.param("id"));
			if (!id.success) return apiError(c, 404, "not_found", "Event not found");

			const current = await c.var.db
				.from("events")
				.select("*")
				.eq("id", id.data)
				.maybeSingle();
			if (current.error) {
				throw new Error(`Reading event: ${current.error.message}`);
			}
			if (!current.data) {
				return apiError(c, 404, "not_found", "Event not found");
			}

			const publish = c.req.valid("json");
			const result = checkPublish(current.data, publish);
			if (result && "conflict" in result) {
				return apiError(c, 409, "conflict", result.conflict);
			}
			if (result && "errors" in result) {
				return apiError(
					c,
					400,
					"validation_error",
					"Invalid request",
					result.errors,
				);
			}

			// The status filter makes a concurrent second publish match no row.
			const { data, error } = await c.var.db
				.from("events")
				.update(toPublishEvent(publish))
				.eq("id", id.data)
				.eq("status", "draft")
				.select()
				.maybeSingle();
			if (error) throw new Error(`Publishing event: ${error.message}`);
			if (!data) {
				return apiError(c, 409, "conflict", "The event is already published");
			}
			return c.json(toEvent(data), 200);
		},
	)
	// PATCH /api/events/:id
	.patch(
		"/:id",
		requireOrganizer,
		validate("json", UpdateEventSchema),
		async (c) => {
			const id = z.uuid().safeParse(c.req.param("id"));
			if (!id.success) return apiError(c, 404, "not_found", "Event not found");

			const originalEventDetails = await c.var.db
				.from("events")
				.select("*")
				.eq("id", id.data)
				.maybeSingle();
			if (originalEventDetails.error) {
				throw new Error(`Reading event: ${originalEventDetails.error.message}`);
			}
			if (!originalEventDetails.data) {
				return apiError(c, 404, "not_found", "Event not found");
			}

			const updateInformation = c.req.valid("json");
			const locked = eventLocked(originalEventDetails.data);
			if (locked && updateTouchesDetails(updateInformation)) {
				return apiError(c, 409, "conflict", locked);
			}
			const errors = checkUpdate(originalEventDetails.data, updateInformation);
			if (errors) {
				return apiError(c, 400, "validation_error", "Invalid request", errors);
			}

			const { data, error } = await c.var.db
				.from("events")
				.update(toUpdateEvent(updateInformation))
				.eq("id", id.data)
				.select()
				.single();
			if (error) throw new Error(`Updating event: ${error.message}`);
			return c.json(toEvent(data), 200);
		},
	);

// The validator throws on a body that is not JSON.
eventsRoute.onError((err, c) => {
	if (err instanceof HTTPException && err.status === 400) {
		return apiError(c, 400, "validation_error", "Invalid request body");
	}
	console.error(err);
	return c.json(
		{ error: { code: "internal_error", message: "Something went wrong" } },
		500,
	);
});
