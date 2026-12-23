import type {
	Tables,
	TablesInsert,
	TablesUpdate,
} from "@event-planner/db-types";
import type { CreateEvent, PublishEvent, UpdateEvent } from "./schemas.js";

export function toRow(
	event: CreateEvent,
	organizerId: string,
): TablesInsert<"events"> {
	return {
		organizer_id: organizerId,
		name: event.name,
		starts_at: event.startsAt,
		ends_at: event.endsAt,
		timezone: event.timezone,
		location: event.location,
		description: event.description,
		category: event.category,
		format: event.format,
		target_attendance: event.targetAttendance,
		ticket_price: event.ticketPrice,
		registration_link: event.registrationLink,
	};
}

// Fields that were not sent stay undefined, which leaves their columns alone.
export function toUpdateEvent(update: UpdateEvent): TablesUpdate<"events"> {
	return {
		name: update.name,
		starts_at: update.startsAt,
		ends_at: update.endsAt,
		timezone: update.timezone,
		location: update.location,
		description: update.description,
		category: update.category,
		format: update.format,
		target_attendance: update.targetAttendance,
		ticket_price: update.ticketPrice,
		registration_link: update.registrationLink,
		revenue: update.revenue,
	};
}

export function toPublishEvent(publish: PublishEvent): TablesUpdate<"events"> {
	return {
		name: publish.name,
		starts_at: publish.startsAt,
		ends_at: publish.endsAt,
		timezone: publish.timezone,
		location: publish.location,
		description: publish.description,
		category: publish.category,
		format: publish.format,
		target_attendance: publish.targetAttendance,
		ticket_price: publish.ticketPrice,
		registration_link: publish.registrationLink,
		status: "upcoming",
	};
}

// organizer_id is deliberately not part of the response.
export function toEvent(row: Tables<"events">) {
	return {
		id: row.id,
		name: row.name,
		startsAt: row.starts_at,
		endsAt: row.ends_at,
		timezone: row.timezone,
		location: row.location,
		description: row.description,
		category: row.category,
		format: row.format,
		targetAttendance: row.target_attendance,
		ticketPrice: row.ticket_price,
		registrationLink: row.registration_link,
		status: row.status,
		revenue: row.revenue,
		createdAt: row.created_at,
		updatedAt: row.updated_at,
	};
}
