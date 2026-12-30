import type { Tables } from "@event-planner/db-types";
import { calendarDate } from "@event-planner/event-rules";
import type {
	DailyRegistrations,
	DayOfWeek,
	EventFigures,
	FeedbackSummary,
	SegmentTurnout,
	SourceTurnout,
	WeekdayRegistrations,
} from "./schemas.js";
import { DAYS_OF_WEEK, SEGMENTS, SOURCES } from "./schemas.js";

const DAYS_BEFORE_EVENT = 14;
const DAILY_SERIES_LENGTH = DAYS_BEFORE_EVENT + 1;

// Indexed by Date.prototype.getUTCDay(), which starts on Sunday.
const DAY_OF_WEEK_BY_UTC_INDEX = [
	"Sunday",
	"Monday",
	"Tuesday",
	"Wednesday",
	"Thursday",
	"Friday",
	"Saturday",
] as const satisfies ReadonlyArray<DayOfWeek>;

// Only the columns the figures need, so callers can pass DB rows or test data.
export type FiguresEvent = Readonly<
	Pick<
		Tables<"events">,
		"target_attendance" | "revenue" | "starts_at" | "timezone"
	>
>;
export type FiguresRegistration = Readonly<
	Pick<Tables<"registrations">, "source" | "segment" | "checked_in_at" | "date">
>;
export type FiguresFeedback = Readonly<
	Pick<Tables<"event_feedback">, "overall_rating" | "would_attend_again">
>;

export type FiguresInput = Readonly<{
	event: FiguresEvent;
	registrations: ReadonlyArray<FiguresRegistration>;
	feedback: ReadonlyArray<FiguresFeedback>;
}>;

type DailyRegistrationsInput = Readonly<{
	event: Pick<FiguresEvent, "starts_at" | "timezone">;
	registrations: ReadonlyArray<FiguresRegistration>;
}>;

type EarlierRegistrationsInput = Readonly<{
	registrations: ReadonlyArray<FiguresRegistration>;
	registrationsByDay: ReadonlyArray<DailyRegistrations>;
}>;

type TurnoutByCategoryInput<TCategory extends string> = Readonly<{
	registrations: ReadonlyArray<FiguresRegistration>;
	categories: ReadonlyArray<TCategory>;
	findCategory: (registration: FiguresRegistration) => TCategory | null;
}>;

function countCheckedIn(registrations: ReadonlyArray<FiguresRegistration>) {
	return registrations.filter(
		(registration) => registration.checked_in_at !== null,
	).length;
}

function computeTurnoutByCategory<TCategory extends string>({
	registrations,
	categories,
	findCategory,
}: TurnoutByCategoryInput<TCategory>) {
	return categories.map((category) => {
		const categoryRegistrations = registrations.filter(
			(registration) => (findCategory(registration) ?? "unknown") === category,
		);
		return {
			category,
			registrations: categoryRegistrations.length,
			checkedIn: countCheckedIn(categoryRegistrations),
		};
	});
}

/** One row per source, in the order of SOURCES; a null `source` counts as "unknown". */
export function computeTurnoutBySource(
	registrations: ReadonlyArray<FiguresRegistration>,
): SourceTurnout[] {
	return computeTurnoutByCategory({
		registrations,
		categories: SOURCES,
		findCategory: (registration) => registration.source,
	}).map(({ category, ...turnout }) => ({ source: category, ...turnout }));
}

/** One row per audience segment, in the order of SEGMENTS; a null `segment` counts as "unknown". */
export function computeTurnoutBySegment(
	registrations: ReadonlyArray<FiguresRegistration>,
): SegmentTurnout[] {
	return computeTurnoutByCategory({
		registrations,
		categories: SEGMENTS,
		findCategory: (registration) => registration.segment,
	}).map(({ category, ...turnout }) => ({ segment: category, ...turnout }));
}

/** Daily sign-up counts for the 14 days before the event and the event day. */
export function computeRegistrationsByDay({
	event,
	registrations,
}: DailyRegistrationsInput): DailyRegistrations[] {
	if (!event.starts_at) return [];
	const eventDate = calendarDate(event.starts_at, event.timezone);
	return Array.from({ length: DAILY_SERIES_LENGTH }, (_, dayIndex) => {
		const daysBeforeEvent = DAYS_BEFORE_EVENT - dayIndex;
		const date = addCalendarDays(eventDate, -daysBeforeEvent);
		return {
			date,
			daysBeforeEvent,
			registrations: registrations.filter(
				(registration) => registration.date === date,
			).length,
		};
	});
}

function countEarlierRegistrations({
	registrations,
	registrationsByDay,
}: EarlierRegistrationsInput) {
	const firstDay = registrationsByDay[0];
	if (!firstDay) return 0;
	return registrations.filter(
		(registration) => registration.date < firstDay.date,
	).length;
}

/** One row per weekday, Monday through Sunday, counting every registration. */
export function computeRegistrationsByDayOfWeek(
	registrations: ReadonlyArray<FiguresRegistration>,
): WeekdayRegistrations[] {
	const registrationDaysOfWeek = registrations.map((registration) => {
		const weekdayIndex = new Date(`${registration.date}T00:00:00Z`).getUTCDay();
		return DAY_OF_WEEK_BY_UTC_INDEX[weekdayIndex];
	});
	return DAYS_OF_WEEK.map((dayOfWeek) => {
		const weekdayRegistrations = registrationDaysOfWeek.filter(
			(registrationDayOfWeek) => registrationDayOfWeek === dayOfWeek,
		);
		return {
			dayOfWeek,
			registrations: weekdayRegistrations.length,
		};
	});
}

/** Average rating and "would attend again" rate; null when there is nothing to average. */
export function computeFeedbackSummary(
	feedback: ReadonlyArray<FiguresFeedback>,
): FeedbackSummary {
	const responseCount = feedback.length;
	if (responseCount === 0) {
		return {
			responseCount: 0,
			avgOverallRating: null,
			wouldAttendAgainRate: null,
		};
	}
	const answeredFeedback = feedback.filter(
		(response) => response.would_attend_again !== null,
	);
	const wouldAttendAgainCount = answeredFeedback.filter(
		(response) => response.would_attend_again === true,
	).length;
	const avgOverallRating =
		feedback.reduce((sum, response) => sum + response.overall_rating, 0) /
		responseCount;
	const wouldAttendAgainRate =
		answeredFeedback.length === 0
			? null
			: wouldAttendAgainCount / answeredFeedback.length;
	return {
		responseCount,
		avgOverallRating,
		wouldAttendAgainRate,
	};
}

/** All figures for one event. */
export function computeEventFigures({
	event,
	registrations,
	feedback,
}: FiguresInput): EventFigures {
	const registrationsCount = registrations.length;
	const attendees = countCheckedIn(registrations);
	const attendanceRate =
		registrationsCount === 0 ? null : attendees / registrationsCount;
	const performanceVsTarget =
		event.target_attendance === null || event.target_attendance === 0
			? null
			: attendees / event.target_attendance;
	const registrationsByDay = computeRegistrationsByDay({
		event,
		registrations,
	});
	return {
		registrations: registrationsCount,
		attendees,
		attendanceRate,
		performanceVsTarget,
		totalRevenue: event.revenue,
		turnoutBySource: computeTurnoutBySource(registrations),
		turnoutBySegment: computeTurnoutBySegment(registrations),
		registrationsByDay,
		earlierRegistrations: countEarlierRegistrations({
			registrations,
			registrationsByDay,
		}),
		registrationsByDayOfWeek: computeRegistrationsByDayOfWeek(registrations),
		feedbackSummary: computeFeedbackSummary(feedback),
	};
}

function addCalendarDays(date: string, dayCount: number) {
	const [year, month, day] = date.split("-").map(Number);
	return new Date(Date.UTC(year ?? 0, (month ?? 1) - 1, (day ?? 1) + dayCount))
		.toISOString()
		.slice(0, 10);
}
