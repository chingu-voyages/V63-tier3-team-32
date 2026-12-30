import type {
	Tables,
	TablesInsert,
	TablesUpdate,
} from "@event-planner/db-types";
import type { CreateRegistration, UpdateRegistration } from "./schemas.js";

type RegistrationRowInput = Readonly<{
	registration: Readonly<CreateRegistration>;
	eventId: string;
	registrationId: string;
	date: string;
}>;

export function toRow({
	registration,
	eventId,
	registrationId,
	date,
}: RegistrationRowInput): TablesInsert<"registrations"> {
	return {
		event_id: eventId,
		registration_id: registrationId,
		date,
		name: registration.name,
		email_id: registration.email,
		source: registration.source,
		segment: registration.segment,
	};
}

// Fields that were not sent stay undefined, which leaves their columns alone.
export function toChanges(
	changes: Readonly<UpdateRegistration>,
): TablesUpdate<"registrations"> {
	return {
		name: changes.name,
		email_id: changes.email,
		source: changes.source,
		segment: changes.segment,
	};
}

type RegistrationRow = Tables<"registrations">;

export type Registration = {
	registrationId: RegistrationRow["registration_id"];
	name: RegistrationRow["name"];
	email: RegistrationRow["email_id"];
	source: RegistrationRow["source"];
	segment: RegistrationRow["segment"];
	date: RegistrationRow["date"];
	checkedInAt: RegistrationRow["checked_in_at"];
	createdAt: RegistrationRow["created_at"];
	updatedAt: RegistrationRow["updated_at"];
};

export function toRegistration(row: Readonly<RegistrationRow>): Registration {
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
