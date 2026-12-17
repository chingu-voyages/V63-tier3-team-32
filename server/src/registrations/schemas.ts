import { Constants } from "@event-planner/db-types";
import { z } from "zod";

const { registration_source } = Constants.public.Enums;

const fields = {
	name: z.string().trim().min(1).max(200),
	email: z.email().max(320),
	source: z.enum(registration_source),
	segment: z.string().trim().min(1).max(200),
};

export const CreateRegistrationSchema = z.strictObject({
	name: fields.name,
	email: fields.email.optional(),
	source: fields.source.optional(),
	segment: fields.segment.optional(),
});

export const UpdateRegistrationSchema = z
	.strictObject({
		name: fields.name,
		email: fields.email.nullable(),
		source: fields.source.nullable(),
		segment: fields.segment.nullable(),
	})
	.partial()
	.refine((r) => Object.keys(r).length > 0, "Nothing to change");

export const ListRegistrationsQuerySchema = z.object({
	name: z.string().trim().min(1).optional(),
	registrationId: z.string().trim().min(1).optional(),
});

export type CreateRegistration = z.infer<typeof CreateRegistrationSchema>;
export type UpdateRegistration = z.infer<typeof UpdateRegistrationSchema>;
