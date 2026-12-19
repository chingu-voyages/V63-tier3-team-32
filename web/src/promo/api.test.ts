import { beforeEach, describe, expect, it, vi } from "vitest";

const getEvent = vi.hoisted(() => vi.fn());

vi.mock("../api", () => ({
	client: {
		api: {
			events: {
				":id": {
					$get: getEvent,
				},
			},
		},
	},
}));

import { fetchEventInformation, toEventInformation } from "./api";

function jsonResponse(body: unknown, status = 200) {
	return {
		ok: status >= 200 && status < 300,
		status,
		json: () => Promise.resolve(body),
	};
}

/** Same shape as GET /api/events/:id (toEvent), including unused extra fields. */
const eventResponseBody = {
	id: "16fd2706-8baf-433b-82eb-8c7fada847da",
	name: "Spring Meetup",
	startsAt: "2026-12-10T18:30:00+00:00",
	endsAt: "2026-12-10T20:30:00+00:00",
	timezone: "Europe/London",
	location: "Community Hall",
	description: "An evening of talks",
	category: "tech",
	format: "hybrid",
	targetAttendance: 80,
	ticketPrice: 12.5,
	registrationLink: "https://example.com/register",
	status: "upcoming",
	revenue: null,
	createdAt: "2026-01-01T00:00:00+00:00",
	updatedAt: "2026-01-01T00:00:00+00:00",
};

describe("toEventInformation", () => {
	it("formats startsAt into date and time in the event timezone", () => {
		expect(toEventInformation(eventResponseBody)).toEqual({
			name: "Spring Meetup",
			date: "Thursday, 10 December 2026",
			time: "18:30",
			location: "Community Hall",
			registrationLink: "https://example.com/register",
		});
	});

	it("shifts time when the event timezone is not UTC", () => {
		expect(
			toEventInformation({
				...eventResponseBody,
				timezone: "America/New_York",
			}).time,
		).toBe("13:30");
	});

	it("does not invent date or time when startsAt is missing", () => {
		expect(
			toEventInformation({ ...eventResponseBody, startsAt: null }).date,
		).toBe("—");
		expect(
			toEventInformation({ ...eventResponseBody, startsAt: null }).time,
		).toBe("—");
	});
});

describe("fetchEventInformation", () => {
	beforeEach(() => {
		getEvent.mockReset();
	});

	it("maps a GET /api/events/:id body onto Event facts", async () => {
		getEvent.mockResolvedValue(jsonResponse(eventResponseBody));

		await expect(
			fetchEventInformation("16fd2706-8baf-433b-82eb-8c7fada847da"),
		).resolves.toEqual({
			name: "Spring Meetup",
			date: "Thursday, 10 December 2026",
			time: "18:30",
			location: "Community Hall",
			registrationLink: "https://example.com/register",
		});
		expect(getEvent).toHaveBeenCalledWith({
			param: { id: "16fd2706-8baf-433b-82eb-8c7fada847da" },
		});
	});

	it("accepts a timestamptz value returned as UTC Z", async () => {
		getEvent.mockResolvedValue(
			jsonResponse({
				...eventResponseBody,
				startsAt: "2026-12-10T18:30:00.000Z",
			}),
		);

		await expect(
			fetchEventInformation("16fd2706-8baf-433b-82eb-8c7fada847da"),
		).resolves.toMatchObject({
			date: "Thursday, 10 December 2026",
			time: "18:30",
		});
	});

	it("returns placeholders when the event is missing", async () => {
		getEvent.mockResolvedValue(
			jsonResponse({ error: { code: "not_found" } }, 404),
		);

		await expect(
			fetchEventInformation("16fd2706-8baf-433b-82eb-8c7fada847da"),
		).resolves.toEqual({
			name: "Event",
			date: "—",
			time: "—",
			location: "—",
			registrationLink: null,
		});
	});
});
