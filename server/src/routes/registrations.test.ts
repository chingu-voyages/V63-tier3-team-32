import { calendarDate } from "@event-planner/event-rules";
import { createClient } from "@supabase/supabase-js";
import { beforeAll, describe, expect, it } from "vitest";
import app from "../app.js";
import type { Registration as Attendee } from "../registrations/mapping.js";

const event = {
	name: "Spring Meetup",
	startsAt: "2099-01-15T18:30:00+00:00",
	endsAt: "2099-01-15T20:30:00+00:00",
	location: "Community Hall",
	targetAttendance: 80,
	timezone: "Europe/London",
	registrationLink: "https://example.com/register",
};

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

async function createEvent(token: string, timezone = event.timezone) {
	const body = { ...event, timezone };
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

async function addAttendee(token: string, eventId: string, body: unknown) {
	const res = await request(
		token,
		"POST",
		`/api/events/${eventId}/registrations`,
		body,
	);
	expect(res.status).toBe(201);
	return (await res.json()) as Attendee;
}

let organizer: string;
let other: string;
let eventId: string;

beforeAll(async () => {
	[organizer, other] = await Promise.all([signInGuest(), signInGuest()]);
	eventId = await createEvent(organizer);
});

const base = () => `/api/events/${eventId}/registrations`;

describe("authentication", () => {
	it.each([
		["GET", "/api/events/x/registrations"],
		["POST", "/api/events/x/registrations"],
		["GET", "/api/events/x/registrations/K7Q2MX"],
		["PATCH", "/api/events/x/registrations/K7Q2MX"],
	])("%s %s needs a token", async (method, path) => {
		const res = await app.request(path, { method });
		expect(res.status).toBe(401);
	});
});

describe("POST /registrations", () => {
	it("adds an attendee with only a name", async () => {
		const attendee = await addAttendee(organizer, eventId, {
			name: "  Ada Lovelace ",
		});
		expect(attendee).toMatchObject({
			name: "Ada Lovelace",
			email: null,
			source: null,
			segment: null,
			checkedInAt: null,
		});
		expect(attendee.registrationId).toMatch(/^[A-HJKMNP-Z2-9]{6}$/);
	});

	it("should store the event's local date when an attendee is added", async () => {
		// Pick a zone whose current date differs from the UTC date.
		const timezone =
			new Date().getUTCHours() >= 12 ? "Pacific/Kiritimati" : "Etc/GMT+12";
		const localEventId = await createEvent(organizer, timezone);

		const attendee = await addAttendee(organizer, localEventId, {
			name: "Local Date",
		});

		expect(attendee.date).toBe(calendarDate(attendee.createdAt, timezone));
		expect(attendee.date).not.toBe(calendarDate(attendee.createdAt, "UTC"));
	});

	it("keeps the optional fields", async () => {
		const attendee = await addAttendee(organizer, eventId, {
			name: "Grace Hopper",
			email: "grace@example.com",
			source: "referral",
			segment: "Students & Academicians",
		});
		expect(attendee).toMatchObject({
			email: "grace@example.com",
			source: "referral",
			segment: "Students & Academicians",
		});
	});

	it("gives each attendee a different code", async () => {
		const [a, b] = await Promise.all([
			addAttendee(organizer, eventId, { name: "Same Name" }),
			addAttendee(organizer, eventId, { name: "Same Name" }),
		]);
		expect(a.registrationId).not.toBe(b.registrationId);
	});

	it("rejects a missing name, a bad source and unknown fields", async () => {
		const res = await request(organizer, "POST", base(), {
			source: "carrier-pigeon",
			checkedIn: true,
		});
		expect(res.status).toBe(400);
		const body = (await res.json()) as { error: { fields: object } };
		expect(Object.keys(body.error.fields).sort()).toEqual([
			"checkedIn",
			"name",
			"source",
		]);
		expect(body.error.fields).toMatchObject({ name: "Required" });
	});

	it("should return 400 when the segment is not in the audience list", async () => {
		const res = await request(organizer, "POST", base(), {
			name: "Ada",
			segment: "student",
		});
		expect(res.status).toBe(400);
		expect(await res.json()).toMatchObject({
			error: {
				code: "validation_error",
				fields: { segment: expect.any(String) },
			},
		});
	});

	it.each([
		["name", "Ada\0Lovelace"],
		["email", "ada\0@example.com"],
	])("rejects a null character in %s", async (field, value) => {
		const res = await request(organizer, "POST", base(), {
			name: "Ada Lovelace",
			[field]: value,
		});
		expect(res.status).toBe(400);
		expect(await res.json()).toMatchObject({
			error: {
				code: "validation_error",
				fields: { [field]: "Contains an invalid character" },
			},
		});
	});

	it("rejects a body that is not JSON", async () => {
		const res = await app.request(base(), {
			method: "POST",
			headers: {
				Authorization: `Bearer ${organizer}`,
				"Content-Type": "application/json",
			},
			body: "{nope",
		});
		expect(res.status).toBe(400);
	});

	it("does not find another organizer's event", async () => {
		const res = await request(other, "POST", base(), { name: "Intruder" });
		expect(res.status).toBe(404);
	});

	it("does not find an unknown event", async () => {
		const res = await request(
			organizer,
			"POST",
			"/api/events/00000000-0000-0000-0000-000000000000/registrations",
			{ name: "Nobody" },
		);
		expect(res.status).toBe(404);
	});

	it("rejects attendees on a draft", async () => {
		const created = await request(organizer, "POST", "/api/events", event);
		expect(created.status).toBe(201);
		const id = ((await created.json()) as { id: string }).id;
		const res = await request(
			organizer,
			"POST",
			`/api/events/${id}/registrations`,
			{ name: "Too soon" },
		);
		expect(res.status).toBe(409);
	});
});

describe("GET /registrations", () => {
	let id: string;
	let list: string;

	beforeAll(async () => {
		id = await createEvent(organizer);
		list = `/api/events/${id}/registrations`;
		await addAttendee(organizer, id, { name: "Ana Lopes" });
		await addAttendee(organizer, id, { name: "Sam Okoro" });
		await addAttendee(organizer, id, { name: "100%_Real" });
	});

	it("lists every attendee of the event only", async () => {
		const res = await request(organizer, "GET", list);
		expect(res.status).toBe(200);
		const names = ((await res.json()) as Attendee[]).map((a) => a.name);
		expect(names).toEqual(["Ana Lopes", "Sam Okoro", "100%_Real"]);
	});

	it("searches by part of a name, ignoring case", async () => {
		const res = await request(organizer, "GET", `${list}?name=OKO`);
		const found = (await res.json()) as Attendee[];
		expect(found.map((a) => a.name)).toEqual(["Sam Okoro"]);
	});

	it("treats % and _ in a search as plain characters", async () => {
		const percent = await request(organizer, "GET", `${list}?name=%25`);
		expect(((await percent.json()) as Attendee[]).map((a) => a.name)).toEqual([
			"100%_Real",
		]);
		const underscore = await request(organizer, "GET", `${list}?name=a_a`);
		expect(await underscore.json()).toEqual([]);
	});

	it("searches by registration ID, ignoring case", async () => {
		const all = (await (
			await request(organizer, "GET", list)
		).json()) as Attendee[];
		const { registrationId } = all[1] as Attendee;
		const res = await request(
			organizer,
			"GET",
			`${list}?registrationId=${registrationId.toLowerCase()}`,
		);
		expect(((await res.json()) as Attendee[]).map((a) => a.name)).toEqual([
			"Sam Okoro",
		]);
	});

	it("returns nothing when nobody matches", async () => {
		const res = await request(organizer, "GET", `${list}?name=zzz`);
		expect(res.status).toBe(200);
		expect(await res.json()).toEqual([]);
	});

	it("does not find another organizer's event", async () => {
		const res = await request(other, "GET", list);
		expect(res.status).toBe(404);
	});
});

describe("GET /registrations/:registrationId", () => {
	it("returns one attendee", async () => {
		const added = await addAttendee(organizer, eventId, { name: "Alan" });
		const res = await request(
			organizer,
			"GET",
			`${base()}/${added.registrationId}`,
		);
		expect(res.status).toBe(200);
		expect(await res.json()).toMatchObject({ name: "Alan" });
	});

	it("returns 404 for an unknown code or one in another event", async () => {
		const added = await addAttendee(organizer, eventId, { name: "Edsger" });
		const otherEvent = await createEvent(organizer);
		const elsewhere = await request(
			organizer,
			"GET",
			`/api/events/${otherEvent}/registrations/${added.registrationId}`,
		);
		expect(elsewhere.status).toBe(404);
		const unknown = await request(organizer, "GET", `${base()}/nope`);
		expect(unknown.status).toBe(404);
	});

	it("hides it from another organizer", async () => {
		const added = await addAttendee(organizer, eventId, { name: "Barbara" });
		const res = await request(
			other,
			"GET",
			`${base()}/${added.registrationId}`,
		);
		expect(res.status).toBe(404);
	});
});

describe("PATCH /registrations/:registrationId", () => {
	it("changes only the fields sent", async () => {
		const added = await addAttendee(organizer, eventId, {
			name: "Linus",
			source: "email",
			segment: "Working Professionals",
		});
		const res = await request(
			organizer,
			"PATCH",
			`${base()}/${added.registrationId}`,
			{ name: "Linus T", source: null },
		);
		expect(res.status).toBe(200);
		expect(await res.json()).toMatchObject({
			registrationId: added.registrationId,
			name: "Linus T",
			source: null,
			segment: "Working Professionals",
		});
	});

	it("rejects an empty change, a bad value and checked-in changes", async () => {
		const added = await addAttendee(organizer, eventId, { name: "Ken" });
		const path = `${base()}/${added.registrationId}`;
		for (const body of [{}, { name: " " }, { checkedInAt: "2099-01-15" }]) {
			const res = await request(organizer, "PATCH", path, body);
			expect(res.status).toBe(400);
		}
	});

	it("returns 404 for another organizer", async () => {
		const added = await addAttendee(organizer, eventId, { name: "Dennis" });
		const res = await request(
			other,
			"PATCH",
			`${base()}/${added.registrationId}`,
			{ name: "Hacked" },
		);
		expect(res.status).toBe(404);
	});
});

describe("a completed event", () => {
	it("locks adding and editing attendees", async () => {
		const id = await createEvent(organizer);
		const added = await addAttendee(organizer, id, { name: "Late" });

		const admin = createClient(
			process.env.SUPABASE_URL as string,
			process.env.SUPABASE_SECRET_KEY as string,
			{ auth: { persistSession: false, autoRefreshToken: false } },
		);
		const { error } = await admin
			.from("events")
			.update({ status: "completed", ends_at: "2099-01-15T20:30:00+00:00" })
			.eq("id", id);
		expect(error).toBeNull();

		const create = await request(
			organizer,
			"POST",
			`/api/events/${id}/registrations`,
			{ name: "Too late" },
		);
		expect(create.status).toBe(409);
		const edit = await request(
			organizer,
			"PATCH",
			`/api/events/${id}/registrations/${added.registrationId}`,
			{ name: "Changed" },
		);
		expect(edit.status).toBe(409);
	});
});

describe("check-in", () => {
	const checkIn = (token: string, id: string, code: string) =>
		request(token, "POST", `/api/events/${id}/registrations/${code}/check-in`);
	const undo = (token: string, id: string, code: string) =>
		request(
			token,
			"DELETE",
			`/api/events/${id}/registrations/${code}/check-in`,
		);

	it.each([
		["POST", "/api/events/x/registrations/K7Q2MX/check-in"],
		["DELETE", "/api/events/x/registrations/K7Q2MX/check-in"],
	])("%s %s needs a token", async (method, path) => {
		const res = await app.request(path, { method });
		expect(res.status).toBe(401);
	});

	it("checks an attendee in and shows it when read back", async () => {
		const added = await addAttendee(organizer, eventId, { name: "Margaret" });
		const res = await checkIn(organizer, eventId, added.registrationId);
		expect(res.status).toBe(200);
		const body = (await res.json()) as Attendee;
		expect(body.checkedInAt).toEqual(expect.any(String));

		const read = await request(
			organizer,
			"GET",
			`${base()}/${added.registrationId}`,
		);
		expect(((await read.json()) as Attendee).checkedInAt).toBe(
			body.checkedInAt,
		);
	});

	it("accepts the code in lower case", async () => {
		const added = await addAttendee(organizer, eventId, { name: "Hedy" });
		const res = await checkIn(
			organizer,
			eventId,
			added.registrationId.toLowerCase(),
		);
		expect(res.status).toBe(200);
	});

	it("rejects a second check-in and keeps the first time", async () => {
		const added = await addAttendee(organizer, eventId, { name: "Katherine" });
		const first = (await (
			await checkIn(organizer, eventId, added.registrationId)
		).json()) as Attendee;

		const second = await checkIn(organizer, eventId, added.registrationId);
		expect(second.status).toBe(409);
		expect(await second.json()).toMatchObject({ error: { code: "conflict" } });

		const read = await request(
			organizer,
			"GET",
			`${base()}/${added.registrationId}`,
		);
		expect(((await read.json()) as Attendee).checkedInAt).toBe(
			first.checkedInAt,
		);
	});

	it("lets only one of two simultaneous check-ins win", async () => {
		const added = await addAttendee(organizer, eventId, { name: "Radia" });
		const results = await Promise.all([
			checkIn(organizer, eventId, added.registrationId),
			checkIn(organizer, eventId, added.registrationId),
		]);
		expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
	});

	it("undoes a check-in, which can then be repeated", async () => {
		const added = await addAttendee(organizer, eventId, { name: "Frances" });
		await checkIn(organizer, eventId, added.registrationId);

		const res = await undo(organizer, eventId, added.registrationId);
		expect(res.status).toBe(200);
		expect(((await res.json()) as Attendee).checkedInAt).toBeNull();

		const again = await checkIn(organizer, eventId, added.registrationId);
		expect(again.status).toBe(200);
	});

	it("treats undo on an attendee who is not checked in as a no-op", async () => {
		const added = await addAttendee(organizer, eventId, { name: "Jean" });
		const res = await undo(organizer, eventId, added.registrationId);
		expect(res.status).toBe(200);
		expect(((await res.json()) as Attendee).checkedInAt).toBeNull();
	});

	it("does not change anything else about the attendee", async () => {
		const added = await addAttendee(organizer, eventId, {
			name: "Mary",
			source: "social",
		});
		const res = await checkIn(organizer, eventId, added.registrationId);
		expect(await res.json()).toMatchObject({
			name: "Mary",
			source: "social",
		});
	});

	it("returns 404 for an unknown code, another event or another organizer", async () => {
		const added = await addAttendee(organizer, eventId, { name: "Evelyn" });
		const otherEvent = await createEvent(organizer);
		for (const res of [
			await checkIn(organizer, eventId, "ZZZZZZ"),
			await checkIn(organizer, eventId, "nope"),
			await checkIn(organizer, otherEvent, added.registrationId),
			await checkIn(other, eventId, added.registrationId),
			await undo(other, eventId, added.registrationId),
		]) {
			expect(res.status).toBe(404);
		}
	});

	it("is locked once the event is completed", async () => {
		const id = await createEvent(organizer);
		const added = await addAttendee(organizer, id, { name: "Late" });
		await checkIn(organizer, id, added.registrationId);
		const other2 = await addAttendee(organizer, id, { name: "Later" });

		const admin = createClient(
			process.env.SUPABASE_URL as string,
			process.env.SUPABASE_SECRET_KEY as string,
			{ auth: { persistSession: false, autoRefreshToken: false } },
		);
		const { error } = await admin
			.from("events")
			.update({ status: "completed", ends_at: "2099-01-15T20:30:00+00:00" })
			.eq("id", id);
		expect(error).toBeNull();

		expect((await checkIn(organizer, id, other2.registrationId)).status).toBe(
			409,
		);
		expect((await undo(organizer, id, added.registrationId)).status).toBe(409);
	});
});
