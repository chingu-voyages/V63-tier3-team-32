import {
	cleanup,
	fireEvent,
	render,
	screen,
	within,
} from "@testing-library/react";
import { createMemoryRouter, RouterProvider } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import { routes } from "./routes";

function json(body: unknown, status = 200) {
	return () =>
		Promise.resolve({
			ok: status >= 200 && status < 300,
			status,
			json: () => Promise.resolve(body),
		});
}

vi.mock("./supabase", () => ({
	getSupabaseClient: () => ({
		auth: {
			getSession: () =>
				Promise.resolve({ data: { session: null }, error: null }),
			signInAnonymously: () =>
				Promise.resolve({ data: { session: null }, error: null }),
		},
	}),
}));

vi.mock("@hcaptcha/react-hcaptcha", () => ({
	default: () => <div data-testid="hcaptcha-mock" />,
}));

// The events page still shows the scaffold's demo list, which calls the API.
// PromotePage loads event facts and the promo brief on mount.
vi.mock("./api", () => {
	return {
		client: {
			api: {
				events: {
					$get: json([]),
					":id": {
						$get: json({
							id: "evt_1",
							name: "Spring Meetup",
							date: "2026-12-25",
							time: "00:00",
							location: "Community Hall",
						}),
					},
					":eventId": {
						registrations: { $get: json([]) },
						"promo-brief": {
							$get: json(
								{
									error: {
										code: "not_found",
										message: "Promo brief not found",
									},
								},
								404,
							),
							$put: json({
								id: "brief_1",
								eventId: "evt_1",
								promoDate: "2026-12-01",
								audience: "General Public & Communities",
								purpose: "Upcoming Event Announcement",
								tone: "Friendly & Energetic",
								callToAction: "Register now",
								createdAt: "2026-12-01T00:00:00.000Z",
								updatedAt: "2026-12-01T00:00:00.000Z",
							}),
						},
					},
				},
			},
		},
	};
});

const REPO_URL = "https://github.com/chingu-voyages/V63-tier3-team-32";

function renderAt(path: string) {
	const router = createMemoryRouter(routes, { initialEntries: [path] });
	render(<RouterProvider router={router} />);
	return router;
}

afterEach(cleanup);

describe("layout (every page)", () => {
	it.each([
		"/",
		"/events",
		"/events/evt_1",
		"/events/evt_1/promote",
		"/results",
		"/does-not-exist",
	])("shows the header, main area and footer on %s", (path) => {
		renderAt(path);
		expect(screen.getByRole("banner")).toBeTruthy(); // <header>
		expect(screen.getByRole("main")).toBeTruthy(); // <main>
		expect(screen.getByRole("contentinfo")).toBeTruthy(); // <footer>
	});

	it("shows the app name in the header, linking home", () => {
		renderAt("/results");
		const header = screen.getByRole("banner");
		const name = within(header).getByRole("link", { name: "Event Planner" });
		expect(name.getAttribute("href")).toBe("/");
	});

	it("puts the page content inside <main>", () => {
		renderAt("/results");
		const main = screen.getByRole("main");
		expect(within(main).getByRole("heading", { name: "Results" })).toBeTruthy();
	});
});

describe("navigation", () => {
	it("has Home and Results links in a navigation landmark", () => {
		renderAt("/");
		const nav = within(screen.getByRole("banner")).getByRole("navigation");
		expect(
			within(nav).getByRole("link", { name: "Home" }).getAttribute("href"),
		).toBe("/");
		expect(
			within(nav).getByRole("link", { name: "Results" }).getAttribute("href"),
		).toBe("/results");
	});

	it("marks the current page's link with aria-current", () => {
		renderAt("/results");
		const nav = screen.getByRole("navigation");
		expect(
			within(nav)
				.getByRole("link", { name: "Results" })
				.getAttribute("aria-current"),
		).toBe("page");
		expect(
			within(nav)
				.getByRole("link", { name: "Home" })
				.getAttribute("aria-current"),
		).toBeNull();
	});

	it("goes to the Results page when its link is clicked", () => {
		const router = renderAt("/");
		fireEvent.click(screen.getByRole("link", { name: "Results" }));
		expect(router.state.location.pathname).toBe("/results");
	});
});

describe("footer", () => {
	it("links to the GitHub repo", () => {
		renderAt("/");
		const footer = screen.getByRole("contentinfo");
		const links = within(footer).getAllByRole("link");
		expect(links.some((a) => a.getAttribute("href") === REPO_URL)).toBe(true);
	});
});

describe("landing page", () => {
	it("explains the app with one main heading", () => {
		renderAt("/");
		const main = screen.getByRole("main");
		expect(within(main).getAllByRole("heading", { level: 1 })).toHaveLength(1);
	});

	it('has a "Try as guest" link to the sign-in page', () => {
		renderAt("/");
		const cta = screen.getByRole("link", { name: /try as guest/i });
		expect(cta.getAttribute("href")).toBe("/sign-in");
	});

	it('opens the sign-in page from "Try as guest"', async () => {
		const router = renderAt("/");
		fireEvent.click(screen.getByRole("link", { name: /try as guest/i }));
		expect(router.state.location.pathname).toBe("/sign-in");
		expect(
			await screen.findByRole("heading", { name: "Sign in" }),
		).toBeTruthy();
		expect(
			await screen.findByRole("button", { name: /continue as guest/i }),
		).toBeTruthy();
	});
});

describe("event and promote pages", () => {
	it("links from the event page to promote", () => {
		const router = renderAt("/events/evt_1");
		const main = screen.getByRole("main");
		fireEvent.click(within(main).getByRole("link", { name: "Promote" }));
		expect(router.state.location.pathname).toBe("/events/evt_1/promote");
	});

	it("shows the brief form on the promote page", async () => {
		renderAt("/events/evt_1/promote");
		const main = screen.getByRole("main");
		expect(
			await within(main).findByRole("heading", { name: /Promote/i }),
		).toBeTruthy();
		expect(within(main).getByRole("tab", { name: "Brief" })).toBeTruthy();
		expect(
			within(main).getByRole("button", { name: /Save brief/i }),
		).toBeTruthy();
	});
});

describe("not found page", () => {
	it("shows a not-found message with a link back home", () => {
		renderAt("/does-not-exist");
		const main = screen.getByRole("main");
		expect(
			within(main).getByRole("heading", { name: /page not found/i }),
		).toBeTruthy();
		const back = within(main)
			.getAllByRole("link")
			.find((a) => a.getAttribute("href") === "/");
		expect(back).toBeTruthy();
	});
});
