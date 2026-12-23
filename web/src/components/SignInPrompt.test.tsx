import { cleanup, render, screen } from "@testing-library/react";
import { createMemoryRouter, RouterProvider } from "react-router";
import { afterEach, describe, expect, it } from "vitest";
import { SignInPrompt } from "./SignInPrompt";

afterEach(cleanup);

describe("SignInPrompt", () => {
	it("asks the user to sign in and returns them to the current page", () => {
		const router = createMemoryRouter(
			[{ path: "/events/evt-1", element: <SignInPrompt /> }],
			{ initialEntries: ["/events/evt-1"] },
		);
		render(<RouterProvider router={router} />);
		expect(screen.getByText("Please sign in to continue.")).toBeTruthy();
		expect(
			screen.getByRole("link", { name: "Sign in" }).getAttribute("href"),
		).toBe("/sign-in?returnTo=%2Fevents%2Fevt-1");
	});
});
