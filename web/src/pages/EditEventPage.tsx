import { hasStarted } from "@event-planner/event-rules";
import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router";
import { client } from "../api";
import { getOrganizerAuthHeaders, isUnauthorized } from "../auth";
import { SignInPrompt } from "../components/SignInPrompt";
import { isUuid } from "../lib/eventId";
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
		message:
			res.status === 404
				? "Event not found"
				: (body.error?.message ?? "Something went wrong"),
		fields: body.error?.fields ?? {},
	};
}

function publishBody(data: EventFormPayload) {
	return {
		name: data.name,
		timezone: data.timezone,
		category: data.category,
		format: data.format,
		...(data.startsAt ? { startsAt: data.startsAt } : {}),
		...(data.endsAt ? { endsAt: data.endsAt } : {}),
		...(data.location ? { location: data.location } : {}),
		...(data.description !== undefined
			? { description: data.description }
			: {}),
		...(data.targetAttendance != null
			? { targetAttendance: data.targetAttendance }
			: {}),
		...(data.ticketPrice !== undefined
			? { ticketPrice: data.ticketPrice }
			: {}),
		...(data.registrationLink
			? { registrationLink: data.registrationLink }
			: {}),
	};
}

export function EditEventPage() {
	const { eventId = "" } = useParams();
	const navigate = useNavigate();
	const [event, setEvent] = useState<Event | null>(null);
	const [loadError, setLoadError] = useState<string>();
	const [needsAuth, setNeedsAuth] = useState(false);
	const [errors, setErrors] = useState<Record<string, string>>({});
	const [formError, setFormError] = useState<string>();
	const [saving, setSaving] = useState(false);

	useEffect(() => {
		let current = true;
		if (!isUuid(eventId)) {
			setLoadError("Event not found");
			return;
		}
		(async () => {
			const res = await client.api.events[":id"].$get(
				{ param: { id: eventId } },
				{ headers: await getOrganizerAuthHeaders() },
			);
			if (isUnauthorized(res)) {
				if (current) setNeedsAuth(true);
				return;
			}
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
			if (isUnauthorized(res)) {
				setNeedsAuth(true);
				return;
			}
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

	async function publish(data: EventFormPayload) {
		setSaving(true);
		setFormError(undefined);
		setErrors({});
		try {
			const res = await client.api.events[":id"].publish.$post(
				{ param: { id: eventId }, json: publishBody(data) },
				{ headers: await getOrganizerAuthHeaders() },
			);
			if (isUnauthorized(res)) {
				setNeedsAuth(true);
				return;
			}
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

	if (needsAuth) {
		return (
			<section>
				<h1>Edit event</h1>
				<SignInPrompt />
			</section>
		);
	}

	if (loadError && !event) {
		return (
			<section>
				<h1>Edit event</h1>
				<p role="alert">{loadError}</p>
			</section>
		);
	}

	if (
		event?.status === "completed" ||
		(event?.status === "upcoming" && hasStarted(event?.startsAt))
	) {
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
					onPublish={event.status === "draft" ? publish : undefined}
					saving={saving}
					errors={errors}
					formError={formError}
					submitLabel="Save"
					cancelTo={`/events/${eventId}`}
				/>
			)}
		</section>
	);
}
