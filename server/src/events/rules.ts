import type { Tables } from "@event-planner/db-types";
import { hasStarted, timeErrors, venueError } from "@event-planner/event-rules";
import type { PublishEvent, UpdateEvent } from "./schemas.js";

const DETAIL_FIELDS = [
	"name",
	"startsAt",
	"endsAt",
	"timezone",
	"location",
	"description",
	"category",
	"format",
	"targetAttendance",
	"ticketPrice",
	"registrationLink",
] as const;

const PUBLISH_REQUIRED = "Cannot be left blank. Required to list the event";

export function eventLocked(
	current: Tables<"events">,
	now = new Date(),
): string | null {
	if (current.status === "completed") {
		return "This event is completed and cannot be edited";
	}
	if (current.status !== "draft" && hasStarted(current.starts_at, now)) {
		return "This event has started and cannot be edited";
	}
	return null;
}

export function updateTouchesDetails(update: UpdateEvent) {
	return DETAIL_FIELDS.some((field) => update[field] !== undefined);
}

function blank(value: string | null | undefined) {
	return value == null || value.trim() === "";
}

function requireFields(
	errors: Record<string, string>,
	required: [string, boolean, string][],
) {
	for (const [field, missing, message] of required) {
		if (missing) errors[field] = message;
	}
}

// Rules that depend on the stored event as well as the update. Returns one
// message per offending field, or null if the update is allowed.
export function checkUpdate(
	current: Tables<"events">,
	update: UpdateEvent,
): Record<string, string> | null {
	const errors: Record<string, string> = {};
	const startsAt =
		update.startsAt === undefined ? current.starts_at : update.startsAt;
	const endsAt = update.endsAt === undefined ? current.ends_at : update.endsAt;
	const timezone = update.timezone ?? current.timezone;
	const location =
		update.location === undefined ? current.location : update.location;
	const isEventListed = current.status !== "draft";

	if (update.revenue !== undefined && current.status !== "completed") {
		errors.revenue = "Only a completed event has revenue";
	}

	if (isEventListed) {
		requireFields(errors, [
			["startsAt", update.startsAt === null, "A published event needs a start"],
			["endsAt", update.endsAt === null, "A published event needs an end"],
			[
				"location",
				update.location === null,
				"A published event needs a location",
			],
			[
				"targetAttendance",
				update.targetAttendance === null,
				"A published event needs expected attendance",
			],
			[
				"registrationLink",
				update.registrationLink === null,
				"A published event needs a registration link",
			],
		]);
	}

	// The stored value fills in whichever of format and location was not sent.
	if (update.format !== undefined || update.location !== undefined) {
		if (location) {
			const venue = venueError(update.format ?? current.format, location);
			if (venue) errors.location = venue;
		}
	}

	const timesSent =
		update.startsAt !== undefined ||
		update.endsAt !== undefined ||
		update.timezone !== undefined;
	if (timesSent) {
		Object.assign(errors, timeErrors({ startsAt, endsAt, timezone }));
	}

	return Object.keys(errors).length > 0 ? errors : null;
}

export function checkPublish(
	current: Tables<"events">,
	publish: PublishEvent,
	now = new Date(),
): { conflict: string } | { errors: Record<string, string> } | null {
	if (current.status === "completed") {
		return { conflict: "A completed event cannot be published" };
	}
	if (current.status !== "draft") {
		return { conflict: "The event is already published" };
	}

	const startsAt = publish.startsAt ?? current.starts_at;
	const endsAt = publish.endsAt ?? current.ends_at;
	const timezone = publish.timezone ?? current.timezone;
	const location = publish.location ?? current.location;
	const targetAttendance =
		publish.targetAttendance ?? current.target_attendance;
	const registrationLink =
		publish.registrationLink ?? current.registration_link;
	const format = publish.format ?? current.format;

	if (hasStarted(startsAt, now) || hasStarted(current.starts_at, now)) {
		return { conflict: "This event has started and cannot be published" };
	}

	const errors: Record<string, string> = {};
	requireFields(errors, [
		["startsAt", !startsAt, PUBLISH_REQUIRED],
		["endsAt", !endsAt, PUBLISH_REQUIRED],
		["timezone", !timezone, PUBLISH_REQUIRED],
		["location", blank(location), PUBLISH_REQUIRED],
		["targetAttendance", targetAttendance == null, PUBLISH_REQUIRED],
		["registrationLink", blank(registrationLink), PUBLISH_REQUIRED],
	]);

	if (location) {
		const venue = venueError(format, location);
		if (venue) errors.location = venue;
	}
	Object.assign(errors, timeErrors({ startsAt, endsAt, timezone }));

	return Object.keys(errors).length > 0 ? { errors } : null;
}

// Returns why an event cannot be completed now, or null if it can.
export function checkComplete(
	current: Tables<"events">,
	now: Date,
): string | null {
	if (current.status === "completed") return "The event is already completed";
	if (current.status === "draft")
		return "Publish the event before completing it";
	const end = current.ends_at ?? current.starts_at;
	if (!end || Date.parse(end) > now.getTime()) {
		return "The event has not ended yet";
	}
	return null;
}
