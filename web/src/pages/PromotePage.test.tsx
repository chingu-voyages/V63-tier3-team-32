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
	generatePromotion: vi.fn(),
}));

vi.mock("../promo/api", () => ({
	fetchEventInformation: promoApi.fetchEventInformation,
	fetchPreferences: promoApi.fetchPreferences,
	savePreferences: promoApi.savePreferences,
	generatePromotion: promoApi.generatePromotion,
}));

const eventInformation = {
	name: "Spring Meetup",
	date: "2026-12-25",
	time: "00:00",
	startsAt: "2026-12-25T00:00:00+00:00",
	endsAt: "2026-12-25T02:00:00+00:00",
	endTime: "02:00",
	location: "Community Hall",
	registrationLink: null as string | null,
};

const completeEventInformation = {
	...eventInformation,
	registrationLink: "https://example.com/register",
};

const generatedDraft = {
	emailSubject: "Join Spring Meetup",
	emailBody: "Come to Community Hall and register.",
	socialCaption: "Spring Meetup is coming.",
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
	promoApi.generatePromotion.mockResolvedValue({
		status: "generated",
		draft: generatedDraft,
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

function fillCallToAction(value = "Register now") {
	fireEvent.change(screen.getByLabelText(/^Call to action/), {
		target: { value },
	});
}

describe("promote page generate", () => {
	it("blocks Generate and asks for a missing registration link", async () => {
		await renderPage();
		expect(
			(screen.getByRole("button", { name: "Generate" }) as HTMLButtonElement)
				.disabled,
		).toBe(true);
		expect(
			screen.getByText(
				"Missing: registration link. Add them before generating.",
			),
		).toBeTruthy();
		expect(
			screen
				.getByRole("link", { name: "Update the event" })
				.getAttribute("href"),
		).toBe("/events/16fd2706-8baf-433b-82eb-8c7fada847da");
		expect(promoApi.generatePromotion).not.toHaveBeenCalled();
	});

	it("saves the current brief before generating", async () => {
		promoApi.fetchEventInformation.mockResolvedValue(completeEventInformation);
		await renderPage();
		fillCallToAction("Sign up this week");
		fireEvent.click(screen.getByRole("button", { name: "Generate" }));

		await waitFor(() => {
			expect(promoApi.savePreferences).toHaveBeenCalled();
		});
		expect(promoApi.savePreferences).toHaveBeenCalledWith(
			"16fd2706-8baf-433b-82eb-8c7fada847da",
			expect.objectContaining({ callToAction: "Sign up this week" }),
		);
		await waitFor(() => {
			expect(promoApi.generatePromotion).toHaveBeenCalled();
		});
		const saveOrder = promoApi.savePreferences.mock.invocationCallOrder[0];
		const generateOrder =
			promoApi.generatePromotion.mock.invocationCallOrder[0];
		expect(saveOrder).toBeDefined();
		expect(generateOrder).toBeDefined();
		expect(saveOrder ?? 0).toBeLessThan(generateOrder ?? 0);
	});

	it("does not generate when the brief cannot be saved", async () => {
		promoApi.fetchEventInformation.mockResolvedValue(completeEventInformation);
		promoApi.savePreferences.mockResolvedValueOnce({
			status: "error",
			message: "Could not save the promo brief.",
		});
		await renderPage();
		fillCallToAction();
		fireEvent.click(screen.getByRole("button", { name: "Generate" }));

		expect(
			await screen.findByText("Save the brief before generating."),
		).toBeTruthy();
		expect(promoApi.generatePromotion).not.toHaveBeenCalled();
	});

	it("shows a loading state and then the three draft texts", async () => {
		promoApi.fetchEventInformation.mockResolvedValue(completeEventInformation);
		let finish: (value: unknown) => void = () => undefined;
		promoApi.generatePromotion.mockImplementation(
			() =>
				new Promise((resolve) => {
					finish = resolve;
				}),
		);

		await renderPage();
		fillCallToAction();
		fireEvent.click(screen.getByRole("button", { name: "Generate" }));

		expect(await screen.findByText("Generating…")).toBeTruthy();
		expect(screen.getByText("Generating promotion draft…")).toBeTruthy();

		finish({ status: "generated", draft: generatedDraft });

		fireEvent.click(await screen.findByRole("tab", { name: "Promotions" }));
		expect(await screen.findByText("Join Spring Meetup")).toBeTruthy();
		expect(
			screen.getByText("Come to Community Hall and register."),
		).toBeTruthy();
		expect(screen.getByText("Spring Meetup is coming.")).toBeTruthy();
	});

	it("shows an error and Retry after a failed generate", async () => {
		promoApi.fetchEventInformation.mockResolvedValue(completeEventInformation);
		promoApi.generatePromotion.mockResolvedValueOnce({
			status: "error",
			message: "Could not generate the promotion draft. Retry.",
		});

		await renderPage();
		fillCallToAction();
		fireEvent.click(screen.getByRole("button", { name: "Generate" }));

		expect(
			await screen.findByText("Could not generate the promotion draft. Retry."),
		).toBeTruthy();
		promoApi.generatePromotion.mockResolvedValueOnce({
			status: "generated",
			draft: generatedDraft,
		});
		fireEvent.click(screen.getByRole("button", { name: "Retry" }));

		fireEvent.click(await screen.findByRole("tab", { name: "Promotions" }));
		expect(await screen.findByText("Join Spring Meetup")).toBeTruthy();
	});
});
