import { createClient } from "@supabase/supabase-js";
import { beforeAll, describe, expect, it } from "vitest";
import app from "../app.js";

const event = {
	name: "Spring Meetup",
	startsAt: "2099-01-15T18:00:00+00:00",
	endsAt: "2099-01-15T20:00:00+00:00",
	location: "Community Hall",
	targetAttendance: 10,
	timezone: "Europe/London",
	registrationLink: "https://example.com/register",
};

const brief = {
	promoDate: "2026-12-01",
	audience: "General Public & Communities",
	purpose: "Upcoming Event Announcement",
	tone: "Friendly & Energetic",
	callToAction: "Register now",
};

function client(key: string) {
	return createClient(process.env.SUPABASE_URL as string, key, {
		auth: { persistSession: false, autoRefreshToken: false },
	});
}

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

function promoPath(eventId: string) {
	return `/api/events/${eventId}/promo-brief`;
}

type PromoBrief = {
	id: string;
	eventId: string;
	promoDate: string;
	audience: string;
	purpose: string;
	tone: string;
	callToAction: string;
	createdAt: string;
	updatedAt: string;
};

let organizer: string;
let other: string;

beforeAll(async () => {
	[organizer, other] = await Promise.all([signInGuest(), signInGuest()]);
});

describe("GET/PUT /api/events/:eventId/promo-brief", () => {
	it("needs a token", async () => {
		const path = promoPath("00000000-0000-0000-0000-000000000000");
		const getRes = await app.request(path);
		expect(getRes.status).toBe(401);
		expect(await getRes.json()).toMatchObject({
			error: { code: "unauthorized" },
		});

		const putRes = await app.request(path, {
			method: "PUT",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify(brief),
		});
		expect(putRes.status).toBe(401);
	});

	it("does not find an unknown event, a bad ID or another organizer's event", async () => {
		const id = await createEvent(organizer);
		for (const [token, eventId] of [
			[organizer, "00000000-0000-0000-0000-000000000000"],
			[organizer, "nope"],
			[other, id],
		] as const) {
			for (const method of ["GET", "PUT"] as const) {
				const res =
					method === "GET"
						? await request(token, method, promoPath(eventId))
						: await request(token, method, promoPath(eventId), brief);
				expect(res.status).toBe(404);
				expect(await res.json()).toMatchObject({
					error: { code: "not_found" },
				});
			}
		}
	});

	it("returns 404 when the event has no brief yet", async () => {
		const id = await createEvent(organizer);
		const res = await request(organizer, "GET", promoPath(id));
		expect(res.status).toBe(404);
		expect(await res.json()).toMatchObject({
			error: { code: "not_found", message: "Promo brief not found" },
		});
	});

	it("upserts a brief and reads it back", async () => {
		const id = await createEvent(organizer);
		const putRes = await request(organizer, "PUT", promoPath(id), brief);
		expect(putRes.status).toBe(200);
		const saved = (await putRes.json()) as PromoBrief;
		expect(saved).toMatchObject({
			eventId: id,
			promoDate: brief.promoDate,
			audience: brief.audience,
			purpose: brief.purpose,
			tone: brief.tone,
			callToAction: brief.callToAction,
		});
		expect(saved.id).toBeTruthy();
		expect(saved.createdAt).toBeTruthy();
		expect(saved.updatedAt).toBeTruthy();

		const getRes = await request(organizer, "GET", promoPath(id));
		expect(getRes.status).toBe(200);
		expect(await getRes.json()).toMatchObject({
			id: saved.id,
			eventId: id,
			promoDate: brief.promoDate,
			callToAction: brief.callToAction,
		});
	});

	it("should save the brief when the audience is listed and purpose and tone are custom", async () => {
		const id = await createEvent(organizer);
		const custom = {
			...brief,
			audience: "Working Professionals",
			purpose: "Recruit door staff",
			tone: "Urgent but kind",
		};
		const putRes = await request(organizer, "PUT", promoPath(id), custom);
		expect(putRes.status).toBe(200);
		expect(await putRes.json()).toMatchObject({
			eventId: id,
			audience: custom.audience,
			purpose: custom.purpose,
			tone: custom.tone,
		});

		const getRes = await request(organizer, "GET", promoPath(id));
		expect(await getRes.json()).toMatchObject({
			audience: custom.audience,
			purpose: custom.purpose,
			tone: custom.tone,
		});
	});

	it("should return 400 when the audience is not in the list", async () => {
		const id = await createEvent(organizer);
		const res = await request(organizer, "PUT", promoPath(id), {
			...brief,
			audience: "Local volunteers",
		});
		expect(res.status).toBe(400);
		expect(await res.json()).toMatchObject({
			error: { code: "validation_error" },
		});
	});

	it("updates an existing brief on a second PUT", async () => {
		const id = await createEvent(organizer);
		expect((await request(organizer, "PUT", promoPath(id), brief)).status).toBe(
			200,
		);

		const updated = { ...brief, callToAction: "Save your seat" };
		const putRes = await request(organizer, "PUT", promoPath(id), updated);
		expect(putRes.status).toBe(200);
		expect(await putRes.json()).toMatchObject({
			eventId: id,
			callToAction: "Save your seat",
		});

		const getRes = await request(organizer, "GET", promoPath(id));
		expect(await getRes.json()).toMatchObject({
			callToAction: "Save your seat",
		});
	});

	it("returns 400 for an invalid body", async () => {
		const id = await createEvent(organizer);
		const res = await request(organizer, "PUT", promoPath(id), {
			...brief,
			promoDate: "not-a-date",
			callToAction: "",
		});
		expect(res.status).toBe(400);
		expect(await res.json()).toMatchObject({
			error: { code: "validation_error" },
		});
	});

	it("rejects a brief on a draft", async () => {
		const created = await request(organizer, "POST", "/api/events", event);
		expect(created.status).toBe(201);
		const id = ((await created.json()) as { id: string }).id;
		const res = await request(organizer, "PUT", promoPath(id), brief);
		expect(res.status).toBe(409);
	});
});
