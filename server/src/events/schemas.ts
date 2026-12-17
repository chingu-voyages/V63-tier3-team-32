import { Constants } from "@event-planner/db-types";
import { z } from "zod";

const { event_category, event_format, event_status } = Constants.public.Enums;

const requiredText = z.string().trim().min(1).max(200);
const dateTime = z.iso.datetime({ offset: true });

// Intl also accepts bare offsets such as "+05:00", which are not IANA names.
function isTimeZone(value: string) {
	if (/^[+-]/.test(value)) return false;
	try {
		new Intl.DateTimeFormat("en", { timeZone: value });
		return true;
	} catch {
		return false;
	}
}

// Shared by create and update. Defaults are added only on create, so that an
// update never resets a field that was not sent.
const fields = {
	name: requiredText,
	startsAt: dateTime,
	endsAt: dateTime,
	timezone: z.string().refine(isTimeZone, "Unknown timezone"),
	location: requiredText,
	description: z.string().trim().max(2000),
	category: z.enum(event_category),
	format: z.enum(event_format),
	// Upper bounds are those of the integer and numeric(12,2) columns.
	targetAttendance: z.number().int().min(0).max(2_147_483_647),
	ticketPrice: z.number().min(0).max(9_999_999_999.99).multipleOf(0.01),
	registrationLink: z.url({ protocol: /^https?$/ }),
};

// Only a completed event has revenue, so it is not part of create.
const revenue = z.number().min(0).max(9_999_999_999.99).multipleOf(0.01);

export const endsAfterStart = (startsAt: string, endsAt: string) =>
	Date.parse(endsAt) > Date.parse(startsAt);

export const END_BEFORE_START = "Must be after the start";

export const CreateEventSchema = z
	.strictObject({
		...fields,
		endsAt: fields.endsAt.optional(),
		description: fields.description.optional(),
		category: fields.category.default("others"),
		format: fields.format.default("in_person"),
		ticketPrice: fields.ticketPrice.default(0),
		registrationLink: fields.registrationLink.optional(),
	})
	.refine((e) => !e.endsAt || endsAfterStart(e.startsAt, e.endsAt), {
		path: ["endsAt"],
		message: END_BEFORE_START,
	});

export const UpdateEventSchema = z
	.strictObject({
		...fields,
		revenue,
		endsAt: fields.endsAt.nullable(),
		description: fields.description.nullable(),
		registrationLink: fields.registrationLink.nullable(),
		// Publishing is the only status change made through an update.
		status: z.literal("upcoming"),
	})
	.partial()
	.refine((e) => Object.keys(e).length > 0, "Nothing to change");

export const CompleteEventSchema = z.strictObject({
	revenue,
});

export const ListEventsQuerySchema = z.object({
	status: z.enum(event_status).optional(),
});

export type CreateEvent = z.infer<typeof CreateEventSchema>;
export type CompleteEvent = z.infer<typeof CompleteEventSchema>;
export type UpdateEvent = z.infer<typeof UpdateEventSchema>;
