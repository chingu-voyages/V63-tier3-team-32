import type { Tables } from "@event-planner/db-types";
import { describe, expect, it } from "vitest";
import {
	getEventPromotionDetails,
	verifyDraftGenerationInputDetails,
} from "./mapping.js";
import {
	DEFAULT_PROMO_PREFERENCES,
	PromoDraftOutputSchema,
} from "./schemas.js";

function event(overrides: Partial<Tables<"events">> = {}): Tables<"events"> {
	return {
		id: "11111111-1111-1111-1111-111111111111",
		organizer_id: "22222222-2222-2222-2222-222222222222",
		name: "Spring Meetup",
		starts_at: "2026-04-10T18:00:00+00:00",
		ends_at: "2026-04-10T20:00:00+00:00",
		timezone: "Europe/London",
		location: "Community Hall",
		description: null,
		category: "others",
		format: "in_person",
		target_attendance: 10,
		ticket_price: 0,
		registration_link: "https://example.com/register",
		status: "upcoming",
		revenue: null,
		created_at: "2026-03-01T00:00:00+00:00",
		updated_at: "2026-03-01T00:00:00+00:00",
		...overrides,
	};
}

function brief(
	overrides: Partial<Tables<"promo_briefs">> = {},
): Tables<"promo_briefs"> {
	return {
		id: "33333333-3333-3333-3333-333333333333",
		event_id: "11111111-1111-1111-1111-111111111111",
		date: "2026-04-01",
		audience: "Working Professionals",
		purpose: "Event Updates & Announcements",
		tone: "Professional & Polite",
		call_to_action: "Save your seat",
		created_at: "2026-03-02T00:00:00+00:00",
		updated_at: "2026-03-02T00:00:00+00:00",
		...overrides,
	};
}

describe("verifyDraftGenerationInputDetails", () => {
	it("accepts a complete event", () => {
		expect(verifyDraftGenerationInputDetails(event())).toEqual({ ok: true });
	});

	it("lists every missing gate field", () => {
		expect(
			verifyDraftGenerationInputDetails(
				event({
					starts_at: null,
					ends_at: "",
					registration_link: "   ",
				}),
			),
		).toEqual({
			ok: false,
			missing: ["startsAt", "endsAt", "registrationLink"],
		});
	});

	it("does not invent missing event details", () => {
		const result = verifyDraftGenerationInputDetails(
			event({ registration_link: null }),
		);
		expect(result).toEqual({
			ok: false,
			missing: ["registrationLink"],
		});
	});
});

describe("getEventPromotionDetails", () => {
	it("maps a brief and event details", () => {
		expect(getEventPromotionDetails(event(), brief())).toEqual({
			preferences: {
				promoDate: "2026-04-01",
				audience: "Working Professionals",
				purpose: "Event Updates & Announcements",
				tone: "Professional & Polite",
				callToAction: "Save your seat",
			},
			name: "Spring Meetup",
			startsAt: "2026-04-10T18:00:00+00:00",
			endsAt: "2026-04-10T20:00:00+00:00",
			timezone: "Europe/London",
			location: "Community Hall",
			description: null,
			registrationLink: "https://example.com/register",
		});
	});

	it("uses default preferences and today's UTC date when the brief is missing", () => {
		const input = getEventPromotionDetails(
			event({ description: "A talk" }),
			null,
		);
		expect(input.preferences).toEqual({
			...DEFAULT_PROMO_PREFERENCES,
			promoDate: new Date().toISOString().slice(0, 10),
		});
		expect(input.description).toBe("A talk");
	});

	it("throws instead of fabricating incomplete event details", () => {
		expect(() =>
			getEventPromotionDetails(event({ starts_at: null }), null),
		).toThrow(/startsAt/);
	});
});

describe("PromoDraftOutputSchema", () => {
	it("requires non-empty trimmed draft fields", () => {
		expect(
			PromoDraftOutputSchema.parse({
				emailSubject: "  Join us  ",
				emailBody: "Come to the meetup.",
				socialCaption: "See you there",
			}),
		).toEqual({
			emailSubject: "Join us",
			emailBody: "Come to the meetup.",
			socialCaption: "See you there",
		});
		expect(
			PromoDraftOutputSchema.safeParse({
				emailSubject: "",
				emailBody: "Body",
				socialCaption: "Caption",
			}).success,
		).toBe(false);
	});
});
