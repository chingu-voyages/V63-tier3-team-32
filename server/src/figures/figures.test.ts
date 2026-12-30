import { describe, expect, it } from "vitest";
import type {
	FiguresEvent,
	FiguresFeedback,
	FiguresInput,
	FiguresRegistration,
} from "./figures.js";
import {
	computeEventFigures,
	computeFeedbackSummary,
	computeRegistrationsByDay,
	computeRegistrationsByDayOfWeek,
	computeTurnoutBySegment,
	computeTurnoutBySource,
} from "./figures.js";
import type {
	Segment,
	SegmentTurnout,
	Source,
	SourceTurnout,
} from "./schemas.js";
import { EventFiguresSchema, SEGMENTS, SOURCES } from "./schemas.js";

const CHECKED_IN = "2026-12-01T18:05:00Z";

const DEFAULT_EVENT = {
	target_attendance: 10,
	revenue: null,
	starts_at: "2026-12-15T18:00:00Z",
	timezone: "UTC",
} as const satisfies FiguresEvent;

const DEFAULT_REGISTRATION = {
	source: "email",
	segment: null,
	date: "2026-12-10",
	checked_in_at: null,
} as const satisfies FiguresRegistration;

function createRegistration(
	overrides: Partial<FiguresRegistration> = {},
): FiguresRegistration {
	return { ...DEFAULT_REGISTRATION, ...overrides };
}

function createFeedback(
	overrides: Partial<FiguresFeedback> = {},
): FiguresFeedback {
	return { overall_rating: 4, would_attend_again: null, ...overrides };
}

type FiguresInputOverrides = Readonly<{
	event?: Partial<FiguresEvent>;
	registrations?: ReadonlyArray<FiguresRegistration>;
	feedback?: ReadonlyArray<FiguresFeedback>;
}>;

function createFiguresInput({
	event,
	registrations = [],
	feedback = [],
}: FiguresInputOverrides = {}): FiguresInput {
	return {
		event: { ...DEFAULT_EVENT, ...event },
		registrations,
		feedback,
	};
}

function findSourceTurnout(
	turnout: ReadonlyArray<SourceTurnout>,
	source: Source,
) {
	return turnout.find((sourceTurnout) => sourceTurnout.source === source);
}

function findSegmentTurnout(
	turnout: ReadonlyArray<SegmentTurnout>,
	segment: Segment,
) {
	return turnout.find((segmentTurnout) => segmentTurnout.segment === segment);
}

function sumTurnout(
	turnout: ReadonlyArray<Pick<SourceTurnout, "registrations" | "checkedIn">>,
	field: "registrations" | "checkedIn",
) {
	return turnout.reduce((total, row) => total + row[field], 0);
}

describe("computeTurnoutBySource", () => {
	it("should return a zero row per source in a fixed order when there are no registrations", () => {
		const turnout = computeTurnoutBySource([]);

		expect(turnout).toEqual(
			SOURCES.map((source) => ({ source, registrations: 0, checkedIn: 0 })),
		);
	});

	it("should count registrations and check-ins per source when registrations exist", () => {
		const registrations = [
			createRegistration({ source: "email", checked_in_at: CHECKED_IN }),
			createRegistration({ source: "email" }),
			createRegistration({ source: "social", checked_in_at: CHECKED_IN }),
			createRegistration({ source: "referral" }),
		];

		const turnout = computeTurnoutBySource(registrations);

		expect(findSourceTurnout(turnout, "email")).toEqual({
			source: "email",
			registrations: 2,
			checkedIn: 1,
		});
		expect(findSourceTurnout(turnout, "social")).toEqual({
			source: "social",
			registrations: 1,
			checkedIn: 1,
		});
		expect(findSourceTurnout(turnout, "referral")).toEqual({
			source: "referral",
			registrations: 1,
			checkedIn: 0,
		});
		expect(findSourceTurnout(turnout, "other")).toEqual({
			source: "other",
			registrations: 0,
			checkedIn: 0,
		});
	});

	it('should count registrations as "unknown" when their source is null', () => {
		const registrations = [
			createRegistration({ source: null, checked_in_at: CHECKED_IN }),
			createRegistration({ source: null }),
			createRegistration({ source: "other", checked_in_at: CHECKED_IN }),
		];

		const turnout = computeTurnoutBySource(registrations);

		expect(findSourceTurnout(turnout, "unknown")).toEqual({
			source: "unknown",
			registrations: 2,
			checkedIn: 1,
		});
		expect(findSourceTurnout(turnout, "other")).toEqual({
			source: "other",
			registrations: 1,
			checkedIn: 1,
		});
	});

	it("should add up to the totals when sources are mixed", () => {
		const registrations = [
			createRegistration({ source: "email", checked_in_at: CHECKED_IN }),
			createRegistration({ source: null, checked_in_at: CHECKED_IN }),
			createRegistration({ source: "social" }),
			createRegistration({ source: null }),
		];

		const turnout = computeTurnoutBySource(registrations);

		expect(sumTurnout(turnout, "registrations")).toBe(4);
		expect(sumTurnout(turnout, "checkedIn")).toBe(2);
	});
});

describe("computeTurnoutBySegment", () => {
	it("should return a zero row per segment in a fixed order when there are no registrations", () => {
		const turnout = computeTurnoutBySegment([]);

		expect(turnout).toEqual(
			SEGMENTS.map((segment) => ({ segment, registrations: 0, checkedIn: 0 })),
		);
	});

	it("should count registrations and check-ins per segment when registrations exist", () => {
		const registrations = [
			createRegistration({
				segment: "Working Professionals",
				checked_in_at: CHECKED_IN,
			}),
			createRegistration({ segment: "Working Professionals" }),
			createRegistration({
				segment: "Students & Academicians",
				checked_in_at: CHECKED_IN,
			}),
		];

		const turnout = computeTurnoutBySegment(registrations);

		expect(findSegmentTurnout(turnout, "Working Professionals")).toEqual({
			segment: "Working Professionals",
			registrations: 2,
			checkedIn: 1,
		});
		expect(findSegmentTurnout(turnout, "Students & Academicians")).toEqual({
			segment: "Students & Academicians",
			registrations: 1,
			checkedIn: 1,
		});
		expect(findSegmentTurnout(turnout, "General Public & Communities")).toEqual(
			{
				segment: "General Public & Communities",
				registrations: 0,
				checkedIn: 0,
			},
		);
	});

	it('should count registrations as "unknown" when their segment is null', () => {
		const registrations = [
			createRegistration({ segment: null, checked_in_at: CHECKED_IN }),
			createRegistration({ segment: null }),
			createRegistration({
				segment: "Lifestyle & Hobby Enthusiasts",
				checked_in_at: CHECKED_IN,
			}),
		];

		const turnout = computeTurnoutBySegment(registrations);

		expect(findSegmentTurnout(turnout, "unknown")).toEqual({
			segment: "unknown",
			registrations: 2,
			checkedIn: 1,
		});
		expect(
			findSegmentTurnout(turnout, "Lifestyle & Hobby Enthusiasts"),
		).toEqual({
			segment: "Lifestyle & Hobby Enthusiasts",
			registrations: 1,
			checkedIn: 1,
		});
	});

	it("should add up to the totals when segments are mixed", () => {
		const registrations = [
			createRegistration({
				segment: "Working Professionals",
				checked_in_at: CHECKED_IN,
			}),
			createRegistration({ segment: null, checked_in_at: CHECKED_IN }),
			createRegistration({ segment: "Students & Academicians" }),
			createRegistration({ segment: null }),
		];

		const turnout = computeTurnoutBySegment(registrations);

		expect(sumTurnout(turnout, "registrations")).toBe(4);
		expect(sumTurnout(turnout, "checkedIn")).toBe(2);
	});
});

describe("computeRegistrationsByDay", () => {
	it("should return no rows when the event has no start", () => {
		const registrationsByDay = computeRegistrationsByDay({
			event: { ...DEFAULT_EVENT, starts_at: null },
			registrations: [createRegistration()],
		});

		expect(registrationsByDay).toEqual([]);
	});

	it("should fill the 14 days before the event and the event day when the event has a start", () => {
		const registrationsByDay = computeRegistrationsByDay({
			event: DEFAULT_EVENT,
			registrations: [],
		});

		expect(registrationsByDay).toHaveLength(15);
		expect(registrationsByDay[0]).toEqual({
			date: "2026-12-01",
			daysBeforeEvent: 14,
			registrations: 0,
		});
		expect(registrationsByDay.at(-1)).toEqual({
			date: "2026-12-15",
			daysBeforeEvent: 0,
			registrations: 0,
		});
	});

	it("should count registrations on their sign-up day when they fall inside the window", () => {
		const registrations = [
			createRegistration({ date: "2026-12-10" }),
			createRegistration({ date: "2026-12-10" }),
			createRegistration({ date: "2026-12-14" }),
		];

		const registrationsByDay = computeRegistrationsByDay({
			event: DEFAULT_EVENT,
			registrations,
		});

		const registrationCountOn = (date: string) =>
			registrationsByDay.find((day) => day.date === date)?.registrations;
		expect(registrationCountOn("2026-12-10")).toBe(2);
		expect(registrationCountOn("2026-12-14")).toBe(1);
		expect(registrationCountOn("2026-12-11")).toBe(0);
	});

	it("should keep the 15-day window when a registration is earlier than it", () => {
		const registrations = [createRegistration({ date: "2026-11-20" })];

		const registrationsByDay = computeRegistrationsByDay({
			event: DEFAULT_EVENT,
			registrations,
		});

		expect(registrationsByDay).toHaveLength(15);
		expect(registrationsByDay[0]).toEqual({
			date: "2026-12-01",
			daysBeforeEvent: 14,
			registrations: 0,
		});
		expect(registrationsByDay.at(-1)?.date).toBe("2026-12-15");
	});

	it("should end on the event's local date when its time zone is ahead of UTC", () => {
		const event = { ...DEFAULT_EVENT, timezone: "Pacific/Auckland" };

		const registrationsByDay = computeRegistrationsByDay({
			event,
			registrations: [],
		});

		expect(registrationsByDay.at(-1)?.date).toBe("2026-12-16");
	});
});

describe("computeRegistrationsByDayOfWeek", () => {
	it("should return zero for every weekday from Monday to Sunday when there are no registrations", () => {
		const registrationsByDayOfWeek = computeRegistrationsByDayOfWeek([]);

		expect(registrationsByDayOfWeek).toEqual([
			{ dayOfWeek: "Monday", registrations: 0 },
			{ dayOfWeek: "Tuesday", registrations: 0 },
			{ dayOfWeek: "Wednesday", registrations: 0 },
			{ dayOfWeek: "Thursday", registrations: 0 },
			{ dayOfWeek: "Friday", registrations: 0 },
			{ dayOfWeek: "Saturday", registrations: 0 },
			{ dayOfWeek: "Sunday", registrations: 0 },
		]);
	});

	it("should count registrations on the weekday of their sign-up date when registrations exist", () => {
		const registrations = [
			createRegistration({ date: "2026-12-07" }), // Monday
			createRegistration({ date: "2026-12-14" }), // Monday
			createRegistration({ date: "2026-12-10" }), // Thursday
			createRegistration({ date: "2026-12-13" }), // Sunday
			createRegistration({ date: "2026-12-13" }), // Sunday
			createRegistration({ date: "2026-12-06" }), // Sunday
		];

		const registrationsByDayOfWeek =
			computeRegistrationsByDayOfWeek(registrations);

		expect(registrationsByDayOfWeek).toEqual([
			{ dayOfWeek: "Monday", registrations: 2 },
			{ dayOfWeek: "Tuesday", registrations: 0 },
			{ dayOfWeek: "Wednesday", registrations: 0 },
			{ dayOfWeek: "Thursday", registrations: 1 },
			{ dayOfWeek: "Friday", registrations: 0 },
			{ dayOfWeek: "Saturday", registrations: 0 },
			{ dayOfWeek: "Sunday", registrations: 3 },
		]);
	});
});

describe("computeFeedbackSummary", () => {
	it("should return nulls when there is no feedback", () => {
		expect(computeFeedbackSummary([])).toEqual({
			responseCount: 0,
			avgOverallRating: null,
			wouldAttendAgainRate: null,
		});
	});

	it("should average the overall rating when feedback exists", () => {
		const feedback = [
			createFeedback({ overall_rating: 5 }),
			createFeedback({ overall_rating: 4 }),
			createFeedback({ overall_rating: 3 }),
		];

		const summary = computeFeedbackSummary(feedback);

		expect(summary.responseCount).toBe(3);
		expect(summary.avgOverallRating).toBeCloseTo(4);
	});

	it("should keep a fractional average when the ratings do not divide evenly", () => {
		const feedback = [
			createFeedback({ overall_rating: 5 }),
			createFeedback({ overall_rating: 4 }),
		];

		expect(computeFeedbackSummary(feedback).avgOverallRating).toBeCloseTo(4.5);
	});

	it("should compute the would-attend-again rate over answered responses when some are unanswered", () => {
		const feedback = [
			createFeedback({ overall_rating: 5, would_attend_again: true }),
			createFeedback({ overall_rating: 4, would_attend_again: false }),
			createFeedback({ overall_rating: 3, would_attend_again: true }),
			createFeedback({ overall_rating: 2, would_attend_again: null }),
		];

		const summary = computeFeedbackSummary(feedback);

		expect(summary.responseCount).toBe(4);
		expect(summary.wouldAttendAgainRate).toBeCloseTo(2 / 3);
	});

	it("should return a null rate when nobody answered would-attend-again", () => {
		const feedback = [
			createFeedback({ overall_rating: 5 }),
			createFeedback({ overall_rating: 4 }),
		];

		const summary = computeFeedbackSummary(feedback);

		expect(summary.wouldAttendAgainRate).toBeNull();
		expect(summary.avgOverallRating).toBeCloseTo(4.5);
	});
});

describe("computeEventFigures", () => {
	it("should return zero counts and a null rate when the event has no registrations", () => {
		const figures = computeEventFigures(createFiguresInput());

		expect(figures).toMatchObject({
			registrations: 0,
			attendees: 0,
			attendanceRate: null,
			performanceVsTarget: 0,
			earlierRegistrations: 0,
		});
	});

	it("should count registrations and checked-in attendees when registrations exist", () => {
		const input = createFiguresInput({
			registrations: [
				createRegistration({ checked_in_at: CHECKED_IN }),
				createRegistration({ source: "social" }),
				createRegistration({ source: null, checked_in_at: CHECKED_IN }),
				createRegistration({ source: null }),
			],
		});

		const figures = computeEventFigures(input);

		expect(figures.registrations).toBe(4);
		expect(figures.attendees).toBe(2);
	});

	it("should compute the attendance rate as attendees over registrations when registrations exist", () => {
		const input = createFiguresInput({
			registrations: [
				createRegistration({ checked_in_at: CHECKED_IN }),
				createRegistration({ checked_in_at: CHECKED_IN }),
				createRegistration({ checked_in_at: CHECKED_IN }),
				createRegistration(),
			],
		});

		expect(computeEventFigures(input).attendanceRate).toBeCloseTo(0.75);
	});

	it("should compute performance as attendees over the target when a target is set", () => {
		const input = createFiguresInput({
			event: { target_attendance: 4 },
			registrations: [
				createRegistration({ checked_in_at: CHECKED_IN }),
				createRegistration({ checked_in_at: CHECKED_IN }),
				createRegistration({ checked_in_at: CHECKED_IN }),
			],
		});

		expect(computeEventFigures(input).performanceVsTarget).toBeCloseTo(0.75);
	});

	it("should allow performance above 1 when attendance exceeds the target", () => {
		const input = createFiguresInput({
			event: { target_attendance: 2 },
			registrations: [
				createRegistration({ checked_in_at: CHECKED_IN }),
				createRegistration({ checked_in_at: CHECKED_IN }),
				createRegistration({ checked_in_at: CHECKED_IN }),
			],
		});

		expect(computeEventFigures(input).performanceVsTarget).toBeCloseTo(1.5);
	});

	it("should return a null performance when the target is 0", () => {
		const input = createFiguresInput({
			event: { target_attendance: 0 },
			registrations: [createRegistration({ checked_in_at: CHECKED_IN })],
		});

		expect(computeEventFigures(input).performanceVsTarget).toBeNull();
	});

	it.each([null, 250.5, 0])(
		"should mirror the event revenue when it is %j",
		(revenue) => {
			const input = createFiguresInput({ event: { revenue } });

			expect(computeEventFigures(input).totalRevenue).toBe(revenue);
		},
	);

	it("should include turnout, daily and weekday registrations, and feedback when figures are computed", () => {
		const registrations = [
			createRegistration({
				segment: "Working Professionals",
				checked_in_at: CHECKED_IN,
			}),
			createRegistration({ source: null }),
		];
		const feedback = [createFeedback({ would_attend_again: true })];
		const input = createFiguresInput({ registrations, feedback });

		const figures = computeEventFigures(input);

		expect(figures.turnoutBySource).toEqual(
			computeTurnoutBySource(registrations),
		);
		expect(figures.turnoutBySegment).toEqual(
			computeTurnoutBySegment(registrations),
		);
		expect(figures.registrationsByDay).toEqual(
			computeRegistrationsByDay({ event: input.event, registrations }),
		);
		expect(figures.registrationsByDayOfWeek).toEqual(
			computeRegistrationsByDayOfWeek(registrations),
		);
		expect(figures.feedbackSummary).toEqual(computeFeedbackSummary(feedback));
	});

	it("should count earlier registrations when they were made before the 15-day window", () => {
		const input = createFiguresInput({
			registrations: [
				createRegistration({ date: "2026-11-20" }),
				createRegistration({ date: "2026-11-30" }),
				createRegistration({ date: "2026-12-01" }),
				createRegistration({ date: "2026-12-15" }),
			],
		});

		const figures = computeEventFigures(input);

		expect(figures.earlierRegistrations).toBe(2);
	});

	it("should count no earlier registrations when the event has no start", () => {
		const input = createFiguresInput({
			event: { starts_at: null },
			registrations: [createRegistration({ date: "2026-11-20" })],
		});

		expect(computeEventFigures(input).earlierRegistrations).toBe(0);
	});

	it("should count registrations in the weekday totals when they were made after the event day", () => {
		const input = createFiguresInput({
			registrations: [createRegistration({ date: "2026-12-16" })],
		});

		const figures = computeEventFigures(input);

		expect(figures.registrationsByDayOfWeek).toContainEqual({
			dayOfWeek: "Wednesday",
			registrations: 1,
		});
	});

	it("should match the EventFigures schema when the event has data", () => {
		const input = createFiguresInput({
			event: { target_attendance: 3, revenue: 120 },
			registrations: [
				createRegistration({ checked_in_at: CHECKED_IN }),
				createRegistration({ source: "social", checked_in_at: CHECKED_IN }),
				createRegistration({ source: null }),
			],
			feedback: [
				createFeedback({ overall_rating: 5, would_attend_again: true }),
				createFeedback({ overall_rating: 3 }),
			],
		});

		const figures = computeEventFigures(input);

		expect(EventFiguresSchema.safeParse(figures).success).toBe(true);
	});
});
