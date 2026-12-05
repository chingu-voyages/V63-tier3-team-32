import type { Tables } from "@event-planner/db-types";
import {
	END_BEFORE_START,
	endsAfterStart,
	type UpdateEvent,
} from "./schemas.js";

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
	const publishing =
		changes.status === "upcoming" && current.status === "draft";

	if (changes.status === "upcoming" && current.status === "completed") {
		errors.status = "A completed event cannot be reopened here";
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

	const timesChanged =
		changes.startsAt !== undefined || changes.endsAt !== undefined;
	if (timesChanged && startsAt && endsAt && !endsAfterStart(startsAt, endsAt)) {
		errors.endsAt = END_BEFORE_START;
	}

	return Object.keys(errors).length > 0 ? errors : null;
}
