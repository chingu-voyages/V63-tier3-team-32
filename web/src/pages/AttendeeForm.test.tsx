import {
	cleanup,
	fireEvent,
	render,
	screen,
	waitFor,
	within,
} from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { AttendeeInput } from "./AttendeeForm";
import { AttendeeForm } from "./AttendeeForm";

const ATTENDEE = {
	name: "Ada",
	email: null,
	source: "email",
	segment: "Working Professionals",
} as const satisfies AttendeeInput;

afterEach(cleanup);

function renderForm() {
	const onSubmit = vi.fn(async (_input: AttendeeInput) => undefined);
	render(
		<AttendeeForm
			initialAttendee={ATTENDEE}
			submitLabel="Save changes"
			onSubmit={onSubmit}
			onCancel={() => undefined}
		/>,
	);
	return onSubmit;
}

function select(name: string, value: string) {
	fireEvent.change(screen.getByRole("combobox", { name }), {
		target: { value },
	});
}

describe("AttendeeForm", () => {
	it("should show readable source names when the form is shown", () => {
		renderForm();

		const sourceSelect = within(
			screen.getByRole("combobox", {
				name: "How did you hear about this event?",
			}),
		);
		const sourceNames = sourceSelect
			.getAllByRole("option")
			.map((option) => option.textContent);

		expect(sourceNames).toEqual([
			"Unknown",
			"Email",
			"Social media",
			"Referral",
			"Other",
		]);
	});

	it("should submit the chosen source and audience when both are selected", async () => {
		const onSubmit = renderForm();
		select("How did you hear about this event?", "referral");
		select("Audience", "Students & Academicians");

		fireEvent.click(screen.getByRole("button", { name: "Save changes" }));

		await waitFor(() => {
			expect(onSubmit).toHaveBeenCalledWith({
				...ATTENDEE,
				source: "referral",
				segment: "Students & Academicians",
			});
		});
	});

	it("should submit null when source and audience are set to Unknown", async () => {
		const onSubmit = renderForm();
		select("How did you hear about this event?", "");
		select("Audience", "");

		fireEvent.click(screen.getByRole("button", { name: "Save changes" }));

		await waitFor(() => {
			expect(onSubmit).toHaveBeenCalledWith({
				...ATTENDEE,
				source: null,
				segment: null,
			});
		});
	});
});
