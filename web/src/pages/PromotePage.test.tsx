import {
	act,
	cleanup,
	fireEvent,
	render,
	screen,
	waitFor,
	within,
} from "@testing-library/react";
import { createMemoryRouter, RouterProvider } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type {
	EventInformation,
	EventPromotionPreferenceForm,
	PromoDraft,
} from "../promo/types";
import { routes } from "../routes";

const promoApi = vi.hoisted(() => ({
	fetchEventInformation: vi.fn(),
	fetchPreferences: vi.fn(),
	fetchPromotions: vi.fn(),
	savePreferences: vi.fn(),
	generatePromotion: vi.fn(),
	revisePromotion: vi.fn(),
	sendPromotion: vi.fn(),
}));

vi.mock("../promo/api", () => promoApi);

vi.mock("../supabase", () => ({
	getSupabaseClient: () => ({
		auth: {
			onAuthStateChange: () => ({
				data: { subscription: { unsubscribe: () => {} } },
			}),
		},
	}),
}));

const EVENT_ID = "16fd2706-8baf-433b-82eb-8c7fada847da";
const OTHER_EVENT_ID = "26fd2706-8baf-433b-82eb-8c7fada847da";
const PROMOTE_PATH = `/events/${EVENT_ID}/promote` as const;

const EVENT_INFORMATION = {
	name: "Spring Meetup",
	date: "2099-12-25",
	time: "00:00",
	startsAt: "2099-12-25T00:00:00+00:00",
	endsAt: "2099-12-25T02:00:00+00:00",
	endTime: "02:00",
	location: "Community Hall",
	registrationLink: null,
} as const satisfies EventInformation;

const COMPLETE_EVENT_INFORMATION = {
	...EVENT_INFORMATION,
	registrationLink: "https://example.com/register",
} as const satisfies EventInformation;

const GENERATED_DRAFT = {
	id: "44444444-4444-4444-8444-444444444444",
	eventId: EVENT_ID,
	promoBriefId: null,
	sentDate: null,
	emailSubject: "Join Spring Meetup",
	emailBody: "Come to Community Hall and register.",
	socialCaption: "Spring Meetup is coming.",
	revisionInstruction: null,
	createdAt: "2026-12-28T00:00:00+00:00",
	updatedAt: "2026-12-28T00:00:00+00:00",
} as const satisfies PromoDraft;

const REVISED_DRAFT = {
	...GENERATED_DRAFT,
	emailSubject: "Spring Meetup this Saturday",
	emailBody: "Drop in at Community Hall and register.",
	socialCaption: "Come along to Spring Meetup.",
} as const satisfies PromoDraft;

const SENT_PROMOTION = {
	...GENERATED_DRAFT,
	sentDate: "2026-12-28T09:00:00.000Z",
} as const satisfies PromoDraft;

const DEFAULT_PREFERENCES = {
	promoDate: "2026-12-01",
	audience: "General Public & Communities",
	purpose: "Upcoming Event Announcement",
	tone: "Friendly & Energetic",
	callToAction: "Register now",
} as const satisfies EventPromotionPreferenceForm;

function renderRoute() {
	const router = createMemoryRouter(routes, {
		initialEntries: [PROMOTE_PATH],
	});
	render(<RouterProvider router={router} />);
	return router;
}

async function renderPage() {
	const router = renderRoute();
	expect(
		await screen.findByRole("heading", { name: /Promote · Spring Meetup/i }),
	).toBeTruthy();
	await waitFor(() => {
		expect(screen.queryByText("Loading brief…")).toBeNull();
	});
	return router;
}

function mockCompleteEvent() {
	promoApi.fetchEventInformation.mockResolvedValue({
		status: "loaded",
		eventInformation: COMPLETE_EVENT_INFORMATION,
	});
}

function button(name: string) {
	return screen.getByRole("button", { name });
}

function click(name: string) {
	fireEvent.click(button(name));
}

function fill(label: string | RegExp, value: string) {
	fireEvent.change(screen.getByLabelText(label), { target: { value } });
}

function select(name: RegExp, value: string) {
	fireEvent.change(screen.getByRole("combobox", { name }), {
		target: { value },
	});
}

function fillCallToAction(value = "Register now") {
	fill(/^Call to action/, value);
}

function fillRevisionInstruction(value = "Make it shorter and friendlier") {
	fill("Revision instructions", value);
}

function deferred<TValue>() {
	let resolve: (value: TValue) => void = () => undefined;
	const promise = new Promise<TValue>((done) => {
		resolve = done;
	});
	return { promise, resolve };
}

async function generateReadyDraft() {
	mockCompleteEvent();
	await renderPage();
	fillCallToAction();
	click("Generate");
	expect(await screen.findByText("Join Spring Meetup")).toBeTruthy();
}

beforeEach(() => {
	promoApi.fetchEventInformation.mockResolvedValue({
		status: "loaded",
		eventInformation: EVENT_INFORMATION,
	});
	promoApi.fetchPreferences.mockResolvedValue({ status: "none" });
	promoApi.fetchPromotions.mockResolvedValue({
		status: "loaded",
		promotions: [],
	});
	promoApi.savePreferences.mockResolvedValue({
		status: "saved",
		preferences: DEFAULT_PREFERENCES,
	});
	promoApi.generatePromotion.mockResolvedValue({
		status: "generated",
		draft: GENERATED_DRAFT,
	});
	promoApi.revisePromotion.mockResolvedValue({
		status: "revised",
		draft: REVISED_DRAFT,
	});
	promoApi.sendPromotion.mockResolvedValue({
		status: "sent",
		promotion: SENT_PROMOTION,
	});
});

afterEach(() => {
	cleanup();
	vi.resetAllMocks();
});

describe("promote page loading", () => {
	it("should show Event not found when the event is missing", async () => {
		promoApi.fetchEventInformation.mockResolvedValue({ status: "not_found" });

		renderRoute();

		expect(await screen.findByRole("alert")).toHaveProperty(
			"textContent",
			"Event not found",
		);
		expect(
			screen.queryByRole("heading", { name: /Promote · Event/i }),
		).toBeNull();
	});

	it("should request the brief and promotions when the event is still loading", async () => {
		promoApi.fetchEventInformation.mockReturnValue(deferred<unknown>().promise);

		renderRoute();

		await waitFor(() => {
			expect(promoApi.fetchPreferences).toHaveBeenCalledWith(EVENT_ID);
		});
		expect(promoApi.fetchPromotions).toHaveBeenCalledWith(EVENT_ID);
	});

	it.each(["fetchPreferences", "fetchPromotions"] as const)(
		"should show Event not found when the event is missing and %s fails",
		async (request) => {
			const eventRequest = deferred<unknown>();
			promoApi.fetchEventInformation.mockReturnValue(eventRequest.promise);
			promoApi[request].mockRejectedValue(new Error("Network down"));

			renderRoute();
			await waitFor(() => {
				expect(promoApi[request]).toHaveBeenCalled();
			});
			await act(async () => {
				eventRequest.resolve({ status: "not_found" });
			});

			expect(await screen.findByRole("alert")).toHaveProperty(
				"textContent",
				"Event not found",
			);
		},
	);

	it("should show the load error when the brief request fails", async () => {
		const log = vi.spyOn(console, "error").mockImplementation(() => {});
		promoApi.fetchPreferences.mockRejectedValue(new Error("Network down"));

		renderRoute();

		expect(
			await screen.findByText("Could not load the promo brief."),
		).toBeTruthy();
		log.mockRestore();
	});

	it("should ask the user to sign in when loading the brief returns unauthorized", async () => {
		promoApi.fetchPreferences.mockResolvedValue({ status: "unauthorized" });

		renderRoute();

		expect(await screen.findByText("Please sign in to continue.")).toBeTruthy();
		expect(
			screen.getByRole("link", { name: "Sign in" }).getAttribute("href"),
		).toBe(
			"/sign-in?returnTo=%2Fevents%2F16fd2706-8baf-433b-82eb-8c7fada847da%2Fpromote",
		);
	});

	it("should reopen the latest promotion when the event has saved promotions", async () => {
		promoApi.fetchPromotions.mockResolvedValue({
			status: "loaded",
			promotions: [REVISED_DRAFT, GENERATED_DRAFT],
		});

		await renderPage();

		expect(await screen.findByText(REVISED_DRAFT.emailSubject)).toBeTruthy();
		expect(screen.queryByText(GENERATED_DRAFT.emailSubject)).toBeNull();
		expect(screen.getByText(/3 revisions left\./)).toBeTruthy();
	});

	it("should show the sent time when the latest promotion was sent", async () => {
		promoApi.fetchPromotions.mockResolvedValue({
			status: "loaded",
			promotions: [SENT_PROMOTION],
		});

		await renderPage();

		expect(await screen.findByText(/Marked as sent on/)).toBeTruthy();
		expect(button("Mark as sent")).toHaveProperty("disabled", true);
	});

	it("should show the error when the promotions cannot be loaded", async () => {
		promoApi.fetchPromotions.mockResolvedValue({
			status: "error",
			message: "Could not load the promotions.",
		});

		await renderPage();

		expect(screen.getByText("Could not load the promotions.")).toBeTruthy();
	});

	it("should ignore a stale promotion when the event changes", async () => {
		const stale = deferred<unknown>();
		promoApi.fetchPromotions.mockReturnValueOnce(stale.promise);
		const router = renderRoute();
		await waitFor(() => {
			expect(promoApi.fetchPromotions).toHaveBeenCalledWith(EVENT_ID);
		});

		await act(() => router.navigate(`/events/${OTHER_EVENT_ID}/promote`));
		await waitFor(() => {
			expect(promoApi.fetchPromotions).toHaveBeenCalledWith(OTHER_EVENT_ID);
		});
		await act(async () => {
			stale.resolve({ status: "loaded", promotions: [GENERATED_DRAFT] });
		});

		expect(screen.queryByText(GENERATED_DRAFT.emailSubject)).toBeNull();
	});
});

describe("promote page custom fields", () => {
	it("should not offer Other when choosing an audience", async () => {
		await renderPage();

		const audience = screen.getByRole("combobox", { name: /^Audience/ });

		expect(
			within(audience).queryByRole("option", { name: "Other" }),
		).toBeNull();
		expect(screen.queryByLabelText("Custom audience")).toBeNull();
	});

	it("should show a custom text box when Other is selected for purpose and tone", async () => {
		await renderPage();
		expect(screen.queryByLabelText("Custom purpose")).toBeNull();
		expect(screen.queryByLabelText("Custom tone")).toBeNull();

		select(/^Purpose/, "Other");
		select(/^Tone/, "Other");

		expect(screen.getByLabelText("Custom purpose")).toBeTruthy();
		expect(screen.getByLabelText("Custom tone")).toBeTruthy();
	});

	it("should save the listed audience with custom purpose and tone when the brief is saved", async () => {
		await renderPage();
		select(/^Audience/, "Working Professionals");
		select(/^Purpose/, "Other");
		fill("Custom purpose", "Recruit door staff");
		select(/^Tone/, "Other");
		fill("Custom tone", "Urgent but kind");
		fillCallToAction("Sign up this week");

		click("Save brief");

		await waitFor(() => {
			expect(promoApi.savePreferences).toHaveBeenCalledWith({
				eventId: EVENT_ID,
				preferences: expect.objectContaining({
					audience: "Working Professionals",
					purpose: "Recruit door staff",
					tone: "Urgent but kind",
					callToAction: "Sign up this week",
				}),
			});
		});
	});

	it("should show saved custom values when the brief is loaded", async () => {
		promoApi.fetchPreferences.mockResolvedValue({
			status: "loaded",
			preferences: {
				...DEFAULT_PREFERENCES,
				audience: "Students & Academicians",
				purpose: "Recruit door staff",
				tone: "Urgent but kind",
			},
		});

		await renderPage();

		expect(screen.getByRole("combobox", { name: /^Audience/ })).toHaveProperty(
			"value",
			"Students & Academicians",
		);
		expect(await screen.findByLabelText("Custom purpose")).toHaveProperty(
			"value",
			"Recruit door staff",
		);
		expect(screen.getByLabelText("Custom tone")).toHaveProperty(
			"value",
			"Urgent but kind",
		);
	});
});

describe("promote page generate", () => {
	it("should block Generate when the registration link is missing", async () => {
		await renderPage();

		expect(button("Generate")).toHaveProperty("disabled", true);
		expect(
			screen.getByText(
				"Missing: registration link. Add them before generating.",
			),
		).toBeTruthy();
		expect(
			screen
				.getByRole("link", { name: "Update the event" })
				.getAttribute("href"),
		).toBe(`/events/${EVENT_ID}/edit`);
		expect(promoApi.generatePromotion).not.toHaveBeenCalled();
	});

	it("should not offer an edit link when the event has started", async () => {
		promoApi.fetchEventInformation.mockResolvedValue({
			status: "loaded",
			eventInformation: {
				...EVENT_INFORMATION,
				startsAt: "2020-01-10T18:30:00+00:00",
				endsAt: "2020-01-10T20:30:00+00:00",
			},
		});

		await renderPage();

		expect(
			screen.getByText(/Event details can no longer be changed\./),
		).toBeTruthy();
		expect(screen.queryByRole("link", { name: "Update the event" })).toBeNull();
	});

	it("should generate without saving when the loaded brief is unchanged", async () => {
		mockCompleteEvent();
		promoApi.fetchPreferences.mockResolvedValue({
			status: "loaded",
			preferences: DEFAULT_PREFERENCES,
		});
		await renderPage();
		fillCallToAction(`  ${DEFAULT_PREFERENCES.callToAction}  `);

		click("Generate");

		expect(await screen.findByText("Join Spring Meetup")).toBeTruthy();
		expect(promoApi.savePreferences).not.toHaveBeenCalled();
	});

	it("should save the brief once when generating twice without changes", async () => {
		await generateReadyDraft();

		click("Generate");

		await waitFor(() => {
			expect(promoApi.generatePromotion).toHaveBeenCalledTimes(2);
		});
		expect(promoApi.savePreferences).toHaveBeenCalledOnce();
	});

	it("should save the brief before generating when the loaded brief changed", async () => {
		mockCompleteEvent();
		promoApi.fetchPreferences.mockResolvedValue({
			status: "loaded",
			preferences: DEFAULT_PREFERENCES,
		});
		await renderPage();
		fillCallToAction("Sign up this week");

		click("Generate");

		expect(await screen.findByText("Join Spring Meetup")).toBeTruthy();
		expect(promoApi.savePreferences).toHaveBeenCalledWith({
			eventId: EVENT_ID,
			preferences: {
				...DEFAULT_PREFERENCES,
				callToAction: "Sign up this week",
			},
		});
	});

	it("should clear a save error when generating with the unchanged brief", async () => {
		mockCompleteEvent();
		promoApi.fetchPreferences.mockResolvedValue({
			status: "loaded",
			preferences: DEFAULT_PREFERENCES,
		});
		await renderPage();
		fillCallToAction("");
		click("Save brief");
		expect(screen.getByText("Fix the highlighted fields.")).toBeTruthy();
		fillCallToAction(DEFAULT_PREFERENCES.callToAction);

		click("Generate");

		expect(await screen.findByText("Join Spring Meetup")).toBeTruthy();
		expect(screen.queryByText("Fix the highlighted fields.")).toBeNull();
	});

	it("should save the current brief before generating when no brief exists", async () => {
		mockCompleteEvent();
		await renderPage();
		fillCallToAction("Sign up this week");

		click("Generate");

		await waitFor(() => {
			expect(promoApi.generatePromotion).toHaveBeenCalled();
		});
		expect(promoApi.savePreferences).toHaveBeenCalledWith({
			eventId: EVENT_ID,
			preferences: expect.objectContaining({
				callToAction: "Sign up this week",
			}),
		});
		const saveOrder = promoApi.savePreferences.mock.invocationCallOrder[0];
		const generateOrder =
			promoApi.generatePromotion.mock.invocationCallOrder[0];
		expect(saveOrder).toBeLessThan(generateOrder ?? 0);
	});

	it("should not generate when the brief cannot be saved", async () => {
		mockCompleteEvent();
		promoApi.savePreferences.mockResolvedValueOnce({
			status: "error",
			message: "Could not save the promo brief.",
		});
		await renderPage();
		fillCallToAction();

		click("Generate");

		expect(
			await screen.findByText("Save the brief before generating."),
		).toBeTruthy();
		expect(promoApi.generatePromotion).not.toHaveBeenCalled();
	});

	it("should show a loading state and then the draft when generating", async () => {
		mockCompleteEvent();
		const pending = deferred<unknown>();
		promoApi.generatePromotion.mockReturnValue(pending.promise);
		await renderPage();
		fillCallToAction();

		click("Generate");

		expect(await screen.findByText("Generating…")).toBeTruthy();
		expect(screen.getByText("Generating promotion draft…")).toBeTruthy();
		pending.resolve({ status: "generated", draft: GENERATED_DRAFT });
		expect(await screen.findByText("Join Spring Meetup")).toBeTruthy();
		expect(screen.getByText(GENERATED_DRAFT.emailBody)).toBeTruthy();
		expect(screen.getByText(GENERATED_DRAFT.socialCaption)).toBeTruthy();
	});

	it("should render markdown when the draft contains it", async () => {
		mockCompleteEvent();
		promoApi.generatePromotion.mockResolvedValueOnce({
			status: "generated",
			draft: {
				...GENERATED_DRAFT,
				emailBody: "Hello\n\n**Community Hall**\n\n- Register today",
				socialCaption: "See you at *Community Hall*",
			},
		});
		await renderPage();
		fillCallToAction();

		click("Generate");

		expect(await screen.findByRole("strong")).toHaveProperty(
			"textContent",
			"Community Hall",
		);
		expect(
			within(screen.getByRole("main")).getByRole("listitem"),
		).toHaveProperty("textContent", "Register today");
		expect(screen.getByRole("emphasis")).toHaveProperty(
			"textContent",
			"Community Hall",
		);
	});

	it("should name the missing details when generation reports them", async () => {
		mockCompleteEvent();
		promoApi.generatePromotion.mockResolvedValueOnce({
			status: "missing",
			message: "Add the missing event details before generating",
			fields: { startsAt: "Field is required." },
		});
		await renderPage();
		fillCallToAction();

		click("Generate");

		expect(
			await screen.findByText(
				"Missing: start time. Add them before generating.",
			),
		).toBeTruthy();
	});

	it("should show an error and Retry when generation fails", async () => {
		mockCompleteEvent();
		promoApi.generatePromotion.mockResolvedValueOnce({
			status: "error",
			message: "Could not generate the promotion draft. Retry.",
		});
		await renderPage();
		fillCallToAction();
		click("Generate");
		expect(
			await screen.findByText("Could not generate the promotion draft. Retry."),
		).toBeTruthy();

		click("Retry");

		expect(await screen.findByText("Join Spring Meetup")).toBeTruthy();
	});

	it("should keep the saved draft when generating a new one fails", async () => {
		mockCompleteEvent();
		promoApi.fetchPromotions.mockResolvedValue({
			status: "loaded",
			promotions: [GENERATED_DRAFT],
		});
		promoApi.generatePromotion.mockResolvedValueOnce({
			status: "error",
			message: "Could not generate the promotion draft. Retry.",
		});
		await renderPage();
		await screen.findByText(GENERATED_DRAFT.emailSubject);
		fillCallToAction();

		click("Generate");

		expect(
			await screen.findByText("Could not generate the promotion draft. Retry."),
		).toBeTruthy();
		expect(screen.getByText(GENERATED_DRAFT.emailSubject)).toBeTruthy();
	});
});

describe("promote page revise", () => {
	it("should show the revision controls when a draft is generated", async () => {
		await generateReadyDraft();

		expect(screen.getByLabelText("Revision instructions")).toBeTruthy();
		expect(button("Shorter")).toBeTruthy();
		expect(button("Friendlier")).toBeTruthy();
		expect(screen.getByText(/3 revisions left\. Copy/)).toBeTruthy();
		expect(button("Improve")).toHaveProperty("disabled", true);
		expect(button("Mark as sent")).toBeTruthy();
	});

	it("should revise the draft and decrement remaining revisions when Improve is clicked", async () => {
		await generateReadyDraft();
		fillRevisionInstruction("Make it shorter");

		click("Improve");

		expect(await screen.findByText(REVISED_DRAFT.emailSubject)).toBeTruthy();
		expect(screen.getByText(REVISED_DRAFT.emailBody)).toBeTruthy();
		expect(screen.getByText(REVISED_DRAFT.socialCaption)).toBeTruthy();
		expect(screen.getByText(/2 revisions left/)).toBeTruthy();
		expect(promoApi.revisePromotion).toHaveBeenCalledWith({
			eventId: EVENT_ID,
			promotionId: GENERATED_DRAFT.id,
			revision: {
				revisionInstruction: "Make it shorter",
				revisionsRemaining: 3,
			},
		});
	});

	it("should disable Improve when no revisions remain", async () => {
		await generateReadyDraft();
		for (const remaining of [3, 2, 1] as const) {
			fillRevisionInstruction(`Improve with ${remaining} left`);
			click("Improve");
			await screen.findByText(new RegExp(`^${remaining - 1} revision`));
		}

		fillRevisionInstruction("Try again anyway");

		expect(button("Improve")).toHaveProperty("disabled", true);
		click("Improve");
		expect(promoApi.revisePromotion).toHaveBeenCalledTimes(3);
	});

	it("should reset remaining revisions when a new draft is generated", async () => {
		await generateReadyDraft();
		fillRevisionInstruction("Friendlier");
		click("Improve");
		expect(await screen.findByText(/2 revisions left/)).toBeTruthy();

		click("Generate");

		expect(await screen.findByText("Join Spring Meetup")).toBeTruthy();
		expect(screen.getByText(/3 revisions left/)).toBeTruthy();
		expect(screen.getByLabelText("Revision instructions")).toHaveProperty(
			"value",
			"",
		);
	});

	it("should offer Retry when a revision fails", async () => {
		promoApi.revisePromotion.mockResolvedValueOnce({
			status: "error",
			message: "Could not revise the promotion draft. Retry.",
		});
		await generateReadyDraft();
		fillRevisionInstruction();
		click("Improve");
		await screen.findByText("Could not revise the promotion draft. Retry.");

		click("Retry");

		expect(await screen.findByText(REVISED_DRAFT.emailSubject)).toBeTruthy();
	});

	it("should hide Retry when a revision conflicts", async () => {
		promoApi.revisePromotion.mockResolvedValueOnce({
			status: "conflict",
			message: "This promotion has already been marked sent.",
		});
		await generateReadyDraft();
		fillRevisionInstruction();

		click("Improve");

		expect(
			await screen.findByText("This promotion has already been marked sent."),
		).toBeTruthy();
		expect(screen.queryByRole("button", { name: "Retry" })).toBeNull();
	});
});

describe("promote page send", () => {
	it("should mark the promotion as sent and lock revision when Mark as sent is clicked", async () => {
		await generateReadyDraft();
		fillRevisionInstruction();
		expect(button("Improve")).toHaveProperty("disabled", false);

		click("Mark as sent");

		expect(await screen.findByText(/Marked as sent on/)).toBeTruthy();
		expect(promoApi.sendPromotion).toHaveBeenCalledWith({
			eventId: EVENT_ID,
			promotionId: GENERATED_DRAFT.id,
		});
		expect(button("Mark as sent")).toHaveProperty("disabled", true);
		expect(button("Improve")).toHaveProperty("disabled", true);
	});

	it("should offer Retry when sending fails", async () => {
		promoApi.sendPromotion.mockResolvedValueOnce({
			status: "error",
			message: "Could not mark the promotion as sent.",
		});
		await generateReadyDraft();
		click("Mark as sent");
		await screen.findByText("Could not mark the promotion as sent.");

		click("Retry");

		expect(await screen.findByText(/Marked as sent on/)).toBeTruthy();
	});

	it("should hide Retry when sending conflicts", async () => {
		promoApi.sendPromotion.mockResolvedValueOnce({
			status: "conflict",
			message: "This promotion has already been marked sent.",
		});
		await generateReadyDraft();

		click("Mark as sent");

		expect(
			await screen.findByText("This promotion has already been marked sent."),
		).toBeTruthy();
		expect(screen.queryByRole("button", { name: "Retry" })).toBeNull();
	});

	it("should disable Retry when the brief is being saved", async () => {
		promoApi.sendPromotion.mockResolvedValueOnce({
			status: "error",
			message: "Could not mark the promotion as sent.",
		});
		await generateReadyDraft();
		click("Mark as sent");
		await screen.findByText("Could not mark the promotion as sent.");
		promoApi.savePreferences.mockReturnValueOnce(deferred<unknown>().promise);

		click("Save brief");

		expect(button("Retry")).toHaveProperty("disabled", true);
	});

	it("should clear the send error when a revision starts", async () => {
		promoApi.sendPromotion.mockResolvedValueOnce({
			status: "error",
			message: "Could not mark the promotion as sent.",
		});
		await generateReadyDraft();
		click("Mark as sent");
		await screen.findByText("Could not mark the promotion as sent.");
		fillRevisionInstruction();

		click("Improve");

		expect(
			screen.queryByText("Could not mark the promotion as sent."),
		).toBeNull();
	});

	it("should clear the revision error when sending starts", async () => {
		promoApi.revisePromotion.mockResolvedValueOnce({
			status: "error",
			message: "Could not revise the promotion draft. Retry.",
		});
		await generateReadyDraft();
		fillRevisionInstruction();
		click("Improve");
		await screen.findByText("Could not revise the promotion draft. Retry.");

		click("Mark as sent");

		expect(
			screen.queryByText("Could not revise the promotion draft. Retry."),
		).toBeNull();
	});
});
