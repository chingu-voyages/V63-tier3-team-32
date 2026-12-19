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
vi.mock("./api", () => {
	const json = (body: unknown) => () =>
		Promise.resolve({ ok: true, json: () => Promise.resolve(body) });
	return {
		client: {
			api: {
				events: {
					$get: json([]),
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

afterEach(cleanup);

describe("layout (every page)", () => {
	it.each(["/", "/sign-in", "/events", "/results", "/does-not-exist"])(
		"shows the header, main area and footer on %s",
		(path) => {
			renderAt(path);
			expect(screen.getByRole("banner")).toBeTruthy(); // <header>
			expect(screen.getByRole("main")).toBeTruthy(); // <main>
			expect(screen.getByRole("contentinfo")).toBeTruthy(); // <footer>
		},
	);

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
