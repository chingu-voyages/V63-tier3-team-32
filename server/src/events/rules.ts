import type { Tables } from "@event-planner/db-types";
import { hasStarted, timeErrors, venueError } from "@event-planner/event-rules";
import type { UpdateEvent } from "./schemas.js";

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

export function eventLocked(
	current: Tables<"events">,
	now = new Date(),
): string | null {
	if (current.status === "completed") {
		return "This event is completed and cannot be edited";
	}
	if (hasStarted(current.starts_at, now)) {
		return "This event has started and cannot be edited";
	}
	return null;
}

export function changesDetails(changes: UpdateEvent) {
	return DETAIL_FIELDS.some((field) => changes[field] !== undefined);
}

// Rules that depend on the stored event as well as the changes. Returns one
// message per offending field, or null if the update is allowed.
export function checkUpdate(
	current: Tables<"events">,
	changes: UpdateEvent,
): Record<string, string> | null {
	const errors: Record<string, string> = {};
	const startsAt = changes.startsAt ?? current.starts_at;
	const endsAt =
		changes.endsAt === undefined ? current.ends_at : changes.endsAt;
	const timezone = changes.timezone ?? current.timezone;
	const publishing =
		changes.status === "upcoming" && current.status === "draft";

	if (changes.status === "upcoming" && current.status === "completed") {
		errors.status = "A completed event cannot be reopened here";
	}

	if (changes.revenue !== undefined && current.status !== "completed") {
		errors.revenue = "Only a completed event has revenue";
	}

	if (publishing) {
		if (!startsAt) errors.startsAt = "Required to publish";
		if (!endsAt) errors.endsAt = "Required to publish";
		if (!(changes.location ?? current.location).trim()) {
			errors.location = "Required to publish";
		}
	} else if (changes.endsAt === null && current.status !== "draft") {
		errors.endsAt = "A published event needs an end";
	}

	// The stored value fills in whichever of format and location was not sent.
	if (
		changes.format !== undefined ||
		changes.location !== undefined ||
		publishing
	) {
		const venue = venueError(
			changes.format ?? current.format,
			changes.location ?? current.location,
		);
		if (venue) errors.location = venue;
	}

	const timesSent =
		changes.startsAt !== undefined ||
		changes.endsAt !== undefined ||
		changes.timezone !== undefined;
	if (timesSent) {
		Object.assign(errors, timeErrors({ startsAt, endsAt, timezone }));
	}

	return Object.keys(errors).length > 0 ? errors : null;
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
