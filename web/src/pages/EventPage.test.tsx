import {
	cleanup,
	fireEvent,
	render,
	screen,
	waitFor,
} from "@testing-library/react";
import { createMemoryRouter, RouterProvider } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { routes } from "../routes";

const api = vi.hoisted(() => ({
	getEvent: vi.fn(),
	list: vi.fn(),
	create: vi.fn(),
	update: vi.fn(),
	checkIn: vi.fn(),
	undo: vi.fn(),
	complete: vi.fn(),
	patchEvent: vi.fn(),
}));

vi.mock("../supabase", () => ({
	getSupabaseClient: () => ({
		auth: {
			getSession: async () => ({
				data: { session: { access_token: "test-token" } },
			}),
			onAuthStateChange: () => ({
				data: { subscription: { unsubscribe: () => {} } },
			}),
		},
	}),
}));

vi.mock("../api", () => ({
	client: {
		api: {
			events: {
				":id": {
					$get: api.getEvent,
					$patch: api.patchEvent,
					complete: { $post: api.complete },
				},
				":eventId": {
					registrations: {
						$get: api.list,
						$post: api.create,
						":registrationId": {
							$patch: api.update,
							"check-in": { $post: api.checkIn, $delete: api.undo },
						},
					},
				},
			},
		},
	},
}));

const reply = (body: unknown, ok = true) =>
	Promise.resolve({ ok, json: () => Promise.resolve(body) });

const event = {
	name: "Spring Meetup",
	startsAt: "2099-01-15T18:30:00+00:00",
	endsAt: "2099-01-15T20:30:00+00:00",
	revenue: null,
	timezone: "Europe/London",
	location: "Community Hall",
	status: "upcoming",
};

const ada = {
	registrationId: "K7Q2MX",
	name: "Ada Lovelace",
	email: null,
	source: "email",
	segment: null,
	checkedInAt: null,
};
const sam = {
	registrationId: "P4W9TC",
	name: "Sam Okoro",
	email: null,
	source: null,
	segment: null,
	checkedInAt: "2026-12-10T18:42:00+00:00",
};

function renderPage() {
	const router = createMemoryRouter(routes, {
		initialEntries: ["/events/16fd2706-8baf-433b-82eb-8c7fada847da"],
	});
	render(<RouterProvider router={router} />);
}

beforeEach(() => {
	api.getEvent.mockImplementation(() => reply(event));
	api.list.mockImplementation(() => reply([ada, sam]));
});

afterEach(() => {
	cleanup();
	vi.resetAllMocks();
});

describe("event page attendees", () => {
	it("shows the event and its attendees", async () => {
		renderPage();
		expect(await screen.findByText("Ada Lovelace")).toBeTruthy();
		expect(screen.getByText("Sam Okoro")).toBeTruthy();
		expect(screen.getByText("K7Q2MX")).toBeTruthy();
		expect(screen.getByText("Email")).toBeTruthy();
		expect(screen.getByText("Unknown")).toBeTruthy();
		expect(screen.getByRole("heading", { name: "Spring Meetup" })).toBeTruthy();
		expect(
			screen.getByRole("link", { name: "Promote" }).getAttribute("href"),
		).toBe("/events/16fd2706-8baf-433b-82eb-8c7fada847da/promote");
		expect(
			screen.getByRole("link", { name: "Edit event" }).getAttribute("href"),
		).toBe("/events/16fd2706-8baf-433b-82eb-8c7fada847da/edit");
		expect(
			screen.getByRole("link", { name: "View results" }).getAttribute("href"),
		).toBe("/events/16fd2706-8baf-433b-82eb-8c7fada847da/results");
		expect(
			screen.getByRole("heading", {
				name: "Attendees (2) · 1 checked in",
			}),
		).toBeTruthy();
		expect(api.getEvent).toHaveBeenCalledWith(
			{ param: { id: "16fd2706-8baf-433b-82eb-8c7fada847da" } },
			{ headers: { Authorization: "Bearer test-token" } },
		);
		expect(api.list).toHaveBeenCalledWith(
			{
				param: { eventId: "16fd2706-8baf-433b-82eb-8c7fada847da" },
				query: {},
			},
			{ headers: { Authorization: "Bearer test-token" } },
		);
	});

	it("says so when there are no attendees", async () => {
		api.list.mockImplementation(() => reply([]));
		renderPage();
		expect(await screen.findByText("No attendees yet.")).toBeTruthy();
	});

	it("should filter the loaded attendees when searching by name", async () => {
		renderPage();
		await screen.findByText("Ada Lovelace");

		fireEvent.change(screen.getByLabelText(/search name/i), {
			target: { value: "OKORO" },
		});

		expect(screen.queryByText("Ada Lovelace")).toBeNull();
		expect(screen.getByText("Sam Okoro")).toBeTruthy();
		expect(
			screen.getByRole("heading", { name: "Attendees (1) · 1 checked in" }),
		).toBeTruthy();
		expect(api.list).toHaveBeenCalledOnce();
	});

	it("should find an attendee when searching by registration ID", async () => {
		renderPage();
		await screen.findByText("Ada Lovelace");

		fireEvent.change(screen.getByLabelText(/search name/i), {
			target: { value: "k7q2mx" },
		});

		expect(screen.queryByText("Sam Okoro")).toBeNull();
		expect(screen.getByText("Ada Lovelace")).toBeTruthy();
		expect(api.list).toHaveBeenCalledOnce();
	});

	it("should say no attendees match when a search finds nobody", async () => {
		renderPage();
		await screen.findByText("Ada Lovelace");

		fireEvent.change(screen.getByLabelText(/search name/i), {
			target: { value: "k7q" },
		});

		expect(screen.getByText("No attendees match.")).toBeTruthy();
	});

	it("should add the saved attendee to the list when the form is submitted", async () => {
		renderPage();
		await screen.findByText("Ada Lovelace");
		api.create.mockImplementation(() =>
			reply({ ...sam, registrationId: "H2N8RV", name: "Lee Chen" }),
		);
		fireEvent.click(screen.getByRole("button", { name: "+ Attendee" }));
		fireEvent.change(screen.getByLabelText(/^Name/), {
			target: { value: " Lee Chen " },
		});
		fireEvent.change(screen.getByLabelText(/hear about/i), {
			target: { value: "social" },
		});
		fireEvent.change(screen.getByLabelText(/^Audience$/), {
			target: { value: "Working Professionals" },
		});
		fireEvent.click(screen.getByRole("button", { name: "Add attendee" }));

		expect(await screen.findByText("Lee Chen")).toBeTruthy();
		expect(api.list).toHaveBeenCalledOnce();
		expect(api.create).toHaveBeenCalledWith(
			{
				param: { eventId: "16fd2706-8baf-433b-82eb-8c7fada847da" },
				json: {
					name: "Lee Chen",
					email: undefined,
					source: "social",
					segment: "Working Professionals",
				},
			},
			{ headers: { Authorization: "Bearer test-token" } },
		);
		expect(screen.queryByRole("button", { name: "Add attendee" })).toBeNull();
	});

	it("shows the server's message when adding fails", async () => {
		renderPage();
		await screen.findByText("Ada Lovelace");
		api.create.mockImplementation(() =>
			reply(
				{
					error: { message: "Invalid request", fields: { email: "Bad email" } },
				},
				false,
			),
		);
		fireEvent.click(screen.getByRole("button", { name: "+ Attendee" }));
		fireEvent.change(screen.getByLabelText(/^Name/), {
			target: { value: "Lee" },
		});
		fireEvent.click(screen.getByRole("button", { name: "Add attendee" }));
		expect(await screen.findByText("Bad email")).toBeTruthy();
		expect(screen.getByText("Invalid request")).toBeTruthy();
	});

	it("should update the attendee in the list when an edit is saved", async () => {
		renderPage();
		await screen.findByText("Ada Lovelace");
		api.update.mockImplementation(() => reply({ ...ada, name: "Ada King" }));
		fireEvent.click(screen.getByRole("button", { name: "Edit Ada Lovelace" }));
		expect((screen.getByLabelText(/^Name/) as HTMLInputElement).value).toBe(
			"Ada Lovelace",
		);
		fireEvent.change(screen.getByLabelText(/^Name/), {
			target: { value: "Ada King" },
		});
		fireEvent.change(screen.getByLabelText(/hear about/i), {
			target: { value: "" },
		});
		fireEvent.click(screen.getByRole("button", { name: "Save changes" }));

		expect(await screen.findByText("Ada King")).toBeTruthy();
		expect(screen.queryByText("Ada Lovelace")).toBeNull();
		expect(api.list).toHaveBeenCalledOnce();
		expect(api.update).toHaveBeenCalledWith(
			{
				param: {
					eventId: "16fd2706-8baf-433b-82eb-8c7fada847da",
					registrationId: "K7Q2MX",
				},
				json: { name: "Ada King", email: null, source: null, segment: null },
			},
			{ headers: { Authorization: "Bearer test-token" } },
		);
	});

	it("still offers Edit for a draft whose start has passed", async () => {
		api.getEvent.mockImplementation(() =>
			reply({
				...event,
				status: "draft",
				startsAt: "2020-01-10T18:30:00+00:00",
				endsAt: "2020-01-10T20:30:00+00:00",
			}),
		);
		renderPage();
		expect(
			await screen.findByRole("heading", { name: "Spring Meetup" }),
		).toBeTruthy();
		expect(
			screen.getByRole("link", { name: "Edit event" }).getAttribute("href"),
		).toBe("/events/16fd2706-8baf-433b-82eb-8c7fada847da/edit");
	});

	it("hides Edit once the event has started", async () => {
		api.getEvent.mockImplementation(() =>
			reply({
				...event,
				startsAt: "2020-01-10T18:30:00+00:00",
				endsAt: "2020-01-10T20:30:00+00:00",
			}),
		);
		renderPage();
		await screen.findByText("Ada Lovelace");
		expect(screen.queryByRole("link", { name: "Edit event" })).toBeNull();
		expect(screen.getByRole("link", { name: "Promote" })).toBeTruthy();
		expect(
			screen.getByRole("link", { name: "View results" }).getAttribute("href"),
		).toBe("/events/16fd2706-8baf-433b-82eb-8c7fada847da/results");
		expect(
			(screen.getByRole("button", { name: "+ Attendee" }) as HTMLButtonElement)
				.disabled,
		).toBe(false);
	});

	it("is read-only once the event is completed", async () => {
		api.getEvent.mockImplementation(() =>
			reply({ ...event, status: "completed" }),
		);
		renderPage();
		await screen.findByText("Ada Lovelace");
		await screen.findByText(/read-only/);
		expect(screen.queryByRole("link", { name: "Edit event" })).toBeNull();
		expect(
			(screen.getByRole("button", { name: "+ Attendee" }) as HTMLButtonElement)
				.disabled,
		).toBe(true);
		expect(
			(
				screen.getByRole("button", {
					name: "Edit Ada Lovelace",
				}) as HTMLButtonElement
			).disabled,
		).toBe(true);
		for (const name of [
			"Check in Ada Lovelace",
			"Undo check-in for Sam Okoro",
		]) {
			expect(
				(screen.getByRole("button", { name }) as HTMLButtonElement).disabled,
			).toBe(true);
		}
	});

	it("shows Event not found for a non-UUID id", async () => {
		const router = createMemoryRouter(routes, {
			initialEntries: ["/events/not-a-uuid"],
		});
		render(<RouterProvider router={router} />);
		expect(await screen.findByRole("alert")).toHaveProperty(
			"textContent",
			"Event not found",
		);
		expect(api.getEvent).not.toHaveBeenCalled();
	});

	it("shows an error when the event cannot be loaded", async () => {
		api.getEvent.mockImplementation(() =>
			reply({ error: { message: "Event not found" } }, false),
		);
		renderPage();
		expect(await screen.findByRole("alert")).toHaveProperty(
			"textContent",
			"Event not found",
		);
	});

	it("shows who is checked in, with the time", async () => {
		renderPage();
		await screen.findByText("Sam Okoro");
		expect(screen.getByText("✓ 18:42")).toBeTruthy();
		expect(
			screen.getByRole("button", { name: "Check in Ada Lovelace" }),
		).toBeTruthy();
		expect(
			screen.getByRole("button", { name: "Undo check-in for Sam Okoro" }),
		).toBeTruthy();
		expect(
			screen.queryByRole("button", { name: "Check in Sam Okoro" }),
		).toBeNull();
	});

	it("should show the check-in time when an attendee is checked in", async () => {
		renderPage();
		await screen.findByText("Ada Lovelace");
		api.checkIn.mockImplementation(() =>
			reply({ ...ada, checkedInAt: "2026-12-10T19:05:00+00:00" }),
		);
		fireEvent.click(
			screen.getByRole("button", { name: "Check in Ada Lovelace" }),
		);

		expect(await screen.findByText("✓ 19:05")).toBeTruthy();
		expect(api.list).toHaveBeenCalledOnce();
		expect(api.checkIn).toHaveBeenCalledWith(
			{
				param: {
					eventId: "16fd2706-8baf-433b-82eb-8c7fada847da",
					registrationId: "K7Q2MX",
				},
			},
			{ headers: { Authorization: "Bearer test-token" } },
		);
		expect(screen.getByRole("heading", { level: 2 }).textContent).toContain(
			"2 checked in",
		);
	});

	it("should offer check-in again when a check-in is undone", async () => {
		renderPage();
		await screen.findByText("Sam Okoro");
		api.undo.mockImplementation(() => reply({ ...sam, checkedInAt: null }));
		fireEvent.click(
			screen.getByRole("button", { name: "Undo check-in for Sam Okoro" }),
		);

		expect(
			await screen.findByRole("button", { name: "Check in Sam Okoro" }),
		).toBeTruthy();
		expect(api.list).toHaveBeenCalledOnce();
		expect(api.undo).toHaveBeenCalledWith(
			{
				param: {
					eventId: "16fd2706-8baf-433b-82eb-8c7fada847da",
					registrationId: "P4W9TC",
				},
			},
			{ headers: { Authorization: "Bearer test-token" } },
		);
	});

	it("shows the server's message when a check-in is rejected", async () => {
		renderPage();
		await screen.findByText("Ada Lovelace");
		api.checkIn.mockImplementation(() =>
			reply({ error: { message: "Attendee is already checked in" } }, false),
		);
		fireEvent.click(
			screen.getByRole("button", { name: "Check in Ada Lovelace" }),
		);
		expect(
			await screen.findByText("Attendee is already checked in"),
		).toBeTruthy();
	});

	it("should complete the event and lock the list when revenue is submitted", async () => {
		api.getEvent.mockImplementation(() =>
			reply({
				...event,
				startsAt: "2020-01-10T18:30:00+00:00",
				endsAt: "2020-01-10T20:30:00+00:00",
			}),
		);
		renderPage();
		await screen.findByText("Ada Lovelace");
		api.complete.mockImplementation(() =>
			reply({ ...event, status: "completed", revenue: 1250.5 }),
		);
		fireEvent.click(screen.getByRole("button", { name: "Complete event" }));
		fireEvent.change(screen.getByLabelText(/^Revenue/), {
			target: { value: "1250.5" },
		});
		fireEvent.submit(screen.getByLabelText(/^Revenue/));

		expect(await screen.findByText(/Revenue: 1250.50/)).toBeTruthy();
		expect(api.list).toHaveBeenCalledOnce();
		expect(api.complete).toHaveBeenCalledWith(
			{
				param: { id: "16fd2706-8baf-433b-82eb-8c7fada847da" },
				json: { revenue: 1250.5 },
			},
			{ headers: { Authorization: "Bearer test-token" } },
		);
		expect(
			(screen.getByRole("button", { name: "+ Attendee" }) as HTMLButtonElement)
				.disabled,
		).toBe(true);
	});

	it("cannot complete an event that has not ended", async () => {
		api.getEvent.mockImplementation(() =>
			reply({ ...event, endsAt: "2099-01-01T10:00:00+00:00" }),
		);
		renderPage();
		await screen.findByText("Ada Lovelace");
		expect(
			(
				screen.getByRole("button", {
					name: "Complete event",
				}) as HTMLButtonElement
			).disabled,
		).toBe(true);
	});

	it("does not offer completion for a draft", async () => {
		api.getEvent.mockImplementation(() => reply({ ...event, status: "draft" }));
		renderPage();
		expect(
			await screen.findByRole("heading", { name: "Spring Meetup" }),
		).toBeTruthy();
		expect(screen.queryByRole("button", { name: "Complete event" })).toBeNull();
	});

	it("hides attendees, check-in and Promote until the event is upcoming", async () => {
		api.getEvent.mockImplementation(() =>
			reply({ ...event, status: "draft", location: null, startsAt: null }),
		);
		renderPage();
		expect(
			await screen.findByRole("heading", { name: "Spring Meetup" }),
		).toBeTruthy();
		expect(screen.getByText(/No location yet/)).toBeTruthy();
		expect(screen.queryByRole("link", { name: "Promote" })).toBeNull();
		expect(screen.queryByRole("link", { name: "View results" })).toBeNull();
		expect(screen.queryByRole("button", { name: "+ Attendee" })).toBeNull();
		expect(screen.queryByText("Ada Lovelace")).toBeNull();
		expect(
			screen.getByRole("link", { name: "Edit event" }).getAttribute("href"),
		).toBe("/events/16fd2706-8baf-433b-82eb-8c7fada847da/edit");
		expect(api.list).not.toHaveBeenCalled();
	});

	it("shows the server's message when completing fails", async () => {
		api.getEvent.mockImplementation(() =>
			reply({
				...event,
				startsAt: "2020-01-10T18:30:00+00:00",
				endsAt: "2020-01-10T20:30:00+00:00",
			}),
		);
		renderPage();
		await screen.findByText("Ada Lovelace");
		api.complete.mockImplementation(() =>
			reply({ error: { message: "The event is already completed" } }, false),
		);
		fireEvent.click(screen.getByRole("button", { name: "Complete event" }));
		fireEvent.change(screen.getByLabelText(/^Revenue/), {
			target: { value: "0" },
		});
		fireEvent.submit(screen.getByLabelText(/^Revenue/));
		expect(
			await screen.findByText("The event is already completed"),
		).toBeTruthy();
	});

	it("should correct the revenue when the event is completed", async () => {
		api.getEvent.mockImplementation(() =>
			reply({ ...event, status: "completed", revenue: 100 }),
		);
		renderPage();
		expect(await screen.findByText(/Revenue: 100.00/)).toBeTruthy();
		api.patchEvent.mockImplementation(() =>
			reply({ ...event, status: "completed", revenue: 120.25 }),
		);
		fireEvent.click(screen.getByRole("button", { name: "Correct revenue" }));
		expect((screen.getByLabelText(/^Revenue/) as HTMLInputElement).value).toBe(
			"100.00",
		);
		fireEvent.change(screen.getByLabelText(/^Revenue/), {
			target: { value: "120.25" },
		});
		fireEvent.submit(screen.getByLabelText(/^Revenue/));

		expect(await screen.findByText(/Revenue: 120.25/)).toBeTruthy();
		expect(api.patchEvent).toHaveBeenCalledWith(
			{
				param: { id: "16fd2706-8baf-433b-82eb-8c7fada847da" },
				json: { revenue: 120.25 },
			},
			{ headers: { Authorization: "Bearer test-token" } },
		);
	});

	it("asks the user to sign in when loading the event returns 401", async () => {
		api.getEvent.mockImplementation(() =>
			Promise.resolve({
				ok: false,
				status: 401,
				json: () => Promise.resolve({ error: { message: "Sign in required" } }),
			}),
		);
		renderPage();
		expect(await screen.findByText("Please sign in to continue.")).toBeTruthy();
		expect(
			screen.getByRole("link", { name: "Sign in" }).getAttribute("href"),
		).toBe(
			"/sign-in?returnTo=%2Fevents%2F16fd2706-8baf-433b-82eb-8c7fada847da",
		);
	});
});
