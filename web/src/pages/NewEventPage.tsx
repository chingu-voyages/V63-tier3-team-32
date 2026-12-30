import { useEffect, useState } from "react";
import { useNavigate } from "react-router";
import { client } from "../api";
import { getOrganizerAuthHeaders, isUnauthorized } from "../auth";
import { SignInPrompt } from "../components/SignInPrompt";
import type { EventFormPayload } from "./EventForm";
import { EventForm } from "./EventForm";

const UNEXPECTED_ERROR = "Something went wrong";

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === "object" && value !== null;
}

async function readFailure(response: Response) {
	const body: unknown = await response.json().catch(() => null);
	const error = isRecord(body) && isRecord(body.error) ? body.error : {};
	return {
		message:
			typeof error.message === "string" ? error.message : UNEXPECTED_ERROR,
		fields: isRecord(error.fields)
			? Object.fromEntries(
					Object.entries(error.fields).filter(
						(entry): entry is [string, string] => typeof entry[1] === "string",
					),
				)
			: {},
	};
}

function createBody(data: Readonly<EventFormPayload>) {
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

async function createEvent(data: Readonly<EventFormPayload>) {
	return client.api.events.$post(
		{ json: createBody(data) },
		{ headers: await getOrganizerAuthHeaders() },
	);
}

export function NewEventPage() {
	const navigate = useNavigate();
	const [errors, setErrors] = useState<Record<string, string>>({});
	const [formError, setFormError] = useState<string>();
	const [isSaving, setIsSaving] = useState(false);
	const [isAuthRequired, setIsAuthRequired] = useState(false);

	useEffect(() => {
		let isCurrent = true;
		getOrganizerAuthHeaders().then((headers) => {
			if (isCurrent && !headers.Authorization) setIsAuthRequired(true);
		});
		return () => {
			isCurrent = false;
		};
	}, []);

	async function showFailure(response: Response) {
		const failure = await readFailure(response);
		setErrors(failure.fields);
		setFormError(failure.message);
	}

	async function handleSave(data: Readonly<EventFormPayload>) {
		setIsSaving(true);
		setFormError(undefined);
		setErrors({});
		try {
			const response = await createEvent(data);
			if (isUnauthorized(response)) {
				setIsAuthRequired(true);
				return;
			}
			if (!response.ok) {
				await showFailure(response);
				return;
			}
			const created = await response.json();
			navigate(`/events/${created.id}`);
		} finally {
			setIsSaving(false);
		}
	}

	async function handlePublish(data: Readonly<EventFormPayload>) {
		setIsSaving(true);
		setFormError(undefined);
		setErrors({});
		try {
			const createResponse = await createEvent(data);
			if (isUnauthorized(createResponse)) {
				setIsAuthRequired(true);
				return;
			}
			if (!createResponse.ok) {
				await showFailure(createResponse);
				return;
			}
			const created = await createResponse.json();
			const publishResponse = await client.api.events[":id"].publish.$post(
				{ param: { id: created.id }, json: {} },
				{ headers: await getOrganizerAuthHeaders() },
			);
			if (isUnauthorized(publishResponse)) {
				setIsAuthRequired(true);
				return;
			}
			if (!publishResponse.ok) {
				await showFailure(publishResponse);
				navigate(`/events/${created.id}/edit`);
				return;
			}
			navigate(`/events/${created.id}`);
		} finally {
			setIsSaving(false);
		}
	}

	if (isAuthRequired) {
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
				onSubmit={handleSave}
				onPublish={handlePublish}
				saving={isSaving}
				errors={errors}
				formError={formError}
				submitLabel="Save"
				cancelTo="/events"
			/>
		</section>
	);
}
