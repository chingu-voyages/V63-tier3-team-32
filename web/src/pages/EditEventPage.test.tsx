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
	patchEvent: vi.fn(),
	publish: vi.fn(),
	create: vi.fn(),
	list: vi.fn(),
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
				$post: api.create,
				":id": {
					$get: api.getEvent,
					$patch: api.patchEvent,
					publish: { $post: api.publish },
					complete: { $post: vi.fn() },
				},
				":eventId": {
					registrations: {
						$get: api.list,
						$post: vi.fn(),
						":registrationId": {
							$patch: vi.fn(),
							"check-in": { $post: vi.fn(), $delete: vi.fn() },
						},
					},
				},
			},
		},
	},
}));

const reply = (body: unknown, ok = true) =>
	Promise.resolve({ ok, json: () => Promise.resolve(body) });

const eventId = "16fd2706-8baf-433b-82eb-8c7fada847da";

const event = {
	id: eventId,
	name: "Spring Meetup",
	startsAt: "2099-01-15T18:30:00+00:00",
	endsAt: "2099-01-15T20:30:00+00:00",
	timezone: "Europe/London",
	location: "Community Hall",
	description: "An evening of talks",
	category: "tech",
	format: "hybrid",
	targetAttendance: 60,
	ticketPrice: 12.5,
	registrationLink: "https://example.com/register",
	status: "upcoming",
	revenue: null,
};

function renderPage() {
	const router = createMemoryRouter(routes, {
		initialEntries: [`/events/${eventId}/edit`],
	});
	render(<RouterProvider router={router} />);
	return router;
}

function type(labelText: string | RegExp, value: string) {
	fireEvent.change(screen.getByLabelText(labelText), { target: { value } });
}

const submit = () => fireEvent.submit(screen.getByLabelText(/^Name/));

beforeEach(() => {
	api.getEvent.mockImplementation(() => reply(event));
	api.patchEvent.mockImplementation(() => reply({ ...event, name: "Updated" }));
	api.publish.mockImplementation(() => reply({ ...event, status: "upcoming" }));
	api.list.mockImplementation(() => reply([]));
});

afterEach(() => {
	cleanup();
	vi.resetAllMocks();
});

describe("edit event page", () => {
	it("pre-fills the form from the existing event", async () => {
		renderPage();
		expect(await screen.findByDisplayValue("Spring Meetup")).toBeTruthy();
		expect(
			(screen.getByLabelText(/^Start date/) as HTMLInputElement).value,
		).toBe("2099-01-15");
		expect(
			(screen.getByLabelText(/^Start time/) as HTMLInputElement).value,
		).toBe("18:30");
		expect((screen.getByLabelText(/^End date/) as HTMLInputElement).value).toBe(
			"2099-01-15",
		);
		expect((screen.getByLabelText(/^End time/) as HTMLInputElement).value).toBe(
			"20:30",
		);
		expect(
			(screen.getByLabelText(/^Timezone/) as HTMLSelectElement).value,
		).toBe("Europe/London");
		expect((screen.getByLabelText(/^Location/) as HTMLInputElement).value).toBe(
			"Community Hall",
		);
		expect((screen.getByLabelText("Format") as HTMLSelectElement).value).toBe(
			"hybrid",
		);
		expect((screen.getByLabelText("Category") as HTMLSelectElement).value).toBe(
			"tech",
		);
		expect(
			(screen.getByLabelText(/^Expected attendance/) as HTMLInputElement).value,
		).toBe("60");
		expect(
			(screen.getByLabelText(/^Ticket price/) as HTMLInputElement).value,
		).toBe("12.5");
		expect(
			(screen.getByLabelText(/^Registration link/) as HTMLInputElement).value,
		).toBe("https://example.com/register");
		expect(
			(screen.getByLabelText("Description") as HTMLTextAreaElement).value,
		).toBe("An evening of talks");
		expect(screen.getByRole("button", { name: "Save" })).toBeTruthy();
		expect(
			screen.queryByRole("button", { name: "Save and publish" }),
		).toBeNull();
		expect(api.getEvent).toHaveBeenCalledWith(
			{ param: { id: eventId } },
			{ headers: { Authorization: "Bearer test-token" } },
		);
	});

	it("reads start and end in the event timezone", async () => {
		api.getEvent.mockImplementation(() =>
			reply({
				...event,
				timezone: "America/New_York",
				startsAt: "2099-01-15T23:30:00.000Z",
				endsAt: "2099-01-16T01:30:00.000Z",
			}),
		);
		renderPage();
		expect(await screen.findByDisplayValue("Spring Meetup")).toBeTruthy();
		expect(
			(screen.getByLabelText(/^Start date/) as HTMLInputElement).value,
		).toBe("2099-01-15");
		expect(
			(screen.getByLabelText(/^Start time/) as HTMLInputElement).value,
		).toBe("18:30");
		expect((screen.getByLabelText(/^End date/) as HTMLInputElement).value).toBe(
			"2099-01-15",
		);
		expect((screen.getByLabelText(/^End time/) as HTMLInputElement).value).toBe(
			"20:30",
		);
	});

	it("updates the event and opens it", async () => {
		const router = renderPage();
		await screen.findByDisplayValue("Spring Meetup");
		type(/^Name/, "  Spring Meetup Updated ");
		submit();

		await waitFor(() =>
			expect(router.state.location.pathname).toBe(`/events/${eventId}`),
		);
		expect(api.patchEvent).toHaveBeenCalledWith(
			{
				param: { id: eventId },
				json: {
					name: "Spring Meetup Updated",
					startsAt: "2099-01-15T18:30:00.000Z",
					endsAt: "2099-01-15T20:30:00.000Z",
					timezone: "Europe/London",
					location: "Community Hall",
					description: "An evening of talks",
					category: "tech",
					format: "hybrid",
					targetAttendance: 60,
					ticketPrice: 12.5,
					registrationLink: "https://example.com/register",
				},
			},
			{ headers: { Authorization: "Bearer test-token" } },
		);
	});

	it("does not send without a registration link", async () => {
		renderPage();
		await screen.findByDisplayValue("Spring Meetup");
		type(/^Registration link/, "");
		submit();
		expect(await screen.findByText("Required")).toBeTruthy();
		expect(api.patchEvent).not.toHaveBeenCalled();
	});

	it("does not send an incomplete start", async () => {
		renderPage();
		await screen.findByDisplayValue("Spring Meetup");
		type(/^Start time/, "");
		submit();
		expect(await screen.findByText("Enter a start date and time")).toBeTruthy();
		expect(api.patchEvent).not.toHaveBeenCalled();
	});

	it("shows each server error next to its field and stays on the form", async () => {
		api.patchEvent.mockImplementation(() =>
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
		await screen.findByDisplayValue("Spring Meetup");
		submit();

		expect(await screen.findByText("Must be after the start")).toBeTruthy();
		expect(screen.getByText("Invalid URL")).toBeTruthy();
		expect(screen.getByText("Invalid request")).toBeTruthy();
		expect(router.state.location.pathname).toBe(`/events/${eventId}/edit`);
	});

	it("goes back to the event on Cancel", async () => {
		const router = renderPage();
		await screen.findByDisplayValue("Spring Meetup");
		fireEvent.click(screen.getByRole("link", { name: "Cancel" }));
		expect(router.state.location.pathname).toBe(`/events/${eventId}`);
	});

	it("does not allow editing a completed event", async () => {
		api.getEvent.mockImplementation(() =>
			reply({ ...event, status: "completed", revenue: 100 }),
		);
		renderPage();
		expect(
			await screen.findByText("This event is completed and cannot be edited."),
		).toBeTruthy();
		expect(screen.queryByRole("button", { name: "Save" })).toBeNull();
		expect(
			screen.getByRole("link", { name: "Back to event" }).getAttribute("href"),
		).toBe(`/events/${eventId}`);
		expect(api.patchEvent).not.toHaveBeenCalled();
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

	it("lets a draft omit times and send a null end", async () => {
		api.getEvent.mockImplementation(() =>
			reply({
				...event,
				status: "draft",
				startsAt: null,
				endsAt: null,
				description: null,
				ticketPrice: 0,
			}),
		);
		renderPage();
		expect(await screen.findByDisplayValue("Spring Meetup")).toBeTruthy();
		expect(
			(screen.getByLabelText(/^Start date/) as HTMLInputElement).required,
		).toBe(false);
		submit();
		await waitFor(() => expect(api.patchEvent).toHaveBeenCalled());
		expect(api.patchEvent.mock.calls[0]?.[0].json).toMatchObject({
			endsAt: null,
			description: null,
			registrationLink: "https://example.com/register",
		});
		expect(api.patchEvent.mock.calls[0]?.[0].json.startsAt).toBeNull();
		expect(api.create).not.toHaveBeenCalled();
	});

	it("publishes a draft through POST /events/:id/publish and never creates", async () => {
		api.getEvent.mockImplementation(() =>
			reply({
				...event,
				status: "draft",
			}),
		);
		const router = renderPage();
		expect(await screen.findByDisplayValue("Spring Meetup")).toBeTruthy();
		expect(
			screen.getByRole("button", { name: "Save and publish" }),
		).toBeTruthy();
		fireEvent.click(screen.getByRole("button", { name: "Save and publish" }));

		await waitFor(() =>
			expect(router.state.location.pathname).toBe(`/events/${eventId}`),
		);
		expect(api.publish).toHaveBeenCalledWith(
			{
				param: { id: eventId },
				json: expect.objectContaining({
					name: "Spring Meetup",
					location: "Community Hall",
					startsAt: "2099-01-15T18:30:00.000Z",
				}),
			},
			{ headers: { Authorization: "Bearer test-token" } },
		);
		expect(api.create).not.toHaveBeenCalled();
		expect(api.patchEvent).not.toHaveBeenCalled();
	});

	it.each([
		["Name", "12345", "Must include a letter"],
		["Start date", "2020-01-01", "Must be later than now"],
		["Expected attendance", "0", "Must be at least 1"],
		["Registration link", "https://g..", "Enter a valid link"],
	])(
		"does not send when %s is changed to %j",
		async (field, value, message) => {
			renderPage();
			await screen.findByDisplayValue("Spring Meetup");
			type(new RegExp(`^${field}`), value);
			submit();
			expect(await screen.findByText(message)).toBeTruthy();
			expect(api.patchEvent).not.toHaveBeenCalled();
		},
	);

	it("does not send when the end is less than 30 minutes after the start", async () => {
		renderPage();
		await screen.findByDisplayValue("Spring Meetup");
		type(/^End time/, "18:45");
		submit();
		expect(
			await screen.findByText("Must be at least 30 minutes after the start"),
		).toBeTruthy();
		expect(api.patchEvent).not.toHaveBeenCalled();
	});

	it("does not allow editing an event that has started", async () => {
		api.getEvent.mockImplementation(() =>
			reply({
				...event,
				startsAt: "2020-01-10T18:30:00+00:00",
				endsAt: "2020-01-10T20:30:00+00:00",
			}),
		);
		renderPage();
		expect(
			await screen.findByText("This event has started and cannot be edited."),
		).toBeTruthy();
		expect(screen.queryByRole("button", { name: "Save" })).toBeNull();
		expect(api.patchEvent).not.toHaveBeenCalled();
	});

	it("lets a draft be edited even after the stored start has passed", async () => {
		api.getEvent.mockImplementation(() =>
			reply({
				...event,
				status: "draft",
				startsAt: "2020-01-10T18:30:00+00:00",
				endsAt: "2020-01-10T20:30:00+00:00",
			}),
		);
		renderPage();
		expect(await screen.findByDisplayValue("Spring Meetup")).toBeTruthy();
		expect(screen.getByRole("button", { name: "Save" })).toBeTruthy();
		expect(
			screen.queryByText("This event has started and cannot be edited."),
		).toBeNull();
	});

	it("sends ticketPrice as 0 when cleared", async () => {
		renderPage();
		await screen.findByDisplayValue("Spring Meetup");
		type(/^Ticket price/, "");
		submit();

		await waitFor(() => expect(api.patchEvent).toHaveBeenCalled());
		expect(api.patchEvent.mock.calls[0]?.[0].json).toMatchObject({
			ticketPrice: 0,
		});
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
			"/sign-in?returnTo=%2Fevents%2F16fd2706-8baf-433b-82eb-8c7fada847da%2Fedit",
		);
	});
});
