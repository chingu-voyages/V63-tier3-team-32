import type { Tables } from "@event-planner/db-types";
import { hasStarted, timeErrors, venueError } from "@event-planner/event-rules";
import type { PublishEvent, UpdateEvent } from "./schemas.js";

const PUBLISH_REQUIRED = "Cannot be left blank. Required to list the event";

export function isEventModifiable(
	current: Readonly<Pick<Tables<"events">, "status" | "starts_at">>,
	now = new Date(),
): readonly [boolean, string] {
	if (current.status === "completed") {
		return [false, "This event is completed and cannot be edited"];
	} else if (current.status !== "draft" && hasStarted(current.starts_at, now)) {
		return [false, "This event has started and cannot be edited"];
	} else {
		return [true, ""];
	}
}

export function isRevenueUpdate(update: Readonly<UpdateEvent>): boolean {
	const fields = Object.keys(update);
	return fields.length === 1 && fields[0] === "revenue";
}

function isBlank(value: string | null | undefined) {
	return value == null || value.trim() === "";
}

function requireFields(
	errors: Record<string, string>,
	required: ReadonlyArray<readonly [string, boolean, string]>,
) {
	for (const [field, isMissing, message] of required) {
		if (isMissing) errors[field] = message;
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

type PublishProblem =
	| Readonly<{ kind: "conflict"; message: string }>
	| Readonly<{ kind: "invalid"; errors: Record<string, string> }>;

export function checkPublish(
	current: Readonly<Tables<"events">>,
	publish: Readonly<PublishEvent>,
	now: Date,
): PublishProblem | null {
	if (current.status === "completed") {
		return {
			kind: "conflict",
			message: "A completed event cannot be published",
		};
	}
	if (current.status !== "draft") {
		return { kind: "conflict", message: "The event is already published" };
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

	// A past start sent in the request is reported below as a field error.
	if (
		hasStarted(current.starts_at, now) &&
		!hasStarted(publish.startsAt, now)
	) {
		return {
			kind: "conflict",
			message: "This event has started and cannot be published",
		};
	}

	const errors: Record<string, string> = {};
	requireFields(errors, [
		["startsAt", !startsAt, PUBLISH_REQUIRED],
		["endsAt", !endsAt, PUBLISH_REQUIRED],
		["timezone", !timezone, PUBLISH_REQUIRED],
		["location", isBlank(location), PUBLISH_REQUIRED],
		["targetAttendance", targetAttendance == null, PUBLISH_REQUIRED],
		["registrationLink", isBlank(registrationLink), PUBLISH_REQUIRED],
	]);

	if (location) {
		const venue = venueError(format, location);
		if (venue) errors.location = venue;
	}
	Object.assign(errors, timeErrors({ startsAt, endsAt, timezone }, now));

	return Object.keys(errors).length > 0 ? { kind: "invalid", errors } : null;
}

// Returns why an event cannot be completed now, or null if it can.
export function checkComplete(
	current: Readonly<Pick<Tables<"events">, "status" | "starts_at" | "ends_at">>,
	now: Date,
): string | null {
	if (current.status === "completed") return "The event is already completed";
	if (current.status === "draft") {
		return "Publish the event before completing it";
	}
	const end = current.ends_at ?? current.starts_at;
	if (!end || Date.parse(end) > now.getTime()) {
		return "The event has not ended yet";
	}
	return null;
}
