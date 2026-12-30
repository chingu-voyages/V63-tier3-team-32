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

const auth = vi.hoisted(() => ({
	getSession: vi.fn(),
	signInAnonymously: vi.fn(),
}));

vi.mock("../api", () => ({
	client: {
		api: {
			events: {
				$get: () => Promise.resolve({ ok: true, json: async () => [] }),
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
			signInAnonymously: auth.signInAnonymously,
		},
	}),
}));

vi.mock("@hcaptcha/react-hcaptcha", async () => {
	const { forwardRef, useImperativeHandle } = await import("react");
	return {
		default: forwardRef(function HCaptcha(
			{ onVerify }: { onVerify: (token: string) => void },
			ref,
		) {
			useImperativeHandle(ref, () => ({ resetCaptcha() {} }));
			return (
				<button type="button" onClick={() => onVerify("captcha-token")}>
					Complete captcha
				</button>
			);
		}),
	};
});

function renderPage(path: string) {
	const router = createMemoryRouter(routes, { initialEntries: [path] });
	render(<RouterProvider router={router} />);
	return router;
}

beforeEach(() => {
	auth.getSession.mockResolvedValue({ data: { session: null }, error: null });
	auth.signInAnonymously.mockResolvedValue({
		data: { session: { access_token: "guest-token" } },
		error: null,
	});
});

afterEach(() => {
	cleanup();
	vi.resetAllMocks();
});

describe("sign-in page", () => {
	it("sends the user back to the page they came from", async () => {
		const router = renderPage("/sign-in?returnTo=%2Fevents%2Fnew");
		fireEvent.click(
			await screen.findByRole("button", { name: /complete captcha/i }),
		);
		fireEvent.click(screen.getByRole("button", { name: /continue as guest/i }));
		await waitFor(() =>
			expect(router.state.location.pathname).toBe("/events/new"),
		);
	});

	it("falls back to events when returnTo is not an in-app path", async () => {
		const router = renderPage("/sign-in?returnTo=https://evil.example");
		fireEvent.click(
			await screen.findByRole("button", { name: /complete captcha/i }),
		);
		fireEvent.click(screen.getByRole("button", { name: /continue as guest/i }));
		await waitFor(() => expect(router.state.location.pathname).toBe("/events"));
	});
});
