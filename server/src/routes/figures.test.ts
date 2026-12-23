import { createClient } from "@supabase/supabase-js";
import { beforeAll, describe, expect, it } from "vitest";
import app from "../app.js";

type Turnout = { source: string; registrations: number; checkedIn: number };
type Figures = {
	registrations: number;
	attendees: number;
	attendanceRate: number | null;
	performanceVsTarget: number | null;
	totalRevenue: number | null;
	turnoutBySource: Turnout[];
	feedbackSummary: {
		responseCount: number;
		avgOverallRating: number | null;
		wouldAttendAgainRate: number | null;
	};
};

const event = {
	name: "Spring Meetup",
	startsAt: "2099-01-15T18:00:00+00:00",
	endsAt: "2099-01-15T20:00:00+00:00",
	location: "Community Hall",
	targetAttendance: 10,
	timezone: "Europe/London",
	registrationLink: "https://example.com/register",
};

function client(key: string) {
	return createClient(process.env.SUPABASE_URL as string, key, {
		auth: { persistSession: false, autoRefreshToken: false },
	});
}

const admin = () => client(process.env.SUPABASE_SECRET_KEY as string);

async function signInGuest() {
	const { data, error } = await client(
		process.env.SUPABASE_PUBLISHABLE_KEY as string,
	).auth.signInAnonymously();
	if (error || !data.session) throw new Error(`Sign-in failed: ${error}`);
	return data.session.access_token;
}

function request(token: string, method: string, path: string, body?: unknown) {
	return app.request(path, {
		method,
		headers: {
			Authorization: `Bearer ${token}`,
			"Content-Type": "application/json",
		},
		body: body === undefined ? undefined : JSON.stringify(body),
	});
}

async function createEvent(token: string, overrides = {}) {
	const body = { ...event, ...overrides };
	const res = await request(token, "POST", "/api/events", body);
	expect(res.status).toBe(201);
	const id = ((await res.json()) as { id: string }).id;
	const published = await request(
		token,
		"POST",
		`/api/events/${id}/publish`,
		body,
	);
	expect(published.status).toBe(200);
	return id;
}

async function addAttendee(token: string, id: string, body: unknown) {
	const res = await request(
		token,
		"POST",
		`/api/events/${id}/registrations`,
		body,
	);
	expect(res.status).toBe(201);
	return ((await res.json()) as { registrationId: string }).registrationId;
}

async function checkIn(token: string, id: string, code: string) {
	const res = await request(
		token,
		"POST",
		`/api/events/${id}/registrations/${code}/check-in`,
	);
	expect(res.status).toBe(200);
}

async function figures(token: string, id: string) {
	const res = await request(token, "GET", `/api/events/${id}/figures`);
	expect(res.status).toBe(200);
	return (await res.json()) as Figures;
}

const bySource = (f: Figures) =>
	Object.fromEntries(
		f.turnoutBySource.map((t) => [t.source, [t.registrations, t.checkedIn]]),
	);

let organizer: string;
let other: string;

beforeAll(async () => {
	[organizer, other] = await Promise.all([signInGuest(), signInGuest()]);
});

describe("GET /api/events/:id/figures", () => {
	it("needs a token", async () => {
		const res = await app.request(
			"/api/events/00000000-0000-0000-0000-000000000000/figures",
		);
		expect(res.status).toBe(401);
	});

	it("does not find an unknown event, a bad ID or another organizer's event", async () => {
		const id = await createEvent(organizer);
		for (const [token, path] of [
			[organizer, "00000000-0000-0000-0000-000000000000"],
			[organizer, "nope"],
			[other, id],
		] as const) {
			const res = await request(token, "GET", `/api/events/${path}/figures`);
			expect(res.status).toBe(404);
		}
	});

	it("shows every source, including unknown, for an event with no attendees", async () => {
		const f = await figures(organizer, await createEvent(organizer));
		expect(f).toMatchObject({
			registrations: 0,
			attendees: 0,
			attendanceRate: null,
			performanceVsTarget: 0,
			totalRevenue: null,
			feedbackSummary: {
				responseCount: 0,
				avgOverallRating: null,
				wouldAttendAgainRate: null,
			},
		});
		expect(f.turnoutBySource.map((t) => t.source)).toEqual([
			"email",
			"social",
			"referral",
			"other",
			"unknown",
		]);
		expect(bySource(f)).toEqual({
			email: [0, 0],
			social: [0, 0],
			referral: [0, 0],
			other: [0, 0],
			unknown: [0, 0],
		});
	});

	it("counts registrations and check-ins per source, and the totals match", async () => {
		const id = await createEvent(organizer);
		const a = await addAttendee(organizer, id, { name: "A", source: "email" });
		await addAttendee(organizer, id, { name: "B", source: "email" });
		const c = await addAttendee(organizer, id, { name: "C", source: "social" });
		const d = await addAttendee(organizer, id, { name: "D" });
		await addAttendee(organizer, id, { name: "E" });
		await checkIn(organizer, id, a);
		await checkIn(organizer, id, c);
		await checkIn(organizer, id, d);

		const f = await figures(organizer, id);
		expect(bySource(f)).toEqual({
			email: [2, 1],
			social: [1, 1],
			referral: [0, 0],
			other: [0, 0],
			unknown: [2, 1],
		});
		expect(f).toMatchObject({
			registrations: 5,
			attendees: 3,
			attendanceRate: 0.6,
			performanceVsTarget: 0.3,
		});
		const sum = (key: "registrations" | "checkedIn") =>
			f.turnoutBySource.reduce((total, t) => total + t[key], 0);
		expect(sum("registrations")).toBe(f.registrations);
		expect(sum("checkedIn")).toBe(f.attendees);
	});

	it("follows an undone check-in", async () => {
		const id = await createEvent(organizer);
		const a = await addAttendee(organizer, id, { name: "A" });
		await checkIn(organizer, id, a);
		await request(
			organizer,
			"DELETE",
			`/api/events/${id}/registrations/${a}/check-in`,
		);
		expect(await figures(organizer, id)).toMatchObject({ attendees: 0 });
	});

	it("has no performance against a target of 0", async () => {
		const id = await createEvent(organizer);
		const zeroed = await admin()
			.from("events")
			.update({ target_attendance: 0 })
			.eq("id", id);
		expect(zeroed.error).toBeNull();
		const a = await addAttendee(organizer, id, { name: "A" });
		await checkIn(organizer, id, a);
		expect(await figures(organizer, id)).toMatchObject({
			attendees: 1,
			performanceVsTarget: null,
		});
	});

	it("includes the revenue once the event is completed", async () => {
		const id = await createEvent(organizer);
		const { error } = await admin()
			.from("events")
			.update({ status: "completed", revenue: 240 })
			.eq("id", id);
		expect(error).toBeNull();
		expect(await figures(organizer, id)).toMatchObject({ totalRevenue: 240 });
	});

	it("summarises feedback", async () => {
		const id = await createEvent(organizer);
		const a = await addAttendee(organizer, id, { name: "A" });
		const b = await addAttendee(organizer, id, { name: "B" });
		const { error } = await admin()
			.from("event_feedback")
			.insert([
				{
					event_id: id,
					registration_id: a,
					overall_rating: 5,
					would_attend_again: true,
				},
				{
					event_id: id,
					registration_id: b,
					overall_rating: 3,
					would_attend_again: false,
				},
			]);
		expect(error).toBeNull();
		expect((await figures(organizer, id)).feedbackSummary).toEqual({
			responseCount: 2,
			avgOverallRating: 4,
			wouldAttendAgainRate: 0.5,
		});
	});

	it("counts past the 1000-row limit of a single request", async () => {
		const id = await createEvent(organizer);
		const rows = Array.from({ length: 1005 }, (_, i) => ({
			event_id: id,
			registration_id: `R${String(i).padStart(5, "0")}`,
			date: "2026-01-01",
			name: `Person ${i}`,
			source: i % 2 === 0 ? ("email" as const) : null,
			checked_in_at: i < 1002 ? "2026-01-10T18:30:00+00:00" : null,
		}));
		for (let i = 0; i < rows.length; i += 500) {
			const { error } = await admin()
				.from("registrations")
				.insert(rows.slice(i, i + 500));
			expect(error).toBeNull();
		}

		const f = await figures(organizer, id);
		expect(f.registrations).toBe(1005);
		expect(f.attendees).toBe(1002);
		expect(bySource(f)).toMatchObject({
			email: [503, 501],
			unknown: [502, 501],
		});
	});
});
