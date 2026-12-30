import type { Database, Tables } from "@event-planner/db-types";
import { Constants } from "@event-planner/db-types";
import { createClient } from "@supabase/supabase-js";
import { beforeAll, describe, expect, it } from "vitest";
import { z } from "zod";
import app from "../app.js";
import type { EventFigures, SourceTurnout } from "../figures/schemas.js";
import { EventFiguresSchema } from "../figures/schemas.js";

type FiguresResponse = EventFigures & Pick<Tables<"events">, "name" | "status">;

const FiguresResponseSchema = EventFiguresSchema.extend({
	name: z.string(),
	status: z.enum(Constants.public.Enums.event_status),
}) satisfies z.ZodType<FiguresResponse>;

const CreatedEventSchema = z.object({ id: z.string() });
const CreatedAttendeeSchema = z.object({ registrationId: z.string() });

const EVENT = {
	name: "Spring Meetup",
	startsAt: "2099-01-15T18:00:00+00:00",
	endsAt: "2099-01-15T20:00:00+00:00",
	location: "Community Hall",
	targetAttendance: 10,
	timezone: "Europe/London",
	registrationLink: "https://example.com/register",
} as const;

let organizer: string;
let otherOrganizer: string;

function readEnv(name: string) {
	const value = process.env[name];
	if (value === undefined) throw new Error(`${name} is not set`);
	return value;
}

function createSupabaseClient(key: string) {
	return createClient<Database>(readEnv("SUPABASE_URL"), key, {
		auth: { persistSession: false, autoRefreshToken: false },
	});
}

function createAdminClient() {
	return createSupabaseClient(readEnv("SUPABASE_SECRET_KEY"));
}

async function signInGuest() {
	const { data, error } = await createSupabaseClient(
		readEnv("SUPABASE_PUBLISHABLE_KEY"),
	).auth.signInAnonymously();
	if (error || !data.session) throw new Error(`Sign-in failed: ${error}`);
	return data.session.access_token;
}

type RequestInput = Readonly<{
	token: string;
	method: "GET" | "POST" | "DELETE";
	path: string;
	body?: unknown;
}>;

function request({ token, method, path, body }: RequestInput) {
	return app.request(path, {
		method,
		headers: {
			Authorization: `Bearer ${token}`,
			"Content-Type": "application/json",
		},
		body: body === undefined ? undefined : JSON.stringify(body),
	});
}

async function createEvent(token: string) {
	const response = await request({
		token,
		method: "POST",
		path: "/api/events",
		body: EVENT,
	});
	expect(response.status).toBe(201);
	const { id } = CreatedEventSchema.parse(await response.json());
	const published = await request({
		token,
		method: "POST",
		path: `/api/events/${id}/publish`,
		body: EVENT,
	});
	expect(published.status).toBe(200);
	return id;
}

type AddAttendeeInput = Readonly<{
	eventId: string;
	body: unknown;
}>;

async function addAttendee({ eventId, body }: AddAttendeeInput) {
	const response = await request({
		token: organizer,
		method: "POST",
		path: `/api/events/${eventId}/registrations`,
		body,
	});
	expect(response.status).toBe(201);
	return CreatedAttendeeSchema.parse(await response.json()).registrationId;
}

type CheckInInput = Readonly<{
	eventId: string;
	registrationId: string;
}>;

async function checkIn({ eventId, registrationId }: CheckInInput) {
	const response = await request({
		token: organizer,
		method: "POST",
		path: `/api/events/${eventId}/registrations/${registrationId}/check-in`,
	});
	expect(response.status).toBe(200);
}

async function readFigures(eventId: string): Promise<FiguresResponse> {
	const response = await request({
		token: organizer,
		method: "GET",
		path: `/api/events/${eventId}/figures`,
	});
	expect(response.status).toBe(200);
	return FiguresResponseSchema.parse(await response.json());
}

function turnoutBySource(figures: EventFigures) {
	return Object.fromEntries(
		figures.turnoutBySource.map((turnout) => [
			turnout.source,
			[turnout.registrations, turnout.checkedIn],
		]),
	);
}

function turnoutBySegment(figures: EventFigures) {
	return Object.fromEntries(
		figures.turnoutBySegment.map((turnout) => [
			turnout.segment,
			[turnout.registrations, turnout.checkedIn],
		]),
	);
}

function sumTurnout(
	turnout: ReadonlyArray<Pick<SourceTurnout, "registrations" | "checkedIn">>,
	field: "registrations" | "checkedIn",
) {
	return turnout.reduce((total, row) => total + row[field], 0);
}

beforeAll(async () => {
	[organizer, otherOrganizer] = await Promise.all([
		signInGuest(),
		signInGuest(),
	]);
});

describe("GET /api/events/:id/figures", () => {
	it("should return 401 when no token is sent", async () => {
		const response = await app.request(
			"/api/events/00000000-0000-0000-0000-000000000000/figures",
		);

		expect(response.status).toBe(401);
	});

	it("should return 404 when the event is unknown, the ID is invalid, or another organizer asks", async () => {
		const eventId = await createEvent(organizer);
		const attempts = [
			{ token: organizer, eventId: "00000000-0000-0000-0000-000000000000" },
			{ token: organizer, eventId: "nope" },
			{ token: otherOrganizer, eventId },
		];

		for (const attempt of attempts) {
			const response = await request({
				token: attempt.token,
				method: "GET",
				path: `/api/events/${attempt.eventId}/figures`,
			});
			expect(response.status).toBe(404);
		}
	});

	it("should show every source and segment with zero counts when the event has no attendees", async () => {
		const eventId = await createEvent(organizer);

		const figures = await readFigures(eventId);

		expect(figures).toMatchObject({
			name: "Spring Meetup",
			status: "upcoming",
			registrations: 0,
			attendees: 0,
			attendanceRate: null,
			performanceVsTarget: 0,
			totalRevenue: null,
			earlierRegistrations: 0,
			feedbackSummary: {
				responseCount: 0,
				avgOverallRating: null,
				wouldAttendAgainRate: null,
			},
		});
		expect(figures.turnoutBySource.map((turnout) => turnout.source)).toEqual([
			"email",
			"social",
			"referral",
			"other",
			"unknown",
		]);
		expect(turnoutBySource(figures)).toEqual({
			email: [0, 0],
			social: [0, 0],
			referral: [0, 0],
			other: [0, 0],
			unknown: [0, 0],
		});
		expect(figures.turnoutBySegment.map((turnout) => turnout.segment)).toEqual([
			"Working Professionals",
			"Students & Academicians",
			"Entrepreneurs & Business Leaders",
			"Arts, Music & Entertainment Enthusiasts",
			"Lifestyle & Hobby Enthusiasts",
			"General Public & Communities",
			"unknown",
		]);
		expect(turnoutBySegment(figures)).toEqual({
			"Working Professionals": [0, 0],
			"Students & Academicians": [0, 0],
			"Entrepreneurs & Business Leaders": [0, 0],
			"Arts, Music & Entertainment Enthusiasts": [0, 0],
			"Lifestyle & Hobby Enthusiasts": [0, 0],
			"General Public & Communities": [0, 0],
			unknown: [0, 0],
		});
		expect(figures.registrationsByDay).toHaveLength(15);
		expect(figures.registrationsByDay[0]?.daysBeforeEvent).toBe(14);
		expect(figures.registrationsByDay.at(-1)).toMatchObject({
			daysBeforeEvent: 0,
			registrations: 0,
		});
		expect(figures.registrationsByDayOfWeek).toEqual([
			{ dayOfWeek: "Monday", registrations: 0 },
			{ dayOfWeek: "Tuesday", registrations: 0 },
			{ dayOfWeek: "Wednesday", registrations: 0 },
			{ dayOfWeek: "Thursday", registrations: 0 },
			{ dayOfWeek: "Friday", registrations: 0 },
			{ dayOfWeek: "Saturday", registrations: 0 },
			{ dayOfWeek: "Sunday", registrations: 0 },
		]);
	});

	it("should count registrations and check-ins per segment when attendees are added", async () => {
		const eventId = await createEvent(organizer);
		const firstProfessional = await addAttendee({
			eventId,
			body: { name: "A", segment: "Working Professionals" },
		});
		await addAttendee({
			eventId,
			body: { name: "B", segment: "Working Professionals" },
		});
		const student = await addAttendee({
			eventId,
			body: { name: "C", segment: "Students & Academicians" },
		});
		const unknownSegment = await addAttendee({ eventId, body: { name: "D" } });
		await checkIn({ eventId, registrationId: firstProfessional });
		await checkIn({ eventId, registrationId: student });
		await checkIn({ eventId, registrationId: unknownSegment });

		const figures = await readFigures(eventId);

		expect(turnoutBySegment(figures)).toMatchObject({
			"Working Professionals": [2, 1],
			"Students & Academicians": [1, 1],
			unknown: [1, 1],
		});
		expect(sumTurnout(figures.turnoutBySegment, "registrations")).toBe(
			figures.registrations,
		);
		expect(sumTurnout(figures.turnoutBySegment, "checkedIn")).toBe(
			figures.attendees,
		);
	});

	it("should count registrations and check-ins per source when attendees are added", async () => {
		const eventId = await createEvent(organizer);
		const emailAttendee = await addAttendee({
			eventId,
			body: { name: "A", source: "email" },
		});
		await addAttendee({ eventId, body: { name: "B", source: "email" } });
		const socialAttendee = await addAttendee({
			eventId,
			body: { name: "C", source: "social" },
		});
		const unknownSource = await addAttendee({ eventId, body: { name: "D" } });
		await addAttendee({ eventId, body: { name: "E" } });
		await checkIn({ eventId, registrationId: emailAttendee });
		await checkIn({ eventId, registrationId: socialAttendee });
		await checkIn({ eventId, registrationId: unknownSource });

		const figures = await readFigures(eventId);

		expect(turnoutBySource(figures)).toEqual({
			email: [2, 1],
			social: [1, 1],
			referral: [0, 0],
			other: [0, 0],
			unknown: [2, 1],
		});
		expect(figures).toMatchObject({
			registrations: 5,
			attendees: 3,
			attendanceRate: 0.6,
			performanceVsTarget: 0.3,
		});
		expect(sumTurnout(figures.turnoutBySource, "registrations")).toBe(
			figures.registrations,
		);
		expect(sumTurnout(figures.turnoutBySource, "checkedIn")).toBe(
			figures.attendees,
		);
		expect(figures.registrationsByDayOfWeek).toHaveLength(7);
		expect(
			figures.registrationsByDayOfWeek.reduce(
				(totalRegistrations, weekdayRegistrations) =>
					totalRegistrations + weekdayRegistrations.registrations,
				0,
			),
		).toBe(figures.registrations);
	});

	it("should count registrations as earlier when they were made before the 15-day window", async () => {
		const eventId = await createEvent(organizer);
		await addAttendee({ eventId, body: { name: "A" } });
		await addAttendee({ eventId, body: { name: "B" } });

		const figures = await readFigures(eventId);

		expect(figures.earlierRegistrations).toBe(2);
		expect(figures.registrationsByDay).toHaveLength(15);
	});

	it("should drop the attendee count when a check-in is undone", async () => {
		const eventId = await createEvent(organizer);
		const registrationId = await addAttendee({ eventId, body: { name: "A" } });
		await checkIn({ eventId, registrationId });

		await request({
			token: organizer,
			method: "DELETE",
			path: `/api/events/${eventId}/registrations/${registrationId}/check-in`,
		});

		expect(await readFigures(eventId)).toMatchObject({ attendees: 0 });
	});

	it("should return no performance when the target is 0", async () => {
		const eventId = await createEvent(organizer);
		const zeroed = await createAdminClient()
			.from("events")
			.update({ target_attendance: 0 })
			.eq("id", eventId);
		expect(zeroed.error).toBeNull();
		const registrationId = await addAttendee({ eventId, body: { name: "A" } });
		await checkIn({ eventId, registrationId });

		expect(await readFigures(eventId)).toMatchObject({
			attendees: 1,
			performanceVsTarget: null,
		});
	});

	it("should include the revenue when the event is completed", async () => {
		const eventId = await createEvent(organizer);
		const { error } = await createAdminClient()
			.from("events")
			.update({ status: "completed", revenue: 240 })
			.eq("id", eventId);
		expect(error).toBeNull();

		expect(await readFigures(eventId)).toMatchObject({
			status: "completed",
			totalRevenue: 240,
		});
	});

	it("should summarise feedback when responses exist", async () => {
		const eventId = await createEvent(organizer);
		const firstAttendee = await addAttendee({ eventId, body: { name: "A" } });
		const secondAttendee = await addAttendee({
			eventId,
			body: { name: "B" },
		});
		const { error } = await createAdminClient()
			.from("event_feedback")
			.insert([
				{
					event_id: eventId,
					registration_id: firstAttendee,
					overall_rating: 5,
					would_attend_again: true,
				},
				{
					event_id: eventId,
					registration_id: secondAttendee,
					overall_rating: 3,
					would_attend_again: false,
				},
			]);
		expect(error).toBeNull();

		const figures = await readFigures(eventId);

		expect(figures.feedbackSummary).toEqual({
			responseCount: 2,
			avgOverallRating: 4,
			wouldAttendAgainRate: 0.5,
		});
	});

	it("should count every registration when there are more than 1000", async () => {
		const eventId = await createEvent(organizer);
		const rows = Array.from({ length: 1005 }, (_, index) => ({
			event_id: eventId,
			registration_id: `R${String(index).padStart(5, "0")}`,
			date: "2026-01-01",
			name: `Person ${index}`,
			source: index % 2 === 0 ? ("email" as const) : null,
			checked_in_at: index < 1002 ? "2026-01-10T18:30:00+00:00" : null,
		}));
		for (let start = 0; start < rows.length; start += 500) {
			const { error } = await createAdminClient()
				.from("registrations")
				.insert(rows.slice(start, start + 500));
			expect(error).toBeNull();
		}

		const figures = await readFigures(eventId);

		expect(figures.registrations).toBe(1005);
		expect(figures.attendees).toBe(1002);
		expect(turnoutBySource(figures)).toMatchObject({
			email: [503, 501],
			unknown: [502, 501],
		});
		expect(figures.registrationsByDayOfWeek).toContainEqual({
			dayOfWeek: "Thursday",
			registrations: 1005,
		});
	});
});
