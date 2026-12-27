import { useEffect, useState } from "react";
import { useNavigate } from "react-router";
import { client } from "../api";
import { getOrganizerAuthHeaders, isUnauthorized } from "../auth";
import { SignInPrompt } from "../components/SignInPrompt";
import { EventForm, type EventFormPayload } from "./EventForm";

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

function createBody(data: EventFormPayload) {
	return {
		name: data.name,
		timezone: data.timezone,
		category: data.category,
		format: data.format,
		...(data.startsAt ? { startsAt: data.startsAt } : {}),
		...(data.endsAt ? { endsAt: data.endsAt } : {}),
		...(data.location ? { location: data.location } : {}),
		...(typeof data.description === "string"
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

export function NewEventPage() {
	const navigate = useNavigate();
	const [errors, setErrors] = useState<Record<string, string>>({});
	const [formError, setFormError] = useState<string>();
	const [saving, setSaving] = useState(false);
	const [needsAuth, setNeedsAuth] = useState(false);

	useEffect(() => {
		let current = true;
		getOrganizerAuthHeaders().then((headers) => {
			if (current && !headers.Authorization) setNeedsAuth(true);
		});
		return () => {
			current = false;
		};
	}, []);

	async function create(data: EventFormPayload) {
		const res = await client.api.events.$post(
			{ json: createBody(data) },
			{ headers: await getOrganizerAuthHeaders() },
		);
		return res;
	}

	async function submit(data: EventFormPayload) {
		setSaving(true);
		setFormError(undefined);
		setErrors({});
		try {
			const res = await create(data);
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
			const created = (await res.json()) as { id: string };
			navigate(`/events/${created.id}`);
		} finally {
			setSaving(false);
		}
	}

	async function publish(data: EventFormPayload) {
		setSaving(true);
		setFormError(undefined);
		setErrors({});
		try {
			const createdRes = await create(data);
			if (isUnauthorized(createdRes)) {
				setNeedsAuth(true);
				return;
			}
			if (!createdRes.ok) {
				const body = await failure(createdRes);
				setErrors(body.fields);
				setFormError(body.message);
				return;
			}
			const created = (await createdRes.json()) as { id: string };
			const res = await client.api.events[":id"].publish.$post(
				{ param: { id: created.id }, json: createBody(data) },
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
				navigate(`/events/${created.id}/edit`);
				return;
			}
			navigate(`/events/${created.id}`);
		} finally {
			setSaving(false);
		}
	}

	if (needsAuth) {
		return (
			<section>
				<h1>New event</h1>
				<SignInPrompt />
			</section>
		);
	}

	return (
		<section>
			<h1>New event</h1>
			<EventForm
				onSubmit={submit}
				onPublish={publish}
				saving={saving}
				errors={errors}
				formError={formError}
				submitLabel="Save"
				cancelTo="/events"
			/>
		</section>
	);
}
