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

const api = vi.hoisted(() => ({ create: vi.fn(), publish: vi.fn() }));
const auth = vi.hoisted(() => ({
	getSession: vi.fn(),
}));

vi.mock("../api", () => ({
	client: {
		api: {
			events: {
				$post: api.create,
				$get: vi.fn(),
				":id": {
					$get: vi.fn(),
					$patch: vi.fn(),
					publish: { $post: api.publish },
				},
				":eventId": { registrations: { $get: vi.fn() } },
			},
		},
	},
}));

vi.mock("../supabase", () => ({
	getSupabaseClient: () => ({
		auth: {
			getSession: auth.getSession,
			onAuthStateChange: () => ({
				data: { subscription: { unsubscribe: () => {} } },
			}),
		},
	}),
}));

const reply = (body: unknown, ok = true) =>
	Promise.resolve({ ok, json: () => Promise.resolve(body) });

function renderPage() {
	const router = createMemoryRouter(routes, {
		initialEntries: ["/events/new"],
	});
	render(<RouterProvider router={router} />);
	return router;
}

function type(labelText: string | RegExp, value: string) {
	fireEvent.change(screen.getByLabelText(labelText), { target: { value } });
}

function fillRequired() {
	type(/^Name/, "  Spring Meetup ");
	type(/^Start date/, "2099-01-15");
	type(/^Start time/, "18:30");
	type(/^Timezone/, "Europe/London");
	type(/^Location/, "Library hall");
	type(/^Expected attendance/, "60");
	type(/^End date/, "2099-01-15");
	type(/^End time/, "20:30");
	type(/^Registration link/, "https://example.com/register");
}

const submit = () => fireEvent.submit(screen.getByLabelText(/^Name/));
const publish = () =>
	fireEvent.click(screen.getByRole("button", { name: "Save and publish" }));

beforeEach(() => {
	api.create.mockImplementation(() => reply({ id: "evt-9" }));
	api.publish.mockImplementation(() => reply({ id: "evt-9" }));
	auth.getSession.mockResolvedValue({
		data: { session: { access_token: "test-token" } },
	});
});

afterEach(() => {
	cleanup();
	vi.resetAllMocks();
});

describe("new event page", () => {
	it("marks the required fields and has placeholders", () => {
		renderPage();
		expect((screen.getByLabelText(/^Name/) as HTMLInputElement).required).toBe(
			true,
		);
		for (const name of [
			/^Start date/,
			/^Start time/,
			/^End date/,
			/^End time/,
			/^Location/,
			/^Expected attendance/,
			/^Registration link/,
		]) {
			expect((screen.getByLabelText(name) as HTMLInputElement).required).toBe(
				false,
			);
		}
		expect(
			screen.getByLabelText(/^Name/).getAttribute("placeholder"),
		).toBeTruthy();
		expect(
			screen.getByRole("button", { name: "Save and publish" }),
		).toBeTruthy();
	});

	it("offers the format and category choices with their defaults", () => {
		renderPage();
		expect((screen.getByLabelText("Format") as HTMLSelectElement).value).toBe(
			"in_person",
		);
		expect((screen.getByLabelText("Category") as HTMLSelectElement).value).toBe(
			"others",
		);
		expect(
			[...(screen.getByLabelText("Category") as HTMLSelectElement).options].map(
				(o) => o.value,
			),
		).toContain("wellness_and_fitness");
		expect(
			[...(screen.getByLabelText("Format") as HTMLSelectElement).options].map(
				(o) => o.textContent,
			),
		).toEqual(["Online", "In person", "Hybrid"]);
		expect(
			[...(screen.getByLabelText("Category") as HTMLSelectElement).options].map(
				(o) => o.textContent,
			),
		).toEqual([
			"Educational",
			"Brand promotion",
			"Tech",
			"Wellness and fitness",
			"Others",
		]);
	});

	it("creates an event from the required fields and opens it", async () => {
		const router = renderPage();
		fillRequired();
		submit();

		await waitFor(() =>
			expect(router.state.location.pathname).toBe("/events/evt-9"),
		);
		expect(api.create).toHaveBeenCalledWith(
			{
				json: {
					name: "Spring Meetup",
					startsAt: "2099-01-15T18:30:00.000Z",
					endsAt: "2099-01-15T20:30:00.000Z",
					timezone: "Europe/London",
					location: "Library hall",
					category: "others",
					format: "in_person",
					targetAttendance: 60,
					registrationLink: "https://example.com/register",
				},
			},
			{ headers: { Authorization: "Bearer test-token" } },
		);
		expect(api.publish).not.toHaveBeenCalled();
	});

	it("saves a draft with only a name", async () => {
		const router = renderPage();
		type(/^Name/, "Spring Meetup");
		submit();

		await waitFor(() =>
			expect(router.state.location.pathname).toBe("/events/evt-9"),
		);
		expect(api.create.mock.calls[0]?.[0].json).toMatchObject({
			name: "Spring Meetup",
		});
		expect(api.create.mock.calls[0]?.[0].json.startsAt).toBeUndefined();
		expect(api.publish).not.toHaveBeenCalled();
	});

	it("sends the optional fields, reading the times in the chosen timezone", async () => {
		renderPage();
		fillRequired();
		type(/^Timezone/, "America/New_York");
		type(/^End date/, "2099-01-15");
		type(/^End time/, "20:30");
		type("Format", "hybrid");
		type("Category", "tech");
		type(/^Ticket price/, "12.5");
		type(/^Registration link/, "https://example.com/register");
		type("Description", "An evening of talks");
		submit();

		await waitFor(() => expect(api.create).toHaveBeenCalled());
		expect(api.create.mock.calls[0]?.[0].json).toMatchObject({
			startsAt: "2099-01-15T23:30:00.000Z",
			endsAt: "2099-01-16T01:30:00.000Z",
			timezone: "America/New_York",
			format: "hybrid",
			category: "tech",
			ticketPrice: 12.5,
			registrationLink: "https://example.com/register",
			description: "An evening of talks",
		});
	});

	it("saves without a registration link", async () => {
		renderPage();
		type(/^Name/, "Spring Meetup");
		submit();
		await waitFor(() => expect(api.create).toHaveBeenCalled());
		expect(api.create.mock.calls[0]?.[0].json.registrationLink).toBeUndefined();
	});

	it("does not send an incomplete end", async () => {
		renderPage();
		type(/^Name/, "Spring Meetup");
		type(/^End date/, "2099-01-15");
		submit();
		expect(await screen.findByText("Enter an end date and time")).toBeTruthy();
		expect(api.create).not.toHaveBeenCalled();
	});

	it("does not publish without the listing fields", async () => {
		renderPage();
		type(/^Name/, "Spring Meetup");
		publish();
		expect(await screen.findByText("Enter a start date and time")).toBeTruthy();
		expect(api.create).not.toHaveBeenCalled();
		expect(api.publish).not.toHaveBeenCalled();
	});

	it("creates then publishes, and never publishes without an id", async () => {
		const router = renderPage();
		fillRequired();
		publish();

		await waitFor(() =>
			expect(router.state.location.pathname).toBe("/events/evt-9"),
		);
		expect(api.create).toHaveBeenCalled();
		expect(api.publish).toHaveBeenCalledWith(
			{
				param: { id: "evt-9" },
				json: expect.objectContaining({
					name: "Spring Meetup",
					location: "Library hall",
					registrationLink: "https://example.com/register",
				}),
			},
			{ headers: { Authorization: "Bearer test-token" } },
		);
	});

	it("does not send an incomplete start", async () => {
		renderPage();
		type(/^Name/, "Spring Meetup");
		type(/^Start date/, "2099-01-15");
		submit();
		expect(await screen.findByText("Enter a start date and time")).toBeTruthy();
		expect(api.create).not.toHaveBeenCalled();
	});

	it("shows each server error next to its field and stays on the form", async () => {
		api.create.mockImplementation(() =>
			reply(
				{
					error: {
						message: "Invalid request",
						fields: {
							endsAt: "Must be after the start",
							registrationLink: "Invalid URL",
						},
					},
				},
				false,
			),
		);
		const router = renderPage();
		fillRequired();
		submit();

		expect(await screen.findByText("Must be after the start")).toBeTruthy();
		expect(screen.getByText("Invalid URL")).toBeTruthy();
		expect(screen.getByText("Invalid request")).toBeTruthy();
		expect(router.state.location.pathname).toBe("/events/new");
	});

	it.each([
		["Name", "12345", "Must include a letter"],
		["Start date", "2020-01-01", "Must be later than now"],
		["Expected attendance", "0", "Must be at least 1"],
		["Registration link", "https://g..", "Enter a valid link"],
		["Ticket price", "-1", "Must be 0 or more"],
		["Ticket price", "1.005", "Must have at most 2 decimal places"],
	])("does not send when %s is %j", async (field, value, message) => {
		renderPage();
		fillRequired();
		type(new RegExp(`^${field}`), value);
		submit();
		expect(await screen.findByText(message)).toBeTruthy();
		expect(api.create).not.toHaveBeenCalled();
	});

	it("does not send when the end is less than 30 minutes after the start", async () => {
		renderPage();
		fillRequired();
		type(/^End time/, "18:45");
		submit();
		expect(
			await screen.findByText("Must be at least 30 minutes after the start"),
		).toBeTruthy();
		expect(api.create).not.toHaveBeenCalled();
	});

	it("does not send an online event whose venue is not a link", async () => {
		renderPage();
		fillRequired();
		type("Format", "online");
		submit();
		expect(
			await screen.findByText("An online event needs a valid meeting link"),
		).toBeTruthy();
		expect(api.create).not.toHaveBeenCalled();
	});

	it("sends an online event with a meeting link", async () => {
		renderPage();
		fillRequired();
		type("Format", "online");
		type(/^Location/, "https://zoom.us/j/123456");
		submit();
		await waitFor(() => expect(api.create).toHaveBeenCalled());
	});

	it("asks the user to sign in when there is no session", async () => {
		auth.getSession.mockResolvedValue({ data: { session: null } });
		renderPage();
		expect(await screen.findByText("Please sign in to continue.")).toBeTruthy();
		expect(screen.queryByLabelText(/^Name/)).toBeNull();
		expect(
			screen.getByRole("link", { name: "Sign in" }).getAttribute("href"),
		).toBe("/sign-in?returnTo=%2Fevents%2Fnew");
	});

	it("asks the user to sign in when save returns 401", async () => {
		api.create.mockImplementation(() =>
			Promise.resolve({
				ok: false,
				status: 401,
				json: () => Promise.resolve({ error: { message: "Sign in required" } }),
			}),
		);
		renderPage();
		fillRequired();
		submit();
		expect(await screen.findByText("Please sign in to continue.")).toBeTruthy();
		expect(
			screen.getByRole("link", { name: "Sign in" }).getAttribute("href"),
		).toBe("/sign-in?returnTo=%2Fevents%2Fnew");
	});

	it("goes back to the list on Cancel", () => {
		const router = renderPage();
		fireEvent.click(screen.getByRole("link", { name: "Cancel" }));
		expect(router.state.location.pathname).toBe("/events");
	});
});
