import { Constants } from "@event-planner/db-types";
import {
	hasLetter,
	hasNullChar,
	INVALID_CHARACTER,
	INVALID_REGISTRATION_LINK,
	isRegistrationLink,
	MIN_ATTENDANCE,
	NAME_NEEDS_LETTER,
	timeErrors,
	venueError,
} from "@event-planner/event-rules";
import { z } from "zod";

const { event_category, event_format, event_status } = Constants.public.Enums;

const noNullChar = (value: string) => !hasNullChar(value);
const requiredText = z
	.string()
	.trim()
	.min(1)
	.max(200)
	.refine(noNullChar, INVALID_CHARACTER);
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

// Shared by create, update and publish. Defaults are added only on create, so
// that an update never resets a field that was not sent.
const fields = {
	name: requiredText.refine(hasLetter, NAME_NEEDS_LETTER),
	startsAt: dateTime,
	endsAt: dateTime,
	timezone: z.string().refine(isTimeZone, "Unknown timezone"),
	location: requiredText,
	description: z
		.string()
		.trim()
		.max(2000)
		.refine(noNullChar, INVALID_CHARACTER),
	category: z.enum(event_category),
	format: z.enum(event_format),
	// Upper bounds are those of the integer and numeric(12,2) columns.
	targetAttendance: z.number().int().min(MIN_ATTENDANCE).max(2_147_483_647),
	ticketPrice: z.number().min(0).max(9_999_999_999.99).multipleOf(0.01),
	registrationLink: z
		.string()
		.trim()
		.refine(noNullChar, INVALID_CHARACTER)
		.refine(isRegistrationLink, INVALID_REGISTRATION_LINK),
};

// Only a completed event has revenue, so it is not part of create.
const revenue = z.number().min(0).max(9_999_999_999.99).multipleOf(0.01);

function addTimeAndVenueIssues(
	event: {
		startsAt?: string | null;
		endsAt?: string | null;
		timezone?: string;
		location?: string | null;
		format?: string;
	},
	ctx: z.RefinementCtx,
	fallbackTimezone = "UTC",
) {
	const timezone = event.timezone ?? fallbackTimezone;
	const comparable =
		isTimeZone(timezone) &&
		(event.startsAt == null || dateTime.safeParse(event.startsAt).success) &&
		(event.endsAt == null || dateTime.safeParse(event.endsAt).success);
	if (comparable && (event.startsAt || event.endsAt)) {
		const times = timeErrors({
			startsAt: event.startsAt,
			endsAt: event.endsAt,
			timezone,
		});
		for (const [path, message] of Object.entries(times)) {
			ctx.addIssue({ code: "custom", path: [path], message });
		}
	}
	if (event.location) {
		const venue = venueError(event.format ?? "in_person", event.location);
		if (venue) {
			ctx.addIssue({ code: "custom", path: ["location"], message: venue });
		}
	}
}

export const CreateEventSchema = z
	.strictObject({
		name: fields.name,
		startsAt: fields.startsAt.optional(),
		endsAt: fields.endsAt.optional(),
		timezone: fields.timezone.default("UTC"),
		location: fields.location.optional(),
		description: fields.description.optional(),
		category: fields.category.default("others"),
		format: fields.format.default("in_person"),
		targetAttendance: fields.targetAttendance.optional(),
		ticketPrice: fields.ticketPrice.default(0),
		registrationLink: fields.registrationLink.optional(),
	})
	.superRefine((event, ctx) => {
		// This still runs when a field above has failed, and dates cannot be
		// compared in an unknown timezone or from a malformed value.
		addTimeAndVenueIssues(event, ctx);
	});

export const UpdateEventSchema = z
	.strictObject({
		...fields,
		revenue,
		startsAt: fields.startsAt.nullable(),
		endsAt: fields.endsAt.nullable(),
		location: fields.location.nullable(),
		description: fields.description.nullable(),
		targetAttendance: fields.targetAttendance.nullable(),
		registrationLink: fields.registrationLink.nullable(),
	})
	.partial()
	.refine((e) => Object.keys(e).length > 0, "Nothing to change");

// Publish writes the form fields, then lists the event. Omitted fields keep
// the values already stored on the draft.
export const PublishEventSchema = z
	.strictObject({
		name: fields.name,
		startsAt: fields.startsAt,
		endsAt: fields.endsAt,
		timezone: fields.timezone,
		location: fields.location,
		description: fields.description.nullable(),
		category: fields.category,
		format: fields.format,
		targetAttendance: fields.targetAttendance,
		ticketPrice: fields.ticketPrice,
		registrationLink: fields.registrationLink,
	})
	.partial()
	.superRefine((event, ctx) => {
		addTimeAndVenueIssues(event, ctx);
	});

export const CompleteEventSchema = z.strictObject({
	revenue,
});

export const ListEventsQuerySchema = z.object({
	status: z.enum(event_status).optional(),
});

export type CreateEvent = z.infer<typeof CreateEventSchema>;
export type CompleteEvent = z.infer<typeof CompleteEventSchema>;
export type UpdateEvent = z.infer<typeof UpdateEventSchema>;
export type PublishEvent = z.infer<typeof PublishEventSchema>;
