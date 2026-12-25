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

// Fields that do not have to be updated get a value 'undefined' which supabase assumes as value that can be left out of the update operation. thus remain the same.
export function toUpdateEvent(
	updatedDetails: UpdateEvent,
): TablesUpdate<"events"> {
	return {
		name: updatedDetails.name,
		starts_at: updatedDetails.startsAt,
		ends_at: updatedDetails.endsAt,
		timezone: updatedDetails.timezone,
		location: updatedDetails.location,
		description: updatedDetails.description,
		category: updatedDetails.category,
		format: updatedDetails.format,
		target_attendance: updatedDetails.targetAttendance,
		ticket_price: updatedDetails.ticketPrice,
		registration_link: updatedDetails.registrationLink,
		revenue: updatedDetails.revenue,
	};
}

export function toPublishEvent(
	eventDetails: PublishEvent,
): TablesUpdate<"events"> {
	return {
		name: eventDetails.name,
		starts_at: eventDetails.startsAt,
		ends_at: eventDetails.endsAt,
		timezone: eventDetails.timezone,
		location: eventDetails.location,
		description: eventDetails.description,
		category: eventDetails.category,
		format: eventDetails.format,
		target_attendance: eventDetails.targetAttendance,
		ticket_price: eventDetails.ticketPrice,
		registration_link: eventDetails.registrationLink,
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
