import {
	cleanup,
	fireEvent,
	render,
	screen,
	within,
} from "@testing-library/react";
import { createMemoryRouter, RouterProvider } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { routes } from "./routes";

const auth = vi.hoisted(() => ({
	getSession: vi.fn(),
}));

vi.mock("./supabase", () => ({
	getSupabaseClient: () => ({
		auth: {
			getSession: auth.getSession,
			onAuthStateChange: () => ({
				data: { subscription: { unsubscribe: () => {} } },
			}),
			signInAnonymously: () =>
				Promise.resolve({ data: { session: null }, error: null }),
		},
	}),
}));

vi.mock("@hcaptcha/react-hcaptcha", () => ({
	default: () => <div data-testid="hcaptcha-mock" />,
}));

vi.mock("./promo/api", () => ({
	fetchEventInformation: () =>
		Promise.resolve({
			status: "loaded",
			eventInformation: {
				name: "Spring Meetup",
				date: "2099-12-25",
				time: "00:00",
				startsAt: "2099-12-25T00:00:00+00:00",
				endsAt: "2099-12-25T02:00:00+00:00",
				endTime: "02:00",
				location: "Community Hall",
				registrationLink: null,
			},
		}),
	fetchPreferences: () => Promise.resolve({ status: "none" }),
	fetchPromotions: () => Promise.resolve({ status: "loaded", promotions: [] }),
	generatePromotion: () =>
		Promise.resolve({
			status: "generated",
			draft: {
				id: "44444444-4444-4444-4444-444444444444",
				sentDate: null,
				emailSubject: "Join",
				emailBody: "Come",
				socialCaption: "See you",
			},
		}),
	savePreferences: () =>
		Promise.resolve({
			status: "saved",
			preferences: {
				promoDate: "2026-12-01",
				audience: "General Public & Communities",
				purpose: "Upcoming Event Announcement",
				tone: "Friendly & Energetic",
				callToAction: "Register now",
			},
		}),
}));

// The events page still shows the scaffold's demo list, which calls the API.
vi.mock("./api", () => {
	const json =
		(body: unknown, status = 200) =>
		() =>
			Promise.resolve({
				ok: status >= 200 && status < 300,
				status,
				json: () => Promise.resolve(body),
			});
	return {
		client: {
			api: {
				events: {
					$get: json([]),
					":id": {
						$get: json({
							id: "16fd2706-8baf-433b-82eb-8c7fada847da",
							name: "Spring Meetup",
							startsAt: "2099-01-15T18:30:00+00:00",
							endsAt: "2099-01-15T20:30:00+00:00",
							revenue: null,
							timezone: "Europe/London",
							location: "Community Hall",
							status: "upcoming",
						}),
					},
					":eventId": { registrations: { $get: json([]) } },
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

beforeEach(() => {
	auth.getSession.mockResolvedValue({ data: { session: null }, error: null });
});

afterEach(() => {
	cleanup();
	vi.resetAllMocks();
});

describe("layout (every page)", () => {
	it.each([
		"/",
		"/sign-in",
		"/events",
		"/events/16fd2706-8baf-433b-82eb-8c7fada847da",
		"/events/16fd2706-8baf-433b-82eb-8c7fada847da/promote",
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

	it('has a "Try as guest" link to the sign-in page', async () => {
		renderAt("/");
		const cta = await screen.findByRole("link", { name: /try as guest/i });
		expect(cta.getAttribute("href")).toBe("/sign-in");
	});

	it('opens the sign-in page from "Try as guest"', async () => {
		const router = renderAt("/");
		fireEvent.click(await screen.findByRole("link", { name: /try as guest/i }));
		expect(router.state.location.pathname).toBe("/sign-in");
		expect(
			await screen.findByRole("heading", { name: "Sign in" }),
		).toBeTruthy();
		expect(
			await screen.findByRole("button", { name: /continue as guest/i }),
		).toBeTruthy();
	});

	it("hides Try as guest and links to events when a session exists", async () => {
		auth.getSession.mockResolvedValue({
			data: { session: { access_token: "guest-token" } },
			error: null,
		});
		renderAt("/");
		const cta = await screen.findByRole("link", { name: /go to events/i });
		expect(cta.getAttribute("href")).toBe("/events");
		expect(screen.queryByRole("link", { name: /try as guest/i })).toBeNull();
	});
});

describe("event and promote pages", () => {
	it("links from the event page to promote", async () => {
		const router = renderAt("/events/16fd2706-8baf-433b-82eb-8c7fada847da");
		const main = screen.getByRole("main");
		fireEvent.click(await within(main).findByRole("link", { name: "Promote" }));
		expect(router.state.location.pathname).toBe(
			"/events/16fd2706-8baf-433b-82eb-8c7fada847da/promote",
		);
	});

	it("shows the brief form on the promote page", async () => {
		renderAt("/events/16fd2706-8baf-433b-82eb-8c7fada847da/promote");
		const main = screen.getByRole("main");
		expect(
			await within(main).findByRole("heading", { name: /Promote/i }),
		).toBeTruthy();
		expect(within(main).getByRole("heading", { name: "Brief" })).toBeTruthy();
		expect(
			within(main).getByRole("heading", { name: "Promotion" }),
		).toBeTruthy();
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
