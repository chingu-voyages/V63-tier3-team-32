import { hasStarted } from "@event-planner/event-rules";
import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router";
import { client } from "../api";
import { getOrganizerAuthHeaders } from "../auth";
import {
	EventForm,
	type EventFormPayload,
	type EventFormValues,
} from "./EventForm";

type Event = EventFormValues & { id: string };

type ApiFailure = {
	error?: { message?: string; fields?: Record<string, string> };
};

async function failure(res: Response) {
	const body = (await res.json().catch(() => ({}))) as ApiFailure;
	return {
		message: body.error?.message ?? "Something went wrong",
		fields: body.error?.fields ?? {},
	};
}

export function EditEventPage() {
	const { eventId = "" } = useParams();
	const navigate = useNavigate();
	const [event, setEvent] = useState<Event | null>(null);
	const [loadError, setLoadError] = useState<string>();
	const [errors, setErrors] = useState<Record<string, string>>({});
	const [formError, setFormError] = useState<string>();
	const [saving, setSaving] = useState(false);

	useEffect(() => {
		let current = true;
		(async () => {
			const res = await client.api.events[":id"].$get(
				{ param: { id: eventId } },
				{ headers: await getOrganizerAuthHeaders() },
			);
			if (!res.ok) throw new Error((await failure(res)).message);
			if (current) setEvent((await res.json()) as Event);
		})().catch((e: Error) => current && setLoadError(e.message));
		return () => {
			current = false;
		};
	}, [eventId]);

	async function submit(data: EventFormPayload) {
		setSaving(true);
		setFormError(undefined);
		setErrors({});
		try {
			const res = await client.api.events[":id"].$patch(
				{ param: { id: eventId }, json: data },
				{ headers: await getOrganizerAuthHeaders() },
			);
			if (!res.ok) {
				const body = await failure(res);
				setErrors(body.fields);
				setFormError(body.message);
				return;
			}
			navigate(`/events/${eventId}`);
		} finally {
			setSaving(false);
		}
	}

	if (loadError && !event) {
		return (
			<section>
				<h1>Edit event</h1>
				<p role="alert">{loadError}</p>
			</section>
		);
	}

	if (event?.status === "completed" || hasStarted(event?.startsAt)) {
		return (
			<section>
				<h1>Edit event</h1>
				<p role="alert">
					{event?.status === "completed"
						? "This event is completed and cannot be edited."
						: "This event has started and cannot be edited."}
				</p>
				<p>
					<Link to={`/events/${eventId}`}>Back to event</Link>
				</p>
			</section>
		);
	}

	return (
		<section>
			<h1>Edit event</h1>
			{event && (
				<EventForm
					initialValues={event}
					onSubmit={submit}
					saving={saving}
					errors={errors}
					formError={formError}
					submitLabel="Update"
					cancelTo={`/events/${eventId}`}
				/>
			)}
		</section>
	);
}
