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

export const CreateEventSchema = z
	.strictObject({
		name: requiredText,
		startsAt: dateTime,
		endsAt: dateTime.optional(),
		timezone: z.string().refine(isTimeZone, "Unknown timezone"),
		location: requiredText,
		description: z.string().trim().max(2000).optional(),
		category: z.enum(event_category).default("others"),
		format: z.enum(event_format).default("in_person"),
		// Upper bounds are those of the integer and numeric(12,2) columns.
		targetAttendance: z.number().int().min(0).max(2_147_483_647),
		ticketPrice: z
			.number()
			.min(0)
			.max(9_999_999_999.99)
			.multipleOf(0.01)
			.default(0),
		registrationLink: z.url({ protocol: /^https?$/ }).optional(),
	})
	.refine((e) => !e.endsAt || Date.parse(e.endsAt) > Date.parse(e.startsAt), {
		path: ["endsAt"],
		message: "Must be after the start",
	});

export const ListEventsQuerySchema = z.object({
	status: z.enum(event_status).optional(),
});

export type CreateEvent = z.infer<typeof CreateEventSchema>;
