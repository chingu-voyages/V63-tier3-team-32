import { cleanup, render, screen, within } from "@testing-library/react";
import { createMemoryRouter, RouterProvider } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { routes } from "../routes";

const api = vi.hoisted(() => ({ getEvent: vi.fn(), figures: vi.fn() }));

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
				":id": { $get: api.getEvent },
				":eventId": { figures: { $get: api.figures } },
			},
		},
	},
}));

const reply = (body: unknown, ok = true) =>
	Promise.resolve({ ok, json: () => Promise.resolve(body) });

const figures = {
	registrations: 48,
	attendees: 37,
	attendanceRate: 37 / 48,
	performanceVsTarget: 0.62,
	totalRevenue: 240,
	turnoutBySource: [
		{ source: "email", registrations: 15, checkedIn: 12 },
		{ source: "social", registrations: 18, checkedIn: 14 },
		{ source: "referral", registrations: 6, checkedIn: 4 },
		{ source: "other", registrations: 3, checkedIn: 2 },
		{ source: "unknown", registrations: 6, checkedIn: 5 },
	],
};

function renderPage() {
	const router = createMemoryRouter(routes, {
		initialEntries: ["/events/16fd2706-8baf-433b-82eb-8c7fada847da/results"],
	});
	render(<RouterProvider router={router} />);
}

beforeEach(() => {
	api.getEvent.mockImplementation(() =>
		reply({ name: "Community Tech Meetup", status: "completed" }),
	);
	api.figures.mockImplementation(() => reply(figures));
});

afterEach(() => {
	cleanup();
	vi.resetAllMocks();
});

describe("event results page", () => {
	it("shows the headline figures and revenue", async () => {
		renderPage();
		expect(
			await screen.findByRole("heading", {
				name: "Results · Community Tech Meetup",
			}),
		).toBeTruthy();
		const tile = (label: string) =>
			screen.getByText(label).parentElement?.textContent;
		expect(tile("Registered")).toContain("48");
		expect(tile("Attended")).toContain("37");
		expect(tile("Rate")).toContain("77%");
		expect(tile("vs target")).toContain("62%");
		expect(screen.getByText("Revenue: 240.00")).toBeTruthy();
		expect(screen.queryByText(/not completed yet/)).toBeNull();
	});

	it("shows turnout for every source", async () => {
		renderPage();
		await screen.findByText("email");
		const items = within(screen.getByRole("main")).getAllByRole("listitem");
		expect(items.map((li) => li.textContent)).toEqual([
			"email12 / 15",
			"social14 / 18",
			"referral4 / 6",
			"other2 / 3",
			"unknown5 / 6",
		]);
		const bar = within(items[0] as HTMLElement).getByRole("progressbar");
		expect(bar.getAttribute("aria-label")).toBe("email turnout");
	});

	it("always shows unknown, even at zero, and a dash where a rate has no basis", async () => {
		api.figures.mockImplementation(() =>
			reply({
				...figures,
				registrations: 0,
				attendees: 0,
				attendanceRate: null,
				performanceVsTarget: null,
				totalRevenue: null,
				turnoutBySource: figures.turnoutBySource.map((t) => ({
					...t,
					registrations: 0,
					checkedIn: 0,
				})),
			}),
		);
		renderPage();
		await screen.findByText("unknown");
		expect(screen.getByText("unknown").parentElement?.textContent).toContain(
			"0 / 0",
		);
		expect(screen.getByText("Rate").parentElement?.textContent).toContain("—");
		expect(screen.getByText("vs target").parentElement?.textContent).toContain(
			"—",
		);
		expect(screen.getByText("Revenue: —")).toBeTruthy();
	});

	it("says so when the event is not completed", async () => {
		api.getEvent.mockImplementation(() =>
			reply({ name: "Soon", status: "upcoming" }),
		);
		renderPage();
		expect(await screen.findByText(/not completed yet/)).toBeTruthy();
	});

	it("shows the server's message when the figures cannot be loaded", async () => {
		api.figures.mockImplementation(() =>
			reply({ error: { message: "Event not found" } }, false),
		);
		renderPage();
		expect((await screen.findByRole("alert")).textContent).toBe(
			"Event not found",
		);
	});

	it("asks the user to sign in when the figures request returns 401", async () => {
		api.figures.mockImplementation(() =>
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
			"/sign-in?returnTo=%2Fevents%2F16fd2706-8baf-433b-82eb-8c7fada847da%2Fresults",
		);
	});
});
