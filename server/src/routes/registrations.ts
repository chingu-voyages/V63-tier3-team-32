import { todayInTimeZone } from "@event-planner/event-rules";
import type { Context } from "hono";
import { Hono } from "hono";
import { HTTPException } from "hono/http-exception";
import { z } from "zod";
import { apiError } from "../lib/errors.js";
import { validate } from "../lib/validate.js";
import type { OrganizerEnv } from "../middleware/auth.js";
import { requireOrganizer } from "../middleware/auth.js";
import {
	generateRegistrationId,
	REGISTRATION_ID_PATTERN,
} from "../registrations/id.js";
import { toChanges, toRegistration, toRow } from "../registrations/mapping.js";
import {
	CreateRegistrationSchema,
	ListRegistrationsQuerySchema,
	UpdateRegistrationSchema,
} from "../registrations/schemas.js";

const UNIQUE_VIOLATION = "23505";
const MAX_ID_ATTEMPTS = 5;

// Escapes the characters that LIKE treats as wildcards.
const likePattern = (text: string) => `%${text.replace(/[\\%_]/g, "\\$&")}%`;

const EVENT_NOT_FOUND = "Event not found";
const REGISTRATION_NOT_FOUND = "Attendee not found";

const alreadyCheckedIn = (c: Context) =>
	apiError(c, 409, "conflict", "Attendee is already checked in");

// Loads the attendee for a check-in route, or answers 404 / 409.
async function findForCheckIn(c: Context<OrganizerEnv>) {
	const eventId = z.uuid().safeParse(c.req.param("eventId"));
	const registrationId = c.req.param("registrationId")?.toUpperCase() ?? "";
	if (!eventId.success || !REGISTRATION_ID_PATTERN.test(registrationId)) {
		return apiError(c, 404, "not_found", REGISTRATION_NOT_FOUND);
	}

	const { data, error } = await c.var.db
		.from("registrations")
		.select("id, checked_in_at, events(status)")
		.eq("event_id", eventId.data)
		.eq("registration_id", registrationId)
		.maybeSingle();
	if (error) throw new Error(`Reading attendee: ${error.message}`);
	if (!data) return apiError(c, 404, "not_found", REGISTRATION_NOT_FOUND);
	if (data.events?.status === "completed") {
		return apiError(c, 409, "conflict", "The event is completed");
	}
	if (data.events?.status !== "upcoming") {
		return apiError(
			c,
			409,
			"conflict",
			"Publish the event before changing attendees",
		);
	}
	return data;
}

function attendeesLocked(status: string | undefined) {
	if (status === "completed") return "The event is completed";
	if (status !== "upcoming") {
		return "Publish the event before changing attendees";
	}
	return null;
}

// Mounted under /api/events/:eventId/registrations in app.ts.
export const registrationsRoute = new Hono()
	// GET /api/events/:eventId/registrations?name=&registrationId=
	.get(
		"/",
		requireOrganizer,
		validate("query", ListRegistrationsQuerySchema),
		async (c) => {
			const eventId = z.uuid().safeParse(c.req.param("eventId"));
			if (!eventId.success) {
				return apiError(c, 404, "not_found", EVENT_NOT_FOUND);
			}
			const { name, registrationId } = c.req.valid("query");
			let query = c.var.db
				.from("events")
				.select("id, registrations(*)")
				.eq("id", eventId.data)
				.order("created_at", { referencedTable: "registrations" });
			if (name) query = query.ilike("registrations.name", likePattern(name));
			if (registrationId) {
				query = query.eq(
					"registrations.registration_id",
					registrationId.toUpperCase(),
				);
			}

			const { data: event, error } = await query.maybeSingle();
			if (error) throw new Error(`Listing attendees: ${error.message}`);
			if (!event) return apiError(c, 404, "not_found", EVENT_NOT_FOUND);
			return c.json(event.registrations.map(toRegistration), 200);
		},
	)
	// POST /api/events/:eventId/registrations
	.post(
		"/",
		requireOrganizer,
		validate("json", CreateRegistrationSchema),
		async (c) => {
			const eventId = z.uuid().safeParse(c.req.param("eventId"));
			if (!eventId.success) {
				return apiError(c, 404, "not_found", EVENT_NOT_FOUND);
			}
			const event = await c.var.db
				.from("events")
				.select("status, timezone")
				.eq("id", eventId.data)
				.maybeSingle();
			if (event.error) throw new Error(`Reading event: ${event.error.message}`);
			if (!event.data) return apiError(c, 404, "not_found", EVENT_NOT_FOUND);
			const locked = attendeesLocked(event.data.status);
			if (locked) return apiError(c, 409, "conflict", locked);

			const body = c.req.valid("json");
			const date = todayInTimeZone(event.data.timezone);
			// A code that is already taken in this event is retried with a new one.
			for (let attempt = 0; attempt < MAX_ID_ATTEMPTS; attempt++) {
				const { data, error } = await c.var.db
					.from("registrations")
					.insert(
						toRow({
							registration: body,
							eventId: eventId.data,
							registrationId: generateRegistrationId(),
							date,
						}),
					)
					.select()
					.single();
				if (!error) return c.json(toRegistration(data), 201);
				if (error.code !== UNIQUE_VIOLATION) {
					throw new Error(`Adding attendee: ${error.message}`);
				}
			}
			throw new Error("Adding attendee: no free registration ID");
		},
	)
	// GET /api/events/:eventId/registrations/:registrationId
	.get("/:registrationId", requireOrganizer, async (c) => {
		const eventId = z.uuid().safeParse(c.req.param("eventId"));
		const registrationId = c.req.param("registrationId").toUpperCase();
		if (!eventId.success || !REGISTRATION_ID_PATTERN.test(registrationId)) {
			return apiError(c, 404, "not_found", REGISTRATION_NOT_FOUND);
		}

		const { data, error } = await c.var.db
			.from("registrations")
			.select("*")
			.eq("event_id", eventId.data)
			.eq("registration_id", registrationId)
			.maybeSingle();
		if (error) throw new Error(`Reading attendee: ${error.message}`);
		// Row-level security also hides other Organizers' attendees.
		if (!data) return apiError(c, 404, "not_found", REGISTRATION_NOT_FOUND);
		return c.json(toRegistration(data), 200);
	})
	// PATCH /api/events/:eventId/registrations/:registrationId
	.patch(
		"/:registrationId",
		requireOrganizer,
		validate("json", UpdateRegistrationSchema),
		async (c) => {
			const eventId = z.uuid().safeParse(c.req.param("eventId"));
			const registrationId = c.req.param("registrationId").toUpperCase();
			if (!eventId.success || !REGISTRATION_ID_PATTERN.test(registrationId)) {
				return apiError(c, 404, "not_found", REGISTRATION_NOT_FOUND);
			}

			const current = await c.var.db
				.from("registrations")
				.select("id, events(status)")
				.eq("event_id", eventId.data)
				.eq("registration_id", registrationId)
				.maybeSingle();
			if (current.error) {
				throw new Error(`Reading attendee: ${current.error.message}`);
			}
			if (!current.data) {
				return apiError(c, 404, "not_found", REGISTRATION_NOT_FOUND);
			}
			const locked = attendeesLocked(current.data.events?.status);
			if (locked) return apiError(c, 409, "conflict", locked);

			const { data, error } = await c.var.db
				.from("registrations")
				.update(toChanges(c.req.valid("json")))
				.eq("id", current.data.id)
				.select()
				.single();
			if (error) throw new Error(`Updating attendee: ${error.message}`);
			return c.json(toRegistration(data), 200);
		},
	)
	// POST /api/events/:eventId/registrations/:registrationId/check-in
	.post("/:registrationId/check-in", requireOrganizer, async (c) => {
		const found = await findForCheckIn(c);
		if (found instanceof Response) return found;
		if (found.checked_in_at) return alreadyCheckedIn(c);

		// The filter makes a concurrent second check-in match no row.
		const { data, error } = await c.var.db
			.from("registrations")
			.update({ checked_in_at: new Date().toISOString() })
			.eq("id", found.id)
			.is("checked_in_at", null)
			.select()
			.maybeSingle();
		if (error) throw new Error(`Checking in attendee: ${error.message}`);
		if (!data) return alreadyCheckedIn(c);
		return c.json(toRegistration(data), 200);
	})
	// DELETE /api/events/:eventId/registrations/:registrationId/check-in
	.delete("/:registrationId/check-in", requireOrganizer, async (c) => {
		const found = await findForCheckIn(c);
		if (found instanceof Response) return found;

		const { data, error } = await c.var.db
			.from("registrations")
			.update({ checked_in_at: null })
			.eq("id", found.id)
			.select()
			.single();
		if (error) throw new Error(`Undoing check-in: ${error.message}`);
		return c.json(toRegistration(data), 200);
	});

// The validator throws on a body that is not JSON.
registrationsRoute.onError((err, c) => {
	if (err instanceof HTTPException && err.status === 400) {
		return apiError(c, 400, "validation_error", "Invalid request body");
	}
	console.error(err);
	return c.json(
		{ error: { code: "internal_error", message: "Something went wrong" } },
		500,
	);
});
