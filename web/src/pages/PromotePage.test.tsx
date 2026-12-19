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

const promoApi = vi.hoisted(() => ({
	fetchEventInformation: vi.fn(),
	fetchPreferences: vi.fn(),
	savePreferences: vi.fn(),
}));

vi.mock("../promo/api", () => ({
	fetchEventInformation: promoApi.fetchEventInformation,
	fetchPreferences: promoApi.fetchPreferences,
	savePreferences: promoApi.savePreferences,
}));

const eventInformation = {
	name: "Spring Meetup",
	date: "2026-12-25",
	time: "00:00",
	location: "Community Hall",
	registrationLink: null,
};

const defaultPreferences = {
	promoDate: "2026-12-01",
	audience: "General Public & Communities",
	purpose: "Upcoming Event Announcement",
	tone: "Friendly & Energetic",
	callToAction: "Register now",
};

async function renderPage() {
	const router = createMemoryRouter(routes, {
		initialEntries: ["/events/16fd2706-8baf-433b-82eb-8c7fada847da/promote"],
	});
	render(<RouterProvider router={router} />);
	expect(
		await screen.findByRole("heading", { name: /Promote · Spring Meetup/i }),
	).toBeTruthy();
	await waitFor(() => {
		expect(screen.queryByText("Loading brief…")).toBeNull();
	});
}

beforeEach(() => {
	promoApi.fetchEventInformation.mockResolvedValue(eventInformation);
	promoApi.fetchPreferences.mockResolvedValue({ status: "none" });
	promoApi.savePreferences.mockResolvedValue({
		status: "saved",
		preferences: defaultPreferences,
	});
});

afterEach(() => {
	cleanup();
	vi.resetAllMocks();
});

describe("promote page custom fields", () => {
	it("shows a custom text box when Other is selected", async () => {
		await renderPage();

		expect(screen.queryByLabelText("Custom audience")).toBeNull();
		expect(screen.queryByLabelText("Custom purpose")).toBeNull();
		expect(screen.queryByLabelText("Custom tone")).toBeNull();

		fireEvent.change(screen.getByRole("combobox", { name: /^Audience/ }), {
			target: { value: "Other" },
		});
		expect(screen.getByLabelText("Custom audience")).toBeTruthy();

		fireEvent.change(screen.getByRole("combobox", { name: /^Purpose/ }), {
			target: { value: "Other" },
		});
		expect(screen.getByLabelText("Custom purpose")).toBeTruthy();

		fireEvent.change(screen.getByRole("combobox", { name: /^Tone/ }), {
			target: { value: "Other" },
		});
		expect(screen.getByLabelText("Custom tone")).toBeTruthy();
	});

	it("saves custom audience, purpose, and tone from Other", async () => {
		await renderPage();

		fireEvent.change(screen.getByRole("combobox", { name: /^Audience/ }), {
			target: { value: "Other" },
		});
		fireEvent.change(screen.getByLabelText("Custom audience"), {
			target: { value: "Local volunteers" },
		});

		fireEvent.change(screen.getByRole("combobox", { name: /^Purpose/ }), {
			target: { value: "Other" },
		});
		fireEvent.change(screen.getByLabelText("Custom purpose"), {
			target: { value: "Recruit door staff" },
		});

		fireEvent.change(screen.getByRole("combobox", { name: /^Tone/ }), {
			target: { value: "Other" },
		});
		fireEvent.change(screen.getByLabelText("Custom tone"), {
			target: { value: "Urgent but kind" },
		});

		fireEvent.change(screen.getByLabelText(/^Call to action/), {
			target: { value: "Sign up this week" },
		});

		fireEvent.click(screen.getByRole("button", { name: /Save brief/i }));

		await waitFor(() => {
			expect(promoApi.savePreferences).toHaveBeenCalled();
		});
		expect(promoApi.savePreferences).toHaveBeenCalledWith(
			"16fd2706-8baf-433b-82eb-8c7fada847da",
			expect.objectContaining({
				audience: "Local volunteers",
				purpose: "Recruit door staff",
				tone: "Urgent but kind",
				callToAction: "Sign up this week",
			}),
		);
	});

	it("shows Other and the custom text when a saved brief is not a preset", async () => {
		promoApi.fetchPreferences.mockResolvedValue({
			status: "loaded",
			preferences: {
				promoDate: "2026-12-01",
				audience: "Local volunteers",
				purpose: "Recruit door staff",
				tone: "Urgent but kind",
				callToAction: "Sign up this week",
			},
		});

		await renderPage();
		expect(await screen.findByLabelText("Custom audience")).toHaveProperty(
			"value",
			"Local volunteers",
		);
		expect(screen.getByLabelText("Custom purpose")).toHaveProperty(
			"value",
			"Recruit door staff",
		);
		expect(screen.getByLabelText("Custom tone")).toHaveProperty(
			"value",
			"Urgent but kind",
		);
		expect(screen.getByRole("combobox", { name: /^Audience/ })).toHaveProperty(
			"value",
			"Other",
		);
		expect(screen.getByRole("combobox", { name: /^Purpose/ })).toHaveProperty(
			"value",
			"Other",
		);
		expect(screen.getByRole("combobox", { name: /^Tone/ })).toHaveProperty(
			"value",
			"Other",
		);
	});
});
