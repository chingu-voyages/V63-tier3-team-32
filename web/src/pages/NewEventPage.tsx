import { useState } from "react";
import { useNavigate } from "react-router";
import { client } from "../api";
import { getOrganizerAuthHeaders } from "../auth";
import { EventForm, type EventFormPayload } from "./EventForm";

export function NewEventPage() {
	const navigate = useNavigate();
	const [errors, setErrors] = useState<Record<string, string>>({});
	const [formError, setFormError] = useState<string>();
	const [saving, setSaving] = useState(false);

	async function submit(data: EventFormPayload) {
		if (!data.startsAt || !data.endsAt) return;
		setSaving(true);
		setFormError(undefined);
		setErrors({});
		try {
			const res = await client.api.events.$post(
				{
					json: {
						name: data.name,
						startsAt: data.startsAt,
						endsAt: data.endsAt,
						timezone: data.timezone,
						location: data.location,
						description:
							typeof data.description === "string"
								? data.description
								: undefined,
						category: data.category,
						format: data.format,
						targetAttendance: data.targetAttendance,
						ticketPrice: data.ticketPrice,
						registrationLink: data.registrationLink,
					},
				},
				{ headers: await getOrganizerAuthHeaders() },
			);
			if (!res.ok) {
				const body = (await res.json().catch(() => ({}))) as {
					error?: { message?: string; fields?: Record<string, string> };
				};
				setErrors(body.error?.fields ?? {});
				setFormError(body.error?.message ?? "Something went wrong");
				return;
			}
			const created = (await res.json()) as { id: string };
			navigate(`/events/${created.id}`);
		} finally {
			setSaving(false);
		}
	}

	return (
		<section>
			<h1>New event</h1>
			<EventForm
				onSubmit={submit}
				saving={saving}
				errors={errors}
				formError={formError}
				submitLabel="Save"
				cancelTo="/events"
			/>
		</section>
	);
}
