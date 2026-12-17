import type {
	Tables,
	TablesInsert,
	TablesUpdate,
} from "@event-planner/db-types";
import type { CreateRegistration, UpdateRegistration } from "./schemas.js";

export function toRow(
	registration: CreateRegistration,
	eventId: string,
	registrationId: string,
): TablesInsert<"registrations"> {
	return {
		event_id: eventId,
		registration_id: registrationId,
		date: new Date().toISOString().slice(0, 10),
		name: registration.name,
		email_id: registration.email,
		source: registration.source,
		segment: registration.segment,
	};
}

// Fields that were not sent stay undefined, which leaves their columns alone.
export function toChanges(
	changes: UpdateRegistration,
): TablesUpdate<"registrations"> {
	return {
		name: changes.name,
		email_id: changes.email,
		source: changes.source,
		segment: changes.segment,
	};
}

export function toRegistration(row: Tables<"registrations">) {
	return {
		registrationId: row.registration_id,
		name: row.name,
		email: row.email_id,
		source: row.source,
		segment: row.segment,
		date: row.date,
		checkedInAt: row.checked_in_at,
		createdAt: row.created_at,
		updatedAt: row.updated_at,
	};
}
