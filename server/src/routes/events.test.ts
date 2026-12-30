import {
	MIN_DURATION,
	ONLINE_NEEDS_LINK,
	START_IN_PAST,
} from "@event-planner/event-rules";
import { createClient } from "@supabase/supabase-js";
import { beforeAll, describe, expect, it } from "vitest";
import app from "../app.js";

async function signInGuest() {
	const client = createClient(
		process.env.SUPABASE_URL as string,
		process.env.SUPABASE_PUBLISHABLE_KEY as string,
		{ auth: { persistSession: false, autoRefreshToken: false } },
	);
	const { data, error } = await client.auth.signInAnonymously();
	if (error || !data.session) throw new Error(`Sign-in failed: ${error}`);
	return data.session.access_token;
}

const minimal = {
	name: "Spring Meetup",
	startsAt: "2099-01-15T18:30:00+00:00",
	endsAt: "2099-01-15T20:30:00+00:00",
	location: "Community Hall",
	targetAttendance: 80,
	timezone: "Europe/London",
	registrationLink: "https://example.com/register",
};

const full = {
	...minimal,
	endsAt: "2099-01-15T20:30:00+00:00",
	description: "An evening of talks",
	category: "tech",
	format: "hybrid",
	ticketPrice: 12.5,
	registrationLink: "https://example.com/register",
};

function auth(token: string) {
	return { Authorization: `Bearer ${token}` };
}

function create(token: string, body: unknown) {
	return app.request("/api/events", {
		method: "POST",
		headers: { ...auth(token), "Content-Type": "application/json" },
		body: typeof body === "string" ? body : JSON.stringify(body),
	});
}

async function createId(token: string, body: unknown) {
	const res = await create(token, body);
	expect(res.status).toBe(201);
	return ((await res.json()) as { id: string }).id;
}

function patch(token: string, id: string, body: unknown) {
	return app.request(`/api/events/${id}`, {
		method: "PATCH",
		headers: { ...auth(token), "Content-Type": "application/json" },
		body: typeof body === "string" ? body : JSON.stringify(body),
	});
}

function publish(token: string, id: string, body: unknown = {}) {
	return app.request(`/api/events/${id}/publish`, {
		method: "POST",
		headers: { ...auth(token), "Content-Type": "application/json" },
		body: typeof body === "string" ? body : JSON.stringify(body),
	});
}

// Organizers cannot write analyses, so tests use the secret key for them.
function admin() {
	return createClient(
		process.env.SUPABASE_URL as string,
		process.env.SUPABASE_SECRET_KEY as string,
		{ auth: { persistSession: false, autoRefreshToken: false } },
	);
}

function get(token: string, path = "") {
	return app.request(`/api/events${path}`, { headers: auth(token) });
}

let organizer: string;
let other: string;

beforeAll(async () => {
	[organizer, other] = await Promise.all([signInGuest(), signInGuest()]);
});

describe("authentication", () => {
	const id = "00000000-0000-0000-0000-000000000000";

	it.each([
		["GET", "/api/events"],
		["GET", `/api/events/${id}`],
		["POST", "/api/events"],
		["POST", `/api/events/${id}/publish`],
		["PATCH", `/api/events/${id}`],
	])("%s %s needs a token", async (method, path) => {
		const res = await app.request(path, { method });
		expect(res.status).toBe(401);
		expect(await res.json()).toMatchObject({
			error: { code: "unauthorized" },
		});
	});

	it("rejects an invalid token", async () => {
		const res = await get("not-a-token");
		expect(res.status).toBe(401);
	});
});

describe("POST /api/events", () => {
	it("creates a draft with defaults", async () => {
		const res = await create(organizer, minimal);
		expect(res.status).toBe(201);
		const body = await res.json();
		expect(body).toMatchObject({
			...minimal,
			status: "draft",
			category: "others",
			format: "in_person",
			ticketPrice: 0,
			description: null,
			revenue: null,
		});
		expect(body).not.toHaveProperty("organizer_id");
		expect(body).not.toHaveProperty("organizerId");
	});

	it("creates a draft from a name alone", async () => {
		const res = await create(organizer, { name: "Name Only Meetup" });
		expect(res.status).toBe(201);
		expect(await res.json()).toMatchObject({
			name: "Name Only Meetup",
			status: "draft",
			startsAt: null,
			endsAt: null,
			location: null,
			targetAttendance: null,
			registrationLink: null,
			timezone: "UTC",
			category: "others",
			format: "in_person",
			ticketPrice: 0,
		});
	});

	it("keeps every optional field", async () => {
		const res = await create(organizer, full);
		expect(res.status).toBe(201);
		expect(await res.json()).toMatchObject(full);
	});

	it("trims text", async () => {
		const res = await create(organizer, {
			...minimal,
			name: "  Old Meetup  ",
		});
		expect(res.status).toBe(201);
		expect(await res.json()).toMatchObject({ name: "Old Meetup" });
	});

	it("rejects a start in the past", async () => {
		const res = await create(organizer, {
			...minimal,
			startsAt: "2020-01-01T10:00:00+00:00",
			endsAt: "2020-01-01T12:00:00+00:00",
		});
		expect(res.status).toBe(400);
		expect(await res.json()).toMatchObject({
			error: {
				code: "validation_error",
				fields: { startsAt: expect.any(String) },
			},
		});
	});

	it("requires a name", async () => {
		const res = await create(organizer, {});
		expect(res.status).toBe(400);
		const body = (await res.json()) as { error: { fields: object } };
		expect(body).toMatchObject({ error: { code: "validation_error" } });
		expect(Object.keys(body.error.fields)).toEqual(["name"]);
	});

	it.each([
		["name", "   "],
		["name", "12345"],
		["name", "x".repeat(201)],
		["location", ""],
		["location", "x".repeat(201)],
		["description", "x".repeat(2001)],
		["targetAttendance", -1],
		["targetAttendance", 0],
		["targetAttendance", 1.5],
		["targetAttendance", "80"],
		["targetAttendance", 3_000_000_000],
		["ticketPrice", -1],
		["ticketPrice", 1.005],
		["ticketPrice", 10_000_000_000],
		["registrationLink", "ftp://example.com"],
		["registrationLink", "not a url"],
		["registrationLink", "https://g.."],
		["startsAt", "2099-01-15"],
		["startsAt", "2099-01-15T18:30:00"],
		["endsAt", "2099-01-15T18:30:00+00:00"],
		["endsAt", "2099-01-15T18:45:00+00:00"],
		["timezone", "Mars/Olympus"],
		["timezone", "+05:00"],
		["category", "party"],
		["format", "radio"],
		["status", "upcoming"],
		["revenue", 100],
		["organizer_id", "00000000-0000-0000-0000-000000000000"],
	])("rejects %s = %j", async (field, value) => {
		const res = await create(organizer, { ...minimal, [field]: value });
		expect(res.status).toBe(400);
		expect(await res.json()).toMatchObject({
			error: {
				code: "validation_error",
				fields: { [field]: expect.any(String) },
			},
		});
	});

	it.each(["name", "location", "description", "registrationLink"])(
		"rejects a null character in %s",
		async (field) => {
			const value =
				field === "registrationLink"
					? "https://example.com/\0register"
					: `Spring\0${field}`;
			const res = await create(organizer, { ...minimal, [field]: value });
			expect(res.status).toBe(400);
			expect(await res.json()).toMatchObject({
				error: {
					code: "validation_error",
					fields: { [field]: "Contains an invalid character" },
				},
			});
		},
	);

	it("rejects malformed JSON", async () => {
		const res = await create(organizer, "{");
		expect(res.status).toBe(400);
		expect(await res.json()).toMatchObject({
			error: { code: "validation_error" },
		});
	});
});

describe("reading events", () => {
	let owner: string;
	let later: string;
	let sooner: string;

	beforeAll(async () => {
		owner = await signInGuest();
		later = await createId(owner, {
			...minimal,
			startsAt: "2099-02-01T10:00:00+00:00",
			endsAt: "2099-02-01T12:00:00+00:00",
		});
		sooner = await createId(owner, {
			...minimal,
			startsAt: "2099-01-01T10:00:00+00:00",
			endsAt: "2099-01-01T12:00:00+00:00",
		});
	});

	async function listIds(token: string, query = "") {
		const res = await get(token, query);
		expect(res.status).toBe(200);
		return ((await res.json()) as { id: string }[]).map((e) => e.id);
	}

	it("lists own events soonest first", async () => {
		expect(await listIds(owner)).toEqual([sooner, later]);
	});

	it("filters by status", async () => {
		expect(await listIds(owner, "?status=draft")).toEqual([sooner, later]);
		expect(await listIds(owner, "?status=completed")).toEqual([]);
	});

	it("rejects an unknown status", async () => {
		const res = await get(owner, "?status=cancelled");
		expect(res.status).toBe(400);
		expect(await res.json()).toMatchObject({
			error: { code: "validation_error" },
		});
	});

	it("returns one event", async () => {
		const res = await get(owner, `/${sooner}`);
		expect(res.status).toBe(200);
		expect(await res.json()).toMatchObject({ id: sooner, status: "draft" });
	});

	it("hides one Organizer's events from another", async () => {
		expect(await listIds(other)).not.toContain(sooner);
		const res = await get(other, `/${sooner}`);
		expect(res.status).toBe(404);
	});

	it.each(["00000000-0000-0000-0000-000000000000", "nope"])(
		"404s for event %s",
		async (id) => {
			const res = await get(owner, `/${id}`);
			expect(res.status).toBe(404);
			expect(await res.json()).toMatchObject({ error: { code: "not_found" } });
		},
	);
});

describe("PATCH /api/events/:id", () => {
	async function expectFieldError(res: Response, field: string) {
		expect(res.status).toBe(400);
		expect(await res.json()).toMatchObject({
			error: {
				code: "validation_error",
				fields: { [field]: expect.any(String) },
			},
		});
	}

	async function completeWithAnalysis(id: string) {
		const db = admin();
		const completed = await db
			.from("events")
			.update({ status: "completed" })
			.eq("id", id);
		expect(completed.error).toBeNull();
		const inserted = await db.from("analyses").insert({
			event_id: id,
			narrative: "Went well",
			figures: {},
			generated_at: new Date().toISOString(),
		});
		expect(inserted.error).toBeNull();
	}

	it("changes only the fields sent", async () => {
		const id = await createId(organizer, full);
		const res = await patch(organizer, id, { name: "  Renamed  " });
		expect(res.status).toBe(200);
		expect(await res.json()).toMatchObject({ ...full, name: "Renamed" });
	});

	it("updates every field", async () => {
		const id = await createId(organizer, minimal);
		const changes = { ...full, name: "New", targetAttendance: 5 };
		const res = await patch(organizer, id, changes);
		expect(res.status).toBe(200);
		expect(await res.json()).toMatchObject(changes);
	});

	it("clears optional fields with null", async () => {
		const id = await createId(organizer, full);
		const cleared = {
			description: null,
			startsAt: null,
			endsAt: null,
			registrationLink: null,
		};
		const res = await patch(organizer, id, cleared);
		expect(res.status).toBe(200);
		expect(await res.json()).toMatchObject(cleared);
	});

	it.each([
		["name", null],
		["name", " "],
		["name", "12345"],
		["targetAttendance", -1],
		["targetAttendance", 0],
		["registrationLink", "https://g.."],
		["timezone", "Mars/Olympus"],
		["category", null],
		["status", "completed"],
		["status", "draft"],
		["status", "upcoming"],
		["revenue", 10],
		["organizer_id", "00000000-0000-0000-0000-000000000000"],
	])("rejects %s = %j", async (field, value) => {
		const id = await createId(organizer, full);
		await expectFieldError(
			await patch(organizer, id, { [field]: value }),
			field,
		);
	});

	it.each([{}, "{"])("rejects the body %j", async (body) => {
		const id = await createId(organizer, minimal);
		const res = await patch(organizer, id, body);
		expect(res.status).toBe(400);
	});

	it.each([
		{ endsAt: "2099-01-15T18:00:00+00:00" },
		{ startsAt: "2099-01-15T21:00:00+00:00" },
		{ endsAt: "2099-01-15T18:45:00+00:00" },
	])("keeps the end after the start for %j", async (changes) => {
		const id = await createId(organizer, full);
		await expectFieldError(await patch(organizer, id, changes), "endsAt");
	});

	it("does not publish through PATCH", async () => {
		const id = await createId(organizer, full);
		await expectFieldError(
			await patch(organizer, id, { status: "upcoming" }),
			"status",
		);
		const read = await get(organizer, `/${id}`);
		expect(await read.json()).toMatchObject({ status: "draft" });
	});

	it.each([
		"startsAt",
		"endsAt",
		"location",
		"targetAttendance",
		"registrationLink",
	])("will not clear %s on a published event", async (field) => {
		const id = await createId(organizer, full);
		expect((await publish(organizer, id)).status).toBe(200);
		await expectFieldError(
			await patch(organizer, id, { [field]: null }),
			field,
		);
	});

	it("locks details once a published event has started", async () => {
		const id = await createId(organizer, full);
		expect((await publish(organizer, id)).status).toBe(200);
		const moved = await admin()
			.from("events")
			.update({
				starts_at: "2026-01-10T18:00:00+00:00",
				ends_at: "2026-01-10T20:00:00+00:00",
			})
			.eq("id", id);
		expect(moved.error).toBeNull();
		const res = await patch(organizer, id, { name: "Renamed" });
		expect(res.status).toBe(409);
		expect(await res.json()).toMatchObject({
			error: {
				code: "conflict",
				message: "This event has started and cannot be edited",
			},
		});
		const read = await get(organizer, `/${id}`);
		expect(await read.json()).toMatchObject({ name: full.name });
	});

	it("lets a draft be patched after its stored start has passed", async () => {
		const id = await createId(organizer, full);
		const moved = await admin()
			.from("events")
			.update({
				starts_at: "2026-01-10T18:00:00+00:00",
				ends_at: "2026-01-10T20:00:00+00:00",
			})
			.eq("id", id);
		expect(moved.error).toBeNull();
		const res = await patch(organizer, id, { name: "Renamed draft" });
		expect(res.status).toBe(200);
		expect(await res.json()).toMatchObject({
			name: "Renamed draft",
			status: "draft",
		});
	});

	it("rejects moving a start into the past", async () => {
		const id = await createId(organizer, full);
		await expectFieldError(
			await patch(organizer, id, {
				startsAt: "2020-01-01T10:00:00+00:00",
				endsAt: "2020-01-01T12:00:00+00:00",
			}),
			"startsAt",
		);
	});

	it("does not edit a completed event", async () => {
		const id = await createId(organizer, full);
		await completeWithAnalysis(id);

		const res = await patch(organizer, id, { name: "Corrected" });
		expect(res.status).toBe(409);
		expect(await res.json()).toMatchObject({
			error: {
				code: "conflict",
				message: "This event is completed and cannot be edited",
			},
		});
		const read = await get(organizer, `/${id}`);
		expect(await read.json()).toMatchObject({ name: full.name });
	});

	it("will not reopen a completed event", async () => {
		const id = await createId(organizer, full);
		await completeWithAnalysis(id);
		await expectFieldError(
			await patch(organizer, id, { status: "upcoming" }),
			"status",
		);
	});

	it("needs a token", async () => {
		const res = await app.request("/api/events/nope", { method: "PATCH" });
		expect(res.status).toBe(401);
	});

	it("404s for another Organizer's event and leaves it unchanged", async () => {
		const id = await createId(organizer, minimal);
		const res = await patch(other, id, { name: "Hijacked" });
		expect(res.status).toBe(404);
		const mine = await get(organizer, `/${id}`);
		expect(await mine.json()).toMatchObject({ name: minimal.name });
	});

	it.each(["00000000-0000-0000-0000-000000000000", "nope"])(
		"404s for event %s",
		async (id) => {
			const res = await patch(organizer, id, { name: "x" });
			expect(res.status).toBe(404);
		},
	);
});

describe("POST /api/events/:id/complete", () => {
	const past = {
		...minimal,
		startsAt: "2026-01-10T18:00:00+00:00",
		endsAt: "2026-01-10T20:00:00+00:00",
	};

	function complete(token: string, id: string, body: unknown) {
		return app.request(`/api/events/${id}/complete`, {
			method: "POST",
			headers: { ...auth(token), "Content-Type": "application/json" },
			body: JSON.stringify(body),
		});
	}

	async function endedEvent() {
		const id = await createId(organizer, minimal);
		const published = await publish(organizer, id);
		expect(published.status).toBe(200);
		const moved = await admin()
			.from("events")
			.update({ starts_at: past.startsAt, ends_at: past.endsAt })
			.eq("id", id);
		expect(moved.error).toBeNull();
		return id;
	}

	it("needs a token", async () => {
		const res = await app.request(
			"/api/events/00000000-0000-0000-0000-000000000000/complete",
			{ method: "POST" },
		);
		expect(res.status).toBe(401);
	});

	it("completes an ended event with its revenue", async () => {
		const id = await endedEvent();
		const res = await complete(organizer, id, { revenue: 1250.5 });
		expect(res.status).toBe(200);
		expect(await res.json()).toMatchObject({
			id,
			status: "completed",
			revenue: 1250.5,
		});
	});

	it("accepts zero revenue", async () => {
		const id = await endedEvent();
		const res = await complete(organizer, id, { revenue: 0 });
		expect(res.status).toBe(200);
		expect(await res.json()).toMatchObject({ revenue: 0 });
	});

	it("rejects missing, negative, fractional-cent and unknown fields", async () => {
		const id = await endedEvent();
		for (const body of [
			{},
			{ revenue: -1 },
			{ revenue: 10.123 },
			{ revenue: "10" },
			{ revenue: 5, status: "draft" },
		]) {
			const res = await complete(organizer, id, body);
			expect(res.status).toBe(400);
		}
	});

	it("rejects an event that has not ended yet", async () => {
		const id = await createId(organizer, {
			...minimal,
			startsAt: "2099-01-10T18:00:00+00:00",
			endsAt: "2099-01-10T20:00:00+00:00",
		});
		expect((await publish(organizer, id)).status).toBe(200);
		const res = await complete(organizer, id, { revenue: 1 });
		expect(res.status).toBe(409);
		expect(await res.json()).toMatchObject({
			error: { code: "conflict", message: "The event has not ended yet" },
		});
	});

	it("rejects a draft", async () => {
		const id = await createId(organizer, minimal);
		const res = await complete(organizer, id, { revenue: 1 });
		expect(res.status).toBe(409);
	});

	it("rejects completing twice and keeps the first revenue", async () => {
		const id = await endedEvent();
		await complete(organizer, id, { revenue: 100 });
		const again = await complete(organizer, id, { revenue: 999 });
		expect(again.status).toBe(409);
		const read = await get(organizer, `/${id}`);
		expect(await read.json()).toMatchObject({ revenue: 100 });
	});

	it("lets only one of two simultaneous completions win", async () => {
		const id = await endedEvent();
		const results = await Promise.all([
			complete(organizer, id, { revenue: 1 }),
			complete(organizer, id, { revenue: 2 }),
		]);
		expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
	});

	it("does not find another organizer's or an unknown event", async () => {
		const id = await endedEvent();
		expect((await complete(other, id, { revenue: 1 })).status).toBe(404);
		expect((await complete(organizer, "nope", { revenue: 1 })).status).toBe(
			404,
		);
	});

	it("locks the attendee list", async () => {
		const id = await endedEvent();
		const add = (name: string) =>
			app.request(`/api/events/${id}/registrations`, {
				method: "POST",
				headers: { ...auth(organizer), "Content-Type": "application/json" },
				body: JSON.stringify({ name }),
			});
		expect((await add("Before")).status).toBe(201);
		await complete(organizer, id, { revenue: 1 });
		expect((await add("After")).status).toBe(409);
	});

	it("lets the revenue be corrected afterwards", async () => {
		const id = await endedEvent();
		await complete(organizer, id, { revenue: 100 });
		const res = await patch(organizer, id, { revenue: 120.25 });
		expect(res.status).toBe(200);
		expect(await res.json()).toMatchObject({
			status: "completed",
			revenue: 120.25,
		});
	});

	it("does not accept revenue on an event that is not completed", async () => {
		const id = await endedEvent();
		const res = await patch(organizer, id, { revenue: 5 });
		expect(res.status).toBe(400);
		expect(await res.json()).toMatchObject({
			error: { fields: { revenue: expect.any(String) } },
		});
	});

	it("does not accept revenue when creating an event", async () => {
		const res = await create(organizer, { ...minimal, revenue: 5 });
		expect(res.status).toBe(400);
	});
});

describe("POST /api/events/:id/publish", () => {
	it("publishes an existing draft and never inserts another row", async () => {
		const id = await createId(organizer, { name: "Publish Me" });
		const before = await get(organizer);
		const listed = (await before.json()) as { id: string }[];
		const res = await publish(organizer, id, full);
		expect(res.status).toBe(200);
		expect(await res.json()).toMatchObject({
			id,
			...full,
			status: "upcoming",
		});
		const after = await get(organizer);
		expect(
			((await after.json()) as { id: string }[]).map((e) => e.id).sort(),
		).toEqual(listed.map((e) => e.id).sort());
	});

	it("publishes a draft that already has the listing fields", async () => {
		const id = await createId(organizer, full);
		const res = await publish(organizer, id);
		expect(res.status).toBe(200);
		expect(await res.json()).toMatchObject({ id, status: "upcoming" });
	});

	it("will not publish without the listing fields", async () => {
		const id = await createId(organizer, { name: "Incomplete Draft" });
		const res = await publish(organizer, id);
		expect(res.status).toBe(400);
		expect(await res.json()).toMatchObject({
			error: {
				code: "validation_error",
				fields: {
					startsAt: expect.any(String),
					endsAt: expect.any(String),
					location: expect.any(String),
					targetAttendance: expect.any(String),
					registrationLink: expect.any(String),
				},
			},
		});
	});

	it("rejects a missing id, a completed event, a started event and a second publish", async () => {
		expect((await publish(organizer, "nope")).status).toBe(404);
		expect(
			(await publish(organizer, "00000000-0000-0000-0000-000000000000")).status,
		).toBe(404);

		const started = await createId(organizer, full);
		expect((await publish(organizer, started)).status).toBe(200);
		const moved = await admin()
			.from("events")
			.update({
				starts_at: "2026-01-10T18:00:00+00:00",
				ends_at: "2026-01-10T20:00:00+00:00",
			})
			.eq("id", started);
		expect(moved.error).toBeNull();
		expect((await publish(organizer, started)).status).toBe(409);

		const completed = await createId(organizer, full);
		expect((await publish(organizer, completed)).status).toBe(200);
		const done = await admin()
			.from("events")
			.update({ status: "completed", revenue: 1 })
			.eq("id", completed);
		expect(done.error).toBeNull();
		expect((await publish(organizer, completed)).status).toBe(409);

		const again = await createId(organizer, full);
		expect((await publish(organizer, again)).status).toBe(200);
		expect((await publish(organizer, again)).status).toBe(409);
	});

	const PAST_START = "2026-01-10T18:00:00+00:00";
	const PAST_END = "2026-01-10T20:00:00+00:00";

	async function createStartedDraft() {
		const id = await createId(organizer, full);
		const moved = await admin()
			.from("events")
			.update({ starts_at: PAST_START, ends_at: PAST_END })
			.eq("id", id);
		expect(moved.error).toBeNull();
		return id;
	}

	async function expectDraft(id: string) {
		const read = await get(organizer, `/${id}`);
		expect(await read.json()).toMatchObject({ status: "draft" });
	}

	async function expectFieldError({
		response,
		field,
		message,
	}: Readonly<{ response: Response; field: string; message: string }>) {
		expect(response.status).toBe(400);
		expect(await response.json()).toMatchObject({
			error: { code: "validation_error", fields: { [field]: message } },
		});
	}

	async function expectStartedConflict(response: Response) {
		expect(response.status).toBe(409);
		expect(await response.json()).toMatchObject({
			error: {
				code: "conflict",
				message: "This event has started and cannot be published",
			},
		});
	}

	it("should reject startsAt when the request sends a past start", async () => {
		const id = await createId(organizer, full);

		const response = await publish(organizer, id, { startsAt: PAST_START });

		await expectFieldError({
			response,
			field: "startsAt",
			message: START_IN_PAST,
		});
		await expectDraft(id);
	});

	it("should return a conflict when the stored draft has started", async () => {
		const id = await createStartedDraft();

		const response = await publish(organizer, id);

		await expectStartedConflict(response);
		await expectDraft(id);
	});

	it("should return a conflict when a started draft is sent a future start", async () => {
		const id = await createStartedDraft();

		const response = await publish(organizer, id, {
			startsAt: full.startsAt,
			endsAt: full.endsAt,
		});

		await expectStartedConflict(response);
		await expectDraft(id);
	});

	it("should reject startsAt when a started draft is sent a past start", async () => {
		const id = await createStartedDraft();

		const response = await publish(organizer, id, { startsAt: PAST_START });

		await expectFieldError({
			response,
			field: "startsAt",
			message: START_IN_PAST,
		});
		await expectDraft(id);
	});

	it("should reject endsAt when it is too close to the stored start", async () => {
		const id = await createId(organizer, full);

		const response = await publish(organizer, id, {
			endsAt: "2099-01-15T18:45:00+00:00",
		});

		await expectFieldError({
			response,
			field: "endsAt",
			message: MIN_DURATION,
		});
		await expectDraft(id);
	});

	it("should reject location when an online event has no meeting link", async () => {
		const id = await createId(organizer, full);

		const response = await publish(organizer, id, {
			format: "online",
			location: "Community Hall",
		});

		await expectFieldError({
			response,
			field: "location",
			message: ONLINE_NEEDS_LINK,
		});
		await expectDraft(id);
	});

	it("should return a conflict when a published event is sent a past start", async () => {
		const id = await createId(organizer, full);
		expect((await publish(organizer, id)).status).toBe(200);

		const response = await publish(organizer, id, { startsAt: PAST_START });

		expect(response.status).toBe(409);
		expect(await response.json()).toMatchObject({
			error: { code: "conflict", message: "The event is already published" },
		});
	});

	it("does not find another Organizer's event", async () => {
		const id = await createId(organizer, full);
		expect((await publish(other, id, full)).status).toBe(404);
		const read = await get(organizer, `/${id}`);
		expect(await read.json()).toMatchObject({ status: "draft" });
	});
});
