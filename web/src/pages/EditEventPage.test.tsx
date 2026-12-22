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
	list: vi.fn(),
}));

vi.mock("../supabase", () => ({
	getSupabaseClient: () => ({
		auth: {
			getSession: async () => ({
				data: { session: { access_token: "test-token" } },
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
		expect(screen.getByRole("button", { name: "Update" })).toBeTruthy();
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
		expect(screen.queryByRole("button", { name: "Update" })).toBeNull();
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
		expect(api.patchEvent.mock.calls[0]?.[0].json.startsAt).toBeUndefined();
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
		expect(screen.queryByRole("button", { name: "Update" })).toBeNull();
		expect(api.patchEvent).not.toHaveBeenCalled();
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
});
