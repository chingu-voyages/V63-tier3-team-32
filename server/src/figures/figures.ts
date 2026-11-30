import type { Tables } from "@event-planner/db-types";
import type {
	EventFigures,
	FeedbackSummary,
	SourceTurnout,
} from "./schemas.js";
import { SOURCES } from "./schemas.js";

// Only the columns the figures need, so callers can pass DB rows or test data.
export type FiguresEvent = Pick<
	Tables<"events">,
	"target_attendance" | "revenue"
>;
export type FiguresRegistration = Pick<
	Tables<"registrations">,
	"source" | "checked_in_at"
>;
export type FiguresFeedback = Pick<
	Tables<"event_feedback">,
	"overall_rating" | "would_attend_again"
>;

export type FiguresInput = {
	event: FiguresEvent;
	registrations: FiguresRegistration[];
	feedback: FiguresFeedback[];
};

// TODO(#74, hand-written per decision log row 7): implement the three functions
// below until `pnpm --filter @event-planner/server test` passes.

/** One row per source, in the order of SOURCES; a null `source` counts as "unknown". */
export function computeTurnoutBySource(
	registrations: FiguresRegistration[],
): SourceTurnout[] {
	return ["email", "social", "referral", "other", "unknown"].map((source) => {
		const sourceRegistrations = registrations.filter(
			(reg) => (reg.source ?? "unknown") === source,
		);
		const checkedInCount = sourceRegistrations.filter(
			(reg) => reg.checked_in_at !== null,
		).length;
		return {
			source: source as (typeof SOURCES)[number],
			registrations: sourceRegistrations.length,
			checkedIn: checkedInCount,
		};
	});
}

/** Average rating and "would attend again" rate; null when there is nothing to average. */
export function computeFeedbackSummary(
	feedback: FiguresFeedback[],
): FeedbackSummary {
	const responseCount = feedback.length;
	if (responseCount === 0) {
		return {
			responseCount: 0,
			avgOverallRating: null,
			wouldAttendAgainRate: null,
		};
	}
	const answeredCount = feedback.filter(
		(f) => f.would_attend_again !== null,
	).length;
	const avgOverallRating =
		feedback.reduce((sum, f) => sum + f.overall_rating, 0) / responseCount;
	const isAttendAgainNull = feedback.every(
		(f) => f.would_attend_again === null,
	);
	const wouldAttendAgainRate = isAttendAgainNull
		? null
		: feedback.reduce(
				(sum, f) => sum + (f.would_attend_again === true ? 1 : 0),
				0,
			) / answeredCount;
	return {
		responseCount,
		avgOverallRating,
		wouldAttendAgainRate,
	};
}

/** All figures for one event. */
export function computeEventFigures(input: FiguresInput): EventFigures {
	const { event, registrations, feedback } = input;
	const turnoutBySource = computeTurnoutBySource(registrations);
	const feedbackSummary = computeFeedbackSummary(feedback);
	const registrationsCount = registrations.length;
	const attendees = registrations.filter(
		(r) => r.checked_in_at !== null,
	).length;
	const attendanceRate =
		registrationsCount === 0 ? null : attendees / registrationsCount;
	const performanceVsTarget =
		event.target_attendance === 0 ? null : attendees / event.target_attendance;
	const totalRevenue = event.revenue;
	return {
		registrations: registrationsCount,
		attendees,
		attendanceRate,
		performanceVsTarget,
		totalRevenue,
		turnoutBySource,
		feedbackSummary,
	};
}
