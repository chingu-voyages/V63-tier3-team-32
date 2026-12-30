import { Constants } from "@event-planner/db-types";
import { z } from "zod";

// Contract from docs/data-model.md, "Derived shapes". Never stored: computed in
// code, sent to the AI and to `web`.

// Registration sources come from the database enum; "unknown" stands for a null source.
export const SOURCES = [
	...Constants.public.Enums.registration_source,
	"unknown",
] as const;

export const SourceSchema = z.enum(SOURCES);

export const SourceTurnoutSchema = z.object({
	source: SourceSchema,
	registrations: z.number().int().nonnegative(),
	checkedIn: z.number().int().nonnegative(),
});

// Audience segments come from the database enum; "unknown" stands for a null segment.
export const SEGMENTS = [
	...Constants.public.Enums.audience,
	"unknown",
] as const;

export const SegmentSchema = z.enum(SEGMENTS);

export const SegmentTurnoutSchema = z.object({
	segment: SegmentSchema,
	registrations: z.number().int().nonnegative(),
	checkedIn: z.number().int().nonnegative(),
});

export const FeedbackSummarySchema = z.object({
	responseCount: z.number().int().nonnegative(),
	avgOverallRating: z.number().min(1).max(5).nullable(),
	wouldAttendAgainRate: z.number().min(0).max(1).nullable(),
});

export const DailyRegistrationsSchema = z.object({
	date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
	daysBeforeEvent: z.number().int().nonnegative(),
	registrations: z.number().int().nonnegative(),
});

export const DAYS_OF_WEEK = [
	"Monday",
	"Tuesday",
	"Wednesday",
	"Thursday",
	"Friday",
	"Saturday",
	"Sunday",
] as const;

export const DayOfWeekSchema = z.enum(DAYS_OF_WEEK);

export const WeekdayRegistrationsSchema = z.object({
	dayOfWeek: DayOfWeekSchema,
	registrations: z.number().int().nonnegative(),
});

export const EventFiguresSchema = z.object({
	registrations: z.number().int().nonnegative(),
	attendees: z.number().int().nonnegative(),
	attendanceRate: z.number().min(0).max(1).nullable(),
	performanceVsTarget: z.number().nonnegative().nullable(),
	totalRevenue: z.number().nonnegative().nullable(),
	turnoutBySource: z.array(SourceTurnoutSchema),
	turnoutBySegment: z.array(SegmentTurnoutSchema),
	registrationsByDay: z.array(DailyRegistrationsSchema),
	earlierRegistrations: z.number().int().nonnegative(),
	registrationsByDayOfWeek: z.array(WeekdayRegistrationsSchema),
	feedbackSummary: FeedbackSummarySchema,
});

export type Source = z.infer<typeof SourceSchema>;
export type SourceTurnout = z.infer<typeof SourceTurnoutSchema>;
export type Segment = z.infer<typeof SegmentSchema>;
export type SegmentTurnout = z.infer<typeof SegmentTurnoutSchema>;
export type DailyRegistrations = z.infer<typeof DailyRegistrationsSchema>;
export type DayOfWeek = z.infer<typeof DayOfWeekSchema>;
export type WeekdayRegistrations = z.infer<typeof WeekdayRegistrationsSchema>;
export type FeedbackSummary = z.infer<typeof FeedbackSummarySchema>;
export type EventFigures = z.infer<typeof EventFiguresSchema>;
