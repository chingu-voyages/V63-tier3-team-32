import { describe, expect, it } from "vitest";
import {
	computeEventFigures,
	computeFeedbackSummary,
	computeTurnoutBySource,
	type FiguresFeedback,
	type FiguresInput,
	type FiguresRegistration,
} from "./figures.js";
import { EventFiguresSchema, SOURCES } from "./schemas.js";

const CHECKED_IN = "2026-12-01T18:05:00Z";

function reg(
	source: FiguresRegistration["source"],
	checkedIn: boolean,
): FiguresRegistration {
	return { source, checked_in_at: checkedIn ? CHECKED_IN : null };
}

function fb(
	overall_rating: number,
	would_attend_again: boolean | null = null,
): FiguresFeedback {
	return { overall_rating, would_attend_again };
}

function input(overrides: Partial<FiguresInput> = {}): FiguresInput {
	return {
		event: { target_attendance: 10, revenue: null },
		registrations: [],
		feedback: [],
		...overrides,
	};
}

function row(
	turnout: ReturnType<typeof computeTurnoutBySource>,
	source: string,
) {
	return turnout.find((r) => r.source === source);
}

describe("computeTurnoutBySource", () => {
	it("returns one row per source, in a fixed order, even with no registrations", () => {
		const turnout = computeTurnoutBySource([]);
		expect(turnout.map((r) => r.source)).toEqual([...SOURCES]);
		for (const r of turnout) {
			expect(r).toMatchObject({ registrations: 0, checkedIn: 0 });
		}
	});

	it("counts registrations and check-ins per source", () => {
		const turnout = computeTurnoutBySource([
			reg("email", true),
			reg("email", false),
			reg("social", true),
			reg("referral", false),
		]);
		expect(row(turnout, "email")).toEqual({
			source: "email",
			registrations: 2,
			checkedIn: 1,
		});
		expect(row(turnout, "social")).toEqual({
			source: "social",
			registrations: 1,
			checkedIn: 1,
		});
		expect(row(turnout, "referral")).toEqual({
			source: "referral",
			registrations: 1,
			checkedIn: 0,
		});
		expect(row(turnout, "other")).toEqual({
			source: "other",
			registrations: 0,
			checkedIn: 0,
		});
	});

	it('counts a null source as "unknown"', () => {
		const turnout = computeTurnoutBySource([
			reg(null, true),
			reg(null, false),
			reg("other", true),
		]);
		expect(row(turnout, "unknown")).toEqual({
			source: "unknown",
			registrations: 2,
			checkedIn: 1,
		});
		expect(row(turnout, "other")).toEqual({
			source: "other",
			registrations: 1,
			checkedIn: 1,
		});
	});

	it("adds up to the total registrations and check-ins", () => {
		const regs = [
			reg("email", true),
			reg(null, true),
			reg("social", false),
			reg(null, false),
		];
		const turnout = computeTurnoutBySource(regs);
		expect(turnout.reduce((n, r) => n + r.registrations, 0)).toBe(4);
		expect(turnout.reduce((n, r) => n + r.checkedIn, 0)).toBe(2);
	});
});

describe("computeFeedbackSummary", () => {
	it("returns nulls when there is no feedback", () => {
		expect(computeFeedbackSummary([])).toEqual({
			responseCount: 0,
			avgOverallRating: null,
			wouldAttendAgainRate: null,
		});
	});

	it("averages the overall rating", () => {
		const summary = computeFeedbackSummary([fb(5), fb(4), fb(3)]);
		expect(summary.responseCount).toBe(3);
		expect(summary.avgOverallRating).toBeCloseTo(4);
	});

	it("keeps a non-integer average", () => {
		expect(computeFeedbackSummary([fb(5), fb(4)]).avgOverallRating).toBeCloseTo(
			4.5,
		);
	});

	it("computes the would-attend-again rate over answered responses only", () => {
		const summary = computeFeedbackSummary([
			fb(5, true),
			fb(4, false),
			fb(3, true),
			fb(2, null),
		]);
		expect(summary.responseCount).toBe(4);
		expect(summary.wouldAttendAgainRate).toBeCloseTo(2 / 3);
	});

	it("returns a null rate when nobody answered would-attend-again", () => {
		const summary = computeFeedbackSummary([fb(5, null), fb(4, null)]);
		expect(summary.wouldAttendAgainRate).toBeNull();
		expect(summary.avgOverallRating).toBeCloseTo(4.5);
	});
});

describe("computeEventFigures", () => {
	it("handles an event with no registrations", () => {
		const figures = computeEventFigures(input());
		expect(figures.registrations).toBe(0);
		expect(figures.attendees).toBe(0);
		expect(figures.attendanceRate).toBeNull();
		expect(figures.performanceVsTarget).toBe(0);
	});

	it("counts registrations and checked-in attendees", () => {
		const figures = computeEventFigures(
			input({
				registrations: [
					reg("email", true),
					reg("social", false),
					reg(null, true),
					reg(null, false),
				],
			}),
		);
		expect(figures.registrations).toBe(4);
		expect(figures.attendees).toBe(2);
	});

	it("computes the attendance rate as attendees / registrations", () => {
		const figures = computeEventFigures(
			input({
				registrations: [
					reg("email", true),
					reg("email", true),
					reg("email", true),
					reg("email", false),
				],
			}),
		);
		expect(figures.attendanceRate).toBeCloseTo(0.75);
	});

	it("computes performance vs target as attendees / target_attendance", () => {
		const figures = computeEventFigures(
			input({
				event: { target_attendance: 4, revenue: null },
				registrations: [
					reg("email", true),
					reg("email", true),
					reg("email", true),
				],
			}),
		);
		expect(figures.performanceVsTarget).toBeCloseTo(0.75);
	});

	it("allows performance above the target", () => {
		const figures = computeEventFigures(
			input({
				event: { target_attendance: 2, revenue: null },
				registrations: [
					reg("email", true),
					reg("email", true),
					reg("email", true),
				],
			}),
		);
		expect(figures.performanceVsTarget).toBeCloseTo(1.5);
	});

	it("returns a null performance when the target is 0", () => {
		const figures = computeEventFigures(
			input({
				event: { target_attendance: 0, revenue: null },
				registrations: [reg("email", true)],
			}),
		);
		expect(figures.performanceVsTarget).toBeNull();
	});

	it("mirrors the event revenue, null until it is entered", () => {
		expect(computeEventFigures(input()).totalRevenue).toBeNull();
		expect(
			computeEventFigures(
				input({ event: { target_attendance: 10, revenue: 250.5 } }),
			).totalRevenue,
		).toBe(250.5);
		expect(
			computeEventFigures(
				input({ event: { target_attendance: 10, revenue: 0 } }),
			).totalRevenue,
		).toBe(0);
	});

	it("includes turnout by source and the feedback summary", () => {
		const regs = [reg("email", true), reg(null, false)];
		const feedback = [fb(4, true)];
		const figures = computeEventFigures(
			input({ registrations: regs, feedback }),
		);
		expect(figures.turnoutBySource).toEqual(computeTurnoutBySource(regs));
		expect(figures.feedbackSummary).toEqual(computeFeedbackSummary(feedback));
	});

	it("matches the EventFigures schema", () => {
		const figures = computeEventFigures(
			input({
				event: { target_attendance: 3, revenue: 120 },
				registrations: [
					reg("email", true),
					reg("social", true),
					reg(null, false),
				],
				feedback: [fb(5, true), fb(3, null)],
			}),
		);
		expect(EventFiguresSchema.safeParse(figures).success).toBe(true);
	});
});
