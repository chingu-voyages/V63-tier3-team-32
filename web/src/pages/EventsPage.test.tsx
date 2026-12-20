import {
	cleanup,
	fireEvent,
	render,
	screen,
	waitFor,
	within,
} from "@testing-library/react";
import { createMemoryRouter, RouterProvider } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { routes } from "../routes";

const api = vi.hoisted(() => ({ list: vi.fn() }));

vi.mock("../api", () => ({
	client: { api: { events: { $get: api.list } } },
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

const reply = (body: unknown, ok = true) =>
	Promise.resolve({ ok, json: () => Promise.resolve(body) });

const meetup = {
	id: "evt-1",
	name: "Community Tech Meetup",
	startsAt: "2026-12-04T18:30:00+00:00",
	timezone: "Europe/London",
	location: "Library hall",
	targetAttendance: 60,
	status: "upcoming",
};
const book = {
	id: "evt-2",
	name: "Book club launch",
	startsAt: null,
	timezone: "Europe/London",
	location: "",
	targetAttendance: 20,
	status: "draft",
};

function renderPage() {
	const router = createMemoryRouter(routes, { initialEntries: ["/events"] });
	render(<RouterProvider router={router} />);
	return router;
}

beforeEach(() => {
	api.list.mockImplementation(() => reply([meetup, book]));
});

afterEach(() => {
	cleanup();
	vi.resetAllMocks();
});

describe("events page", () => {
	it("lists the organizer's events with date, place, target and status", async () => {
		renderPage();
		expect(await screen.findByText("Community Tech Meetup")).toBeTruthy();
		const main = screen.getByRole("main");
		const items = within(main).getAllByRole("listitem");
		expect(items).toHaveLength(2);
		expect(items[0]?.textContent).toContain("4 Dec 2026");
		expect(items[0]?.textContent).toContain("18:30");
		expect(items[0]?.textContent).toContain("Library hall");
		expect(items[0]?.textContent).toContain("Target 60");
		expect(items[0]?.textContent).toContain("upcoming");
		expect(items[1]?.textContent).toContain("No date yet");
		expect(items[1]?.textContent).toContain("draft");
		expect(api.list).toHaveBeenCalledWith(
			{ query: {} },
			{ headers: { Authorization: "Bearer test-token" } },
		);
	});

	it("opens an event", async () => {
		const router = renderPage();
		fireEvent.click(
			await screen.findByRole("link", { name: "Book club launch" }),
		);
		expect(router.state.location.pathname).toBe("/events/evt-2");
	});

	it("links to the new event form", async () => {
		const router = renderPage();
		await screen.findByText("Community Tech Meetup");
		fireEvent.click(screen.getByRole("link", { name: "+ New event" }));
		expect(router.state.location.pathname).toBe("/events/new");
	});

	it("filters by status through the API", async () => {
		renderPage();
		await screen.findByText("Community Tech Meetup");
		api.list.mockImplementation(() => reply([book]));
		fireEvent.click(screen.getByRole("button", { name: "Drafts" }));

		await waitFor(() =>
			expect(screen.queryByText("Community Tech Meetup")).toBeNull(),
		);
		expect(screen.getByText("Book club launch")).toBeTruthy();
		expect(api.list).toHaveBeenLastCalledWith(
			{ query: { status: "draft" } },
			{ headers: { Authorization: "Bearer test-token" } },
		);
		expect(
			screen
				.getByRole("button", { name: "Drafts" })
				.getAttribute("aria-pressed"),
		).toBe("true");
		expect(
			screen.getByRole("button", { name: "All" }).getAttribute("aria-pressed"),
		).toBe("false");
	});

	it("says so when there are no events", async () => {
		api.list.mockImplementation(() => reply([]));
		renderPage();
		expect(await screen.findByText(/No events yet/)).toBeTruthy();
	});

	it("says so when a filter matches nothing", async () => {
		renderPage();
		await screen.findByText("Community Tech Meetup");
		api.list.mockImplementation(() => reply([]));
		fireEvent.click(screen.getByRole("button", { name: "Completed" }));
		expect(
			await screen.findByText("No events match this filter."),
		).toBeTruthy();
	});

	it("shows the server's message when the list cannot be loaded", async () => {
		api.list.mockImplementation(() =>
			reply({ error: { message: "Sign in required" } }, false),
		);
		renderPage();
		expect((await screen.findByRole("alert")).textContent).toBe(
			"Sign in required",
		);
	});
});
