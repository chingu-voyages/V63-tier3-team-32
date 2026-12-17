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
	startsAt: "2026-12-10T18:30:00+00:00",
	location: "Community Hall",
	targetAttendance: 80,
	timezone: "Europe/London",
};

const full = {
	...minimal,
	endsAt: "2026-12-10T20:30:00+00:00",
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
			endsAt: null,
			description: null,
			registrationLink: null,
			revenue: null,
		});
		expect(body).not.toHaveProperty("organizer_id");
		expect(body).not.toHaveProperty("organizerId");
	});

	it("keeps every optional field", async () => {
		const res = await create(organizer, full);
		expect(res.status).toBe(201);
		expect(await res.json()).toMatchObject(full);
	});

	it("accepts a start in the past and trims text", async () => {
		const res = await create(organizer, {
			...minimal,
			name: "  Old Meetup  ",
			startsAt: "2020-01-01T10:00:00+00:00",
		});
		expect(res.status).toBe(201);
		expect(await res.json()).toMatchObject({ name: "Old Meetup" });
	});

	it("reports every missing required field", async () => {
		const res = await create(organizer, {});
		expect(res.status).toBe(400);
		const body = (await res.json()) as { error: { fields: object } };
		expect(body).toMatchObject({ error: { code: "validation_error" } });
		expect(Object.keys(body.error.fields).sort()).toEqual(
			Object.keys(minimal).sort(),
		);
	});

	it.each([
		["name", "   "],
		["name", "x".repeat(201)],
		["location", ""],
		["location", "x".repeat(201)],
		["description", "x".repeat(2001)],
		["targetAttendance", -1],
		["targetAttendance", 1.5],
		["targetAttendance", "80"],
		["targetAttendance", 3_000_000_000],
		["ticketPrice", -1],
		["ticketPrice", 1.005],
		["ticketPrice", 10_000_000_000],
		["registrationLink", "ftp://example.com"],
		["registrationLink", "not a url"],
		["startsAt", "2026-12-10"],
		["startsAt", "2026-12-10T18:30:00"],
		["endsAt", "2026-12-10T18:30:00+00:00"],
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
			startsAt: "2027-02-01T10:00:00+00:00",
		});
		sooner = await createId(owner, {
			...minimal,
			startsAt: "2027-01-01T10:00:00+00:00",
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
