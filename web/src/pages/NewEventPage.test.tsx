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

const api = vi.hoisted(() => ({ create: vi.fn() }));

vi.mock("../api", () => ({
	client: { api: { events: { $post: api.create, $get: vi.fn() } } },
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
	type(/^Start date/, "2026-12-04");
	type(/^Start time/, "18:30");
	type(/^Timezone/, "Europe/London");
	type(/^Location/, "Library hall");
	type(/^Expected attendance/, "60");
}

const submit = () => fireEvent.submit(screen.getByLabelText(/^Name/));

beforeEach(() => {
	api.create.mockImplementation(() => reply({ id: "evt-9" }));
});

afterEach(() => {
	cleanup();
	vi.resetAllMocks();
});

describe("new event page", () => {
	it("marks the required fields and has placeholders", () => {
		renderPage();
		for (const name of [
			/^Name/,
			/^Start date/,
			/^Start time/,
			/^Location/,
			/^Expected attendance/,
		]) {
			expect((screen.getByLabelText(name) as HTMLInputElement).required).toBe(
				true,
			);
		}
		expect(
			screen.getByLabelText(/^Name/).getAttribute("placeholder"),
		).toBeTruthy();
		expect(
			(screen.getByLabelText(/^End date/) as HTMLInputElement).required,
		).toBe(false);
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
	});

	it("creates an event from the required fields and opens it", async () => {
		const router = renderPage();
		fillRequired();
		submit();

		await waitFor(() =>
			expect(router.state.location.pathname).toBe("/events/evt-9"),
		);
		expect(api.create).toHaveBeenCalledWith({
			json: {
				name: "Spring Meetup",
				startsAt: "2026-12-04T18:30:00.000Z",
				endsAt: undefined,
				timezone: "Europe/London",
				location: "Library hall",
				description: undefined,
				category: "others",
				format: "in_person",
				targetAttendance: 60,
				ticketPrice: undefined,
				registrationLink: undefined,
			},
		});
	});

	it("sends the optional fields, reading the times in the chosen timezone", async () => {
		renderPage();
		fillRequired();
		type(/^Timezone/, "America/New_York");
		type(/^End date/, "2026-12-04");
		type(/^End time/, "20:30");
		type("Format", "hybrid");
		type("Category", "tech");
		type(/^Ticket price/, "12.5");
		type(/^Registration link/, "https://example.com/register");
		type("Description", "An evening of talks");
		submit();

		await waitFor(() => expect(api.create).toHaveBeenCalled());
		expect(api.create.mock.calls[0]?.[0].json).toMatchObject({
			startsAt: "2026-12-04T23:30:00.000Z",
			endsAt: "2026-12-05T01:30:00.000Z",
			timezone: "America/New_York",
			format: "hybrid",
			category: "tech",
			ticketPrice: 12.5,
			registrationLink: "https://example.com/register",
			description: "An evening of talks",
		});
	});

	it("does not send an incomplete start", async () => {
		renderPage();
		type(/^Name/, "Spring Meetup");
		type(/^Start date/, "2026-12-04");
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

	it("goes back to the list on Cancel", () => {
		const router = renderPage();
		fireEvent.click(screen.getByRole("link", { name: "Cancel" }));
		expect(router.state.location.pathname).toBe("/events");
	});
});
