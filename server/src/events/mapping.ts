import type {
	Tables,
	TablesInsert,
	TablesUpdate,
} from "@event-planner/db-types";
import type { CreateEvent, UpdateEvent } from "./schemas.js";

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
export function toChanges(changes: UpdateEvent): TablesUpdate<"events"> {
	return {
		name: changes.name,
		starts_at: changes.startsAt,
		ends_at: changes.endsAt,
		timezone: changes.timezone,
		location: changes.location,
		description: changes.description,
		category: changes.category,
		format: changes.format,
		target_attendance: changes.targetAttendance,
		ticket_price: changes.ticketPrice,
		registration_link: changes.registrationLink,
		status: changes.status,
		revenue: changes.revenue,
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
