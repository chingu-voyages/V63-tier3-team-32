import type { Tables } from "@event-planner/db-types";
import type {
	EventFigures,
	FeedbackSummary,
	SourceTurnout,
} from "./schemas.js";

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
	_registrations: FiguresRegistration[],
): SourceTurnout[] {
	throw new Error("Not implemented (#74)");
}

/** Average rating and "would attend again" rate; null when there is nothing to average. */
export function computeFeedbackSummary(
	_feedback: FiguresFeedback[],
): FeedbackSummary {
	throw new Error("Not implemented (#74)");
}

/** All figures for one event. */
export function computeEventFigures(_input: FiguresInput): EventFigures {
	throw new Error("Not implemented (#74)");
}
