import {
	cleanup,
	fireEvent,
	render,
	screen,
	within,
} from "@testing-library/react";
import { createMemoryRouter, RouterProvider } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { EventFigures } from "../results/types";
import { routes } from "../routes";

const api = vi.hoisted(() => ({ figures: vi.fn() }));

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
				":eventId": { figures: { $get: api.figures } },
			},
		},
	},
}));

const CHART_SIZE = { width: 800, height: 320 } as const;

const CHART_TITLES = [
	"Daily Registrations Before Event",
	"Registrations vs Attendance",
	"Registration Activity by Day of Week",
	"Audience Composition",
	"How People Found Your Event",
] as const;

function reply(body: unknown, isOk = true) {
	return Promise.resolve({ ok: isOk, json: () => Promise.resolve(body) });
}

const FIGURES = {
	name: "Community Tech Meetup",
	status: "completed",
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
	turnoutBySegment: [
		{ segment: "Working Professionals", registrations: 14, checkedIn: 11 },
		{ segment: "Students & Academicians", registrations: 10, checkedIn: 8 },
		{
			segment: "Entrepreneurs & Business Leaders",
			registrations: 6,
			checkedIn: 4,
		},
		{
			segment: "Arts, Music & Entertainment Enthusiasts",
			registrations: 5,
			checkedIn: 4,
		},
		{
			segment: "Lifestyle & Hobby Enthusiasts",
			registrations: 7,
			checkedIn: 5,
		},
		{
			segment: "General Public & Communities",
			registrations: 4,
			checkedIn: 3,
		},
		{ segment: "unknown", registrations: 2, checkedIn: 2 },
	],
	registrationsByDay: [
		{ date: "2026-12-01", daysBeforeEvent: 14, registrations: 2 },
		{ date: "2026-12-08", daysBeforeEvent: 7, registrations: 10 },
		{ date: "2026-12-14", daysBeforeEvent: 1, registrations: 20 },
		{ date: "2026-12-15", daysBeforeEvent: 0, registrations: 16 },
	],
	earlierRegistrations: 0,
	registrationsByDayOfWeek: [
		{ dayOfWeek: "Monday", registrations: 20 },
		{ dayOfWeek: "Tuesday", registrations: 28 },
		{ dayOfWeek: "Wednesday", registrations: 0 },
		{ dayOfWeek: "Thursday", registrations: 0 },
		{ dayOfWeek: "Friday", registrations: 0 },
		{ dayOfWeek: "Saturday", registrations: 0 },
		{ dayOfWeek: "Sunday", registrations: 0 },
	],
	feedbackSummary: {
		responseCount: 0,
		avgOverallRating: null,
		wouldAttendAgainRate: null,
	},
} satisfies EventFigures;

const EMPTY_FIGURES = {
	...FIGURES,
	registrations: 0,
	attendees: 0,
	attendanceRate: null,
	performanceVsTarget: null,
	totalRevenue: null,
	turnoutBySource: FIGURES.turnoutBySource.map((sourceTurnout) => ({
		...sourceTurnout,
		registrations: 0,
		checkedIn: 0,
	})),
	turnoutBySegment: FIGURES.turnoutBySegment.map((segmentTurnout) => ({
		...segmentTurnout,
		registrations: 0,
		checkedIn: 0,
	})),
	registrationsByDay: FIGURES.registrationsByDay.map((day) => ({
		...day,
		registrations: 0,
	})),
	registrationsByDayOfWeek: FIGURES.registrationsByDayOfWeek.map(
		(weekdayRegistrations) => ({
			...weekdayRegistrations,
			registrations: 0,
		}),
	),
} satisfies EventFigures;

function renderPage() {
	const router = createMemoryRouter(routes, {
		initialEntries: ["/events/16fd2706-8baf-433b-82eb-8c7fada847da/results"],
	});
	render(<RouterProvider router={router} />);
}

async function findChart(title: (typeof CHART_TITLES)[number]) {
	const heading = await screen.findByRole("heading", { name: title });
	const chart = heading.parentElement;
	if (!chart) throw new Error(`No chart found for ${title}`);
	return within(chart);
}

function hoverFirstPieSlice(title: (typeof CHART_TITLES)[number]) {
	const heading = screen.getByRole("heading", { name: title });
	const slice = heading.parentElement?.querySelector(".recharts-pie-sector");
	if (!slice) throw new Error(`No pie slice found for ${title}`);
	fireEvent.mouseOver(slice);
}

function readKpiCardText(label: string) {
	return screen.getByText(label, { selector: "dt" }).parentElement?.textContent;
}

beforeEach(() => {
	api.figures.mockImplementation(() => reply(FIGURES));
	// The test DOM has no layout, so the charts need a size to render.
	vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(
		CHART_SIZE.width,
	);
	vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockReturnValue(
		CHART_SIZE.height,
	);
	// Reduced motion skips the chart animations, so pie labels render at once.
	const matchMedia = window.matchMedia.bind(window);
	vi.spyOn(window, "matchMedia").mockImplementation((query) => {
		const mediaQueryList = matchMedia(query);
		if (query.includes("prefers-reduced-motion")) {
			vi.spyOn(mediaQueryList, "matches", "get").mockReturnValue(true);
		}
		return mediaQueryList;
	});
});

afterEach(() => {
	cleanup();
	vi.resetAllMocks();
	vi.restoreAllMocks();
});

describe("event results page", () => {
	it("should show the KPI cards and revenue when the figures load", async () => {
		renderPage();

		expect(
			await screen.findByRole("heading", {
				name: "Results · Community Tech Meetup",
			}),
		).toBeTruthy();
		expect(readKpiCardText("Total Registrations")).toContain("48");
		expect(readKpiCardText("Actual Attendance")).toContain("37");
		expect(readKpiCardText("Turnout Rate")).toContain("77.1%");
		expect(readKpiCardText("No-show Rate")).toContain("22.9%");
		expect(screen.getByText("Revenue: 240.00")).toBeTruthy();
		expect(screen.queryByText(/not completed yet/)).toBeNull();
	});

	it("should render every chart when the event has registrations", async () => {
		renderPage();

		const dailyChart = await findChart("Daily Registrations Before Event");
		expect(await dailyChart.findByText("Event")).toBeTruthy();

		const attendanceChart = await findChart("Registrations vs Attendance");
		expect(await attendanceChart.findByText("Professionals")).toBeTruthy();
		expect(attendanceChart.getByText("Did not attend")).toBeTruthy();

		const weekdayChart = await findChart(
			"Registration Activity by Day of Week",
		);
		expect(await weekdayChart.findByText("Monday")).toBeTruthy();

		const audienceChart = await findChart("Audience Composition");
		expect(await audienceChart.findByText("29%")).toBeTruthy();

		const sourceChart = await findChart("How People Found Your Event");
		expect(await sourceChart.findByText("38%")).toBeTruthy();

		expect(screen.queryByText("No registrations yet.")).toBeNull();
	});

	it.each([
		{ title: "Audience Composition", category: "Working Professionals" },
		{ title: "How People Found Your Event", category: "Email" },
	] as const)(
		"should name a pie slice in $title when it is hovered",
		async ({ title, category }) => {
			renderPage();

			const chart = await findChart(title);
			expect(chart.queryByText(category)).toBeNull();

			hoverFirstPieSlice(title);

			expect(await chart.findByText(category)).toBeTruthy();
		},
	);

	it.each(CHART_TITLES)(
		"should show an empty state in %s when the event has no registrations",
		async (title) => {
			api.figures.mockImplementation(() => reply(EMPTY_FIGURES));

			renderPage();

			const chart = await findChart(title);
			expect(chart.getByText("No registrations yet.")).toBeTruthy();
		},
	);

	it("should show a dash for rates and revenue when the event has no registrations", async () => {
		api.figures.mockImplementation(() => reply(EMPTY_FIGURES));

		renderPage();

		expect(await screen.findByText("Revenue: —")).toBeTruthy();
		expect(readKpiCardText("Turnout Rate")).toContain("—");
		expect(readKpiCardText("No-show Rate")).toContain("—");
	});

	it("should show the earlier registrations count when some were made before the daily period", async () => {
		api.figures.mockImplementation(() =>
			reply({ ...FIGURES, earlierRegistrations: 12 }),
		);

		renderPage();

		const dailyChart = await findChart("Daily Registrations Before Event");
		expect(
			dailyChart.getByText("12 registrations before this period"),
		).toBeTruthy();
	});

	it("should keep the daily chart when every registration was made before the daily period", async () => {
		api.figures.mockImplementation(() =>
			reply({
				...FIGURES,
				registrationsByDay: EMPTY_FIGURES.registrationsByDay,
				earlierRegistrations: FIGURES.registrations,
			}),
		);

		renderPage();

		const dailyChart = await findChart("Daily Registrations Before Event");
		expect(
			dailyChart.getByText("48 registrations before this period"),
		).toBeTruthy();
		expect(dailyChart.queryByText("No registrations yet.")).toBeNull();
	});

	it("should hide the earlier registrations count when none were made before the daily period", async () => {
		renderPage();

		const dailyChart = await findChart("Daily Registrations Before Event");
		expect(dailyChart.queryByText(/before this period/)).toBeNull();
	});

	it("should say the figures are partial when the event is not completed", async () => {
		api.figures.mockImplementation(() =>
			reply({ ...FIGURES, name: "Soon", status: "upcoming" }),
		);

		renderPage();

		expect(await screen.findByText(/not completed yet/)).toBeTruthy();
	});

	it("should show the server's message when the figures cannot be loaded", async () => {
		api.figures.mockImplementation(() =>
			reply({ error: { message: "Event not found" } }, false),
		);

		renderPage();

		expect((await screen.findByRole("alert")).textContent).toBe(
			"Event not found",
		);
	});

	it("should ask the user to sign in when the figures request returns 401", async () => {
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
