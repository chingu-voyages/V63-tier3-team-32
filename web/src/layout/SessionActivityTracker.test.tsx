import { act, cleanup, fireEvent, render } from "@testing-library/react";
import { createMemoryRouter, RouterProvider } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
	getLastUserActivity,
	recordUserActivity,
	USER_IDLE_TIMEOUT,
} from "../sessionActivity";
import { SessionActivityTracker } from "./SessionActivityTracker";

type TestSession = Readonly<{ access_token: string }>;
type AuthListener = (event: string, session: TestSession | null) => void;

const auth = vi.hoisted(() => ({
	onAuthStateChange: vi.fn(),
	signOut: vi.fn(),
	unsubscribe: vi.fn(),
}));

vi.mock("../supabase", () => ({
	getSupabaseClient: () => ({ auth }),
}));

const SESSION = { access_token: "test-token" } as const satisfies TestSession;
const NOW = Date.parse("2026-12-30T10:00:00.000Z");

let listeners: AuthListener[] = [];

function emitAuthChange(event: string, session: TestSession | null) {
	act(() => {
		for (const listener of listeners) listener(event, session);
	});
}

function renderTracker(session: TestSession | null) {
	const router = createMemoryRouter(
		[{ path: "*", element: <SessionActivityTracker /> }],
		{ initialEntries: ["/events"] },
	);
	const view = render(<RouterProvider router={router} />);
	emitAuthChange("INITIAL_SESSION", session);
	return { router, view };
}

async function advanceTime(milliseconds: number) {
	await act(async () => {
		await vi.advanceTimersByTimeAsync(milliseconds);
	});
}

beforeEach(() => {
	vi.useFakeTimers();
	vi.setSystemTime(NOW);
	localStorage.clear();
	listeners = [];
	auth.onAuthStateChange.mockImplementation((listener: AuthListener) => {
		listeners.push(listener);
		return { data: { subscription: { unsubscribe: auth.unsubscribe } } };
	});
	auth.unsubscribe.mockImplementation(() => {
		listeners = [];
	});
	auth.signOut.mockResolvedValue({ error: null });
});

afterEach(() => {
	cleanup();
	vi.resetAllMocks();
	vi.useRealTimers();
	localStorage.clear();
});

describe("SessionActivityTracker", () => {
	it("should sign out when the stored activity time has expired", async () => {
		recordUserActivity(NOW - USER_IDLE_TIMEOUT - 1);

		const { router } = renderTracker(SESSION);
		await advanceTime(0);

		expect(auth.signOut).toHaveBeenCalledOnce();
		expect(router.state.location.pathname).toBe("/");
		expect(getLastUserActivity()).toBeNull();
	});

	it("should record the current time when no activity time is stored", () => {
		renderTracker(SESSION);

		expect(getLastUserActivity()).toBe(NOW);
		expect(auth.signOut).not.toHaveBeenCalled();
	});

	it("should sign out after the idle limit when the user signs in after load", async () => {
		renderTracker(null);
		expect(getLastUserActivity()).toBeNull();

		emitAuthChange("SIGNED_IN", SESSION);
		await advanceTime(USER_IDLE_TIMEOUT);

		expect(auth.signOut).toHaveBeenCalledOnce();
	});

	it("should not restart tracking when the token is refreshed", () => {
		renderTracker(SESSION);
		localStorage.clear();

		emitAuthChange("TOKEN_REFRESHED", SESSION);

		expect(getLastUserActivity()).toBeNull();
	});

	it("should stop tracking when the session ends", async () => {
		renderTracker(SESSION);

		emitAuthChange("SIGNED_OUT", null);
		await advanceTime(USER_IDLE_TIMEOUT);
		fireEvent.click(window);

		expect(auth.signOut).not.toHaveBeenCalled();
		expect(getLastUserActivity()).toBeNull();
	});

	it("should keep the new session when signing in after an expired activity time was left behind", async () => {
		recordUserActivity(NOW - USER_IDLE_TIMEOUT - 1);
		renderTracker(null);

		emitAuthChange("SIGNED_IN", SESSION);
		await advanceTime(0);

		expect(auth.signOut).not.toHaveBeenCalled();
		expect(getLastUserActivity()).toBe(NOW);
	});

	it("should remove its subscription, listeners, and timer when unmounted", async () => {
		const { view } = renderTracker(SESSION);

		view.unmount();
		await advanceTime(USER_IDLE_TIMEOUT);
		fireEvent.click(window);

		expect(auth.unsubscribe).toHaveBeenCalledOnce();
		expect(auth.signOut).not.toHaveBeenCalled();
		expect(getLastUserActivity()).toBe(NOW);
	});
});
