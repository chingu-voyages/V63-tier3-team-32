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
	isEventModifiable,
	isRevenueUpdate,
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

const EVENT_NOT_FOUND = "Event not found";

function parseEventId(value: string) {
	return z.uuid().safeParse(value);
}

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
			const events = c.var.db.from("events").select("*").order("starts_at");
			const listedEvents = await (status
				? events.eq("status", status)
				: events);
			if (listedEvents.error) {
				throw new Error(`Listing events: ${listedEvents.error.message}`);
			}
			return c.json(listedEvents.data.map(toEvent), 200);
		},
	)
	// POST /api/events
	.post(
		"/",
		requireOrganizer,
		validate("json", CreateEventSchema),
		async (c) => {
			const createdEvent = await c.var.db
				.from("events")
				.insert(toRow(c.req.valid("json"), c.var.organizerId))
				.select()
				.single();
			if (createdEvent.error) {
				throw new Error(`Creating event: ${createdEvent.error.message}`);
			}
			return c.json(toEvent(createdEvent.data), 201);
		},
	)
	// GET /api/events/:id
	.get("/:id", requireOrganizer, async (c) => {
		const eventId = parseEventId(c.req.param("id"));
		if (!eventId.success) {
			return apiError(c, 404, "not_found", EVENT_NOT_FOUND);
		}

		const storedEvent = await c.var.db
			.from("events")
			.select("*")
			.eq("id", eventId.data)
			.maybeSingle();
		if (storedEvent.error) {
			throw new Error(`Reading event: ${storedEvent.error.message}`);
		}
		// Row-level security also hides other Organizers' events.
		if (!storedEvent.data) {
			return apiError(c, 404, "not_found", EVENT_NOT_FOUND);
		}
		return c.json(toEvent(storedEvent.data), 200);
	})
	// POST /api/events/:id/complete
	.post(
		"/:id/complete",
		requireOrganizer,
		validate("json", CompleteEventSchema),
		async (c) => {
			const eventId = parseEventId(c.req.param("id"));
			if (!eventId.success) {
				return apiError(c, 404, "not_found", EVENT_NOT_FOUND);
			}

			const now = new Date();
			const { revenue } = c.req.valid("json");
			const completedEvent = await c.var.db
				.from("events")
				.update({ status: "completed", revenue })
				.eq("id", eventId.data)
				.eq("status", "upcoming")
				.lte("ends_at", now.toISOString())
				.select()
				.maybeSingle();
			if (completedEvent.error) {
				throw new Error(`Completing event: ${completedEvent.error.message}`);
			}
			if (completedEvent.data) {
				return c.json(toEvent(completedEvent.data), 200);
			}

			const storedEvent = await c.var.db
				.from("events")
				.select("status, starts_at, ends_at")
				.eq("id", eventId.data)
				.maybeSingle();
			if (storedEvent.error) {
				throw new Error(`Reading event: ${storedEvent.error.message}`);
			}
			if (!storedEvent.data) {
				return apiError(c, 404, "not_found", EVENT_NOT_FOUND);
			}

			const completeConflict = checkComplete(storedEvent.data, now);
			if (completeConflict) {
				return apiError(c, 409, "conflict", completeConflict);
			}

			// The event has ended on starts_at, and ends_at is empty.
			const completedWithoutEnd = await c.var.db
				.from("events")
				.update({ status: "completed", revenue })
				.eq("id", eventId.data)
				.eq("status", "upcoming")
				.select()
				.maybeSingle();
			if (completedWithoutEnd.error) {
				throw new Error(
					`Completing event: ${completedWithoutEnd.error.message}`,
				);
			}
			if (!completedWithoutEnd.data) {
				return apiError(
					c,
					409,
					"conflict",
					"The event has already been completed",
				);
			}
			return c.json(toEvent(completedWithoutEnd.data), 200);
		},
	)
	// POST /api/events/:id/publish
	.post(
		"/:id/publish",
		requireOrganizer,
		validate("json", PublishEventSchema),
		async (c) => {
			const eventId = parseEventId(c.req.param("id"));
			if (!eventId.success) {
				return apiError(c, 404, "not_found", EVENT_NOT_FOUND);
			}

			const storedEvent = await c.var.db
				.from("events")
				.select("*")
				.eq("id", eventId.data)
				.maybeSingle();
			if (storedEvent.error) {
				throw new Error(`Reading event: ${storedEvent.error.message}`);
			}
			if (!storedEvent.data) {
				return apiError(c, 404, "not_found", EVENT_NOT_FOUND);
			}

			const publish = c.req.valid("json");
			const publishProblem = checkPublish(
				storedEvent.data,
				publish,
				new Date(),
			);
			if (publishProblem?.kind === "conflict") {
				return apiError(c, 409, "conflict", publishProblem.message);
			}
			if (publishProblem?.kind === "invalid") {
				return apiError(
					c,
					400,
					"validation_error",
					"Invalid request",
					publishProblem.errors,
				);
			}

			// The status filter makes a concurrent second publish match no row.
			const publishedEvent = await c.var.db
				.from("events")
				.update(toPublishEvent(publish))
				.eq("id", eventId.data)
				.eq("status", "draft")
				.select()
				.maybeSingle();
			if (publishedEvent.error) {
				throw new Error(`Publishing event: ${publishedEvent.error.message}`);
			}
			if (!publishedEvent.data) {
				return apiError(c, 409, "conflict", "The event is already published");
			}
			return c.json(toEvent(publishedEvent.data), 200);
		},
	)
	// PATCH /api/events/:id
	.patch(
		"/:id",
		requireOrganizer,
		validate("json", UpdateEventSchema),
		async (c) => {
			const eventId = parseEventId(c.req.param("id"));
			if (!eventId.success) {
				return apiError(c, 404, "not_found", EVENT_NOT_FOUND);
			}

			const storedEvent = await c.var.db
				.from("events")
				.select("*")
				.eq("id", eventId.data)
				.maybeSingle();
			if (storedEvent.error) {
				throw new Error(`Reading event: ${storedEvent.error.message}`);
			}
			if (!storedEvent.data) {
				return apiError(c, 404, "not_found", EVENT_NOT_FOUND);
			}

			const update = c.req.valid("json");
			const [canEventBeModified, eventLockedMessage] = isEventModifiable(
				storedEvent.data,
			);
			if (!canEventBeModified && !isRevenueUpdate(update)) {
				return apiError(c, 409, "conflict", eventLockedMessage);
			}

			const errors = checkUpdate(storedEvent.data, update);
			if (errors) {
				return apiError(c, 400, "validation_error", "Invalid request", errors);
			}

			const updatedEvent = await c.var.db
				.from("events")
				.update(toUpdateEvent(update))
				.eq("id", eventId.data)
				.select()
				.single();
			if (updatedEvent.error) {
				throw new Error(`Updating event: ${updatedEvent.error.message}`);
			}
			return c.json(toEvent(updatedEvent.data), 200);
		},
	);

// The validator throws on a body that is not JSON.
eventsRoute.onError((error, c) => {
	if (error instanceof HTTPException && error.status === 400) {
		return apiError(c, 400, "validation_error", "Invalid request body");
	}
	console.error(error);
	return c.json(
		{ error: { code: "internal_error", message: "Something went wrong" } },
		500,
	);
});
