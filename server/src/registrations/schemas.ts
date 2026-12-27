import { Constants } from "@event-planner/db-types";
import { hasNullChar, INVALID_CHARACTER } from "@event-planner/event-rules";
import { z } from "zod";

const { registration_source } = Constants.public.Enums;

const noNullChar = (value: string) => !hasNullChar(value);

const fields = {
	name: z.string().trim().min(1).max(200).refine(noNullChar, INVALID_CHARACTER),
	email: z
		.string()
		.max(320)
		.refine(noNullChar, INVALID_CHARACTER)
		.pipe(z.email()),
	source: z.enum(registration_source),
	segment: z
		.string()
		.trim()
		.min(1)
		.max(200)
		.refine(noNullChar, INVALID_CHARACTER),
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
	name: z
		.string()
		.trim()
		.min(1)
		.refine(noNullChar, INVALID_CHARACTER)
		.optional(),
	registrationId: z
		.string()
		.trim()
		.min(1)
		.refine(noNullChar, INVALID_CHARACTER)
		.optional(),
});

export type CreateRegistration = z.infer<typeof CreateRegistrationSchema>;
export type UpdateRegistration = z.infer<typeof UpdateRegistrationSchema>;
