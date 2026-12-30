import { hasStarted } from "@event-planner/event-rules";
import type { InferResponseType } from "hono/client";
import { useEffect, useState } from "react";
import { Link, useParams } from "react-router";
import { client } from "../api";
import { getOrganizerAuthHeaders, isUnauthorized } from "../auth";
import { SignInPrompt } from "../components/SignInPrompt";
import { isUuid } from "../lib/eventId";
import { REGISTRATION_SOURCE_LABELS } from "../lib/registrationSource";
import type { AttendeeInput } from "./AttendeeForm";
import { AttendeeForm } from "./AttendeeForm";
import { CompleteEventContainer } from "./CompleteEventContainer";

type EventsApi = (typeof client)["api"]["events"];
type EventRecord = InferResponseType<EventsApi[":id"]["$get"], 200>;
type Attendee = InferResponseType<
	EventsApi[":eventId"]["registrations"]["$get"],
	200
>[number];

type AttendeeEditor =
	| Readonly<{ mode: "new" }>
	| Readonly<{ mode: "edit"; attendee: Readonly<Attendee> }>;

const UNEXPECTED_ERROR = "Something went wrong";

function formatStart(event: Readonly<EventRecord>) {
	if (!event.startsAt) return "No start date yet";
	return new Intl.DateTimeFormat("en-GB", {
		dateStyle: "full",
		timeStyle: "short",
		timeZone: event.timezone,
	}).format(new Date(event.startsAt));
}

function formatTime(timestamp: string, timeZone: string) {
	return new Intl.DateTimeFormat("en-GB", {
		timeStyle: "short",
		timeZone,
	}).format(new Date(timestamp));
}

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === "object" && value !== null;
}

async function readFailure(response: Response) {
	const body: unknown = await response.json().catch(() => null);
	const error = isRecord(body) && isRecord(body.error) ? body.error : {};
	const message =
		typeof error.message === "string" ? error.message : UNEXPECTED_ERROR;
	const fields = isRecord(error.fields)
		? Object.fromEntries(
				Object.entries(error.fields).filter(
					(entry): entry is [string, string] => typeof entry[1] === "string",
				),
			)
		: {};
	return {
		message: response.status === 404 ? "Event not found" : message,
		fields,
	};
}

function errorMessage(error: unknown) {
	return error instanceof Error ? error.message : UNEXPECTED_ERROR;
}

function searchAttendees(
	attendees: ReadonlyArray<Attendee>,
	search: string,
): ReadonlyArray<Attendee> {
	const term = search.trim().toLowerCase();
	if (!term) return attendees;
	return attendees.filter(
		(attendee) =>
			attendee.name.toLowerCase().includes(term) ||
			attendee.registrationId.toLowerCase() === term,
	);
}

function replaceAttendee(
	attendees: ReadonlyArray<Attendee>,
	updated: Readonly<Attendee>,
) {
	return attendees.map((attendee) =>
		attendee.registrationId === updated.registrationId ? updated : attendee,
	);
}

export function EventPage() {
	const { eventId = "" } = useParams();
	const [event, setEvent] = useState<EventRecord | null>(null);
	const [attendees, setAttendees] = useState<Attendee[]>([]);
	const [isLoading, setIsLoading] = useState(true);
	const [loadError, setLoadError] = useState<string | null>(null);
	const [isAuthRequired, setIsAuthRequired] = useState(false);
	const [search, setSearch] = useState("");
	const [editor, setEditor] = useState<AttendeeEditor | null>(null);
	const [formError, setFormError] = useState<string>();
	const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

	const isPublished =
		event?.status === "upcoming" || event?.status === "completed";

	useEffect(() => {
		let isCurrent = true;
		if (!isUuid(eventId)) {
			setLoadError("Event not found");
			return;
		}
		(async () => {
			const response = await client.api.events[":id"].$get(
				{ param: { id: eventId } },
				{ headers: await getOrganizerAuthHeaders() },
			);
			if (isUnauthorized(response)) {
				if (isCurrent) setIsAuthRequired(true);
				return;
			}
			if (!response.ok) {
				throw new Error((await readFailure(response)).message);
			}
			const loaded = await response.json();
			if (isCurrent) setEvent(loaded);
		})().catch((error: unknown) => {
			if (isCurrent) setLoadError(errorMessage(error));
		});
		return () => {
			isCurrent = false;
		};
	}, [eventId]);

	useEffect(() => {
		if (!isPublished) {
			setAttendees([]);
			setIsLoading(false);
			return;
		}
		let isCurrent = true;
		setIsLoading(true);
		(async () => {
			const response = await client.api.events[":eventId"].registrations.$get(
				{ param: { eventId }, query: {} },
				{ headers: await getOrganizerAuthHeaders() },
			);
			if (isUnauthorized(response)) {
				if (isCurrent) setIsAuthRequired(true);
				return;
			}
			if (!response.ok) {
				throw new Error((await readFailure(response)).message);
			}
			const loaded = await response.json();
			if (!isCurrent) return;
			setAttendees(loaded);
			setLoadError(null);
		})()
			.catch((error: unknown) => {
				if (isCurrent) setLoadError(errorMessage(error));
			})
			.finally(() => {
				if (isCurrent) setIsLoading(false);
			});
		return () => {
			isCurrent = false;
		};
	}, [eventId, isPublished]);

	async function handleCheckIn(
		attendee: Readonly<Attendee>,
		action: "check-in" | "undo",
	) {
		const route =
			client.api.events[":eventId"].registrations[":registrationId"][
				"check-in"
			];
		const params = {
			param: { eventId, registrationId: attendee.registrationId },
		};
		const headers = await getOrganizerAuthHeaders();
		const response = await (action === "check-in"
			? route.$post(params, { headers })
			: route.$delete(params, { headers }));
		if (!response.ok) {
			setLoadError((await readFailure(response)).message);
			return;
		}
		const updated = await response.json();
		setLoadError(null);
		setAttendees((previous) => replaceAttendee(previous, updated));
	}

	function handleCloseEditor() {
		setEditor(null);
		setFormError(undefined);
		setFieldErrors({});
	}

	async function handleSaveAttendee(input: Readonly<AttendeeInput>) {
		const headers = await getOrganizerAuthHeaders();
		const registrations = client.api.events[":eventId"].registrations;
		const isEditing = editor?.mode === "edit";
		const response = isEditing
			? await registrations[":registrationId"].$patch(
					{
						param: { eventId, registrationId: editor.attendee.registrationId },
						json: input,
					},
					{ headers },
				)
			: await registrations.$post(
					{
						param: { eventId },
						json: {
							name: input.name,
							email: input.email ?? undefined,
							source: input.source ?? undefined,
							segment: input.segment ?? undefined,
						},
					},
					{ headers },
				);
		if (!response.ok) {
			const failure = await readFailure(response);
			setFormError(failure.message);
			setFieldErrors(failure.fields);
			return;
		}
		const saved = await response.json();
		handleCloseEditor();
		setLoadError(null);
		setAttendees((previous) =>
			isEditing ? replaceAttendee(previous, saved) : [...previous, saved],
		);
	}

	if (isAuthRequired) {
		return (
			<section>
				<h1>Event</h1>
				<SignInPrompt />
			</section>
		);
	}

	if (loadError && !event) {
		return (
			<section>
				<h1>Event</h1>
				<p role="alert">{loadError}</p>
			</section>
		);
	}

	const isLocked = event?.status === "completed";
	const shownAttendees = searchAttendees(attendees, search);
	const checkedInCount = shownAttendees.filter(
		(attendee) => attendee.checkedInAt,
	).length;

	return (
		<section>
			<h1>{event?.name ?? "Event"}</h1>
			{event && (
				<p className="text-muted">
					{formatStart(event)} · {event.location || "No location yet"}
				</p>
			)}

			{event && (
				<p>
					{isPublished && (
						<>
							<Link to={`/events/${eventId}/promote`}>Promote</Link>
							{" · "}
							<Link to={`/events/${eventId}/results`}>View results</Link>
							{event.status !== "completed" && !hasStarted(event.startsAt) && (
								<>
									{" · "}
									<Link to={`/events/${eventId}/edit`}>Edit event</Link>
								</>
							)}
						</>
					)}
					{event.status === "draft" && (
						<Link to={`/events/${eventId}/edit`}>Edit event</Link>
					)}
				</p>
			)}

			{event && (
				<CompleteEventContainer
					eventId={eventId}
					event={event}
					onChanged={setEvent}
				/>
			)}

			{event?.status === "draft" && (
				<p className="text-muted">
					Publish this event to add attendees, check people in, or promote it.
				</p>
			)}

			{isPublished && (
				<>
					<h2>
						Attendees ({shownAttendees.length}) · {checkedInCount} checked in
					</h2>
					{isLocked && (
						<p className="text-muted">
							This event is completed, so the list is read-only.
						</p>
					)}
					<div className="flex gap-2">
						<input
							type="search"
							aria-label="Search name or registration ID"
							placeholder="Search name or registration ID…"
							value={search}
							onChange={(changeEvent) => setSearch(changeEvent.target.value)}
							className="w-full rounded border border-line bg-surface px-3 py-1.5 text-fg"
						/>
						<button
							type="button"
							disabled={isLocked}
							onClick={() => setEditor({ mode: "new" })}
							className="whitespace-nowrap rounded bg-primary px-4 py-1.5 font-semibold text-primary-fg hover:opacity-90 disabled:opacity-50"
						>
							+ Attendee
						</button>
					</div>

					{editor && (
						<AttendeeForm
							key={
								editor.mode === "new" ? "new" : editor.attendee.registrationId
							}
							initialAttendee={
								editor.mode === "new" ? undefined : editor.attendee
							}
							submitLabel={
								editor.mode === "new" ? "Add attendee" : "Save changes"
							}
							error={formError}
							fieldErrors={fieldErrors}
							onSubmit={handleSaveAttendee}
							onCancel={handleCloseEditor}
						/>
					)}

					{loadError && <p role="alert">{loadError}</p>}
					{!isLoading && shownAttendees.length === 0 && !loadError && (
						<p className="text-muted">
							{search.trim() ? "No attendees match." : "No attendees yet."}
						</p>
					)}
					<ul className="m-0 mt-4 list-none divide-y divide-line rounded border border-line bg-surface p-0">
						{shownAttendees.map((attendee) => (
							<li
								key={attendee.registrationId}
								className="flex items-center gap-4 px-4 py-2"
							>
								<span className="flex-1 font-semibold">{attendee.name}</span>
								<code>{attendee.registrationId}</code>
								<span className="w-28 text-muted">
									{REGISTRATION_SOURCE_LABELS[attendee.source ?? "unknown"]}
								</span>
								{attendee.checkedInAt ? (
									<>
										<span>
											✓ {formatTime(attendee.checkedInAt, event.timezone)}
										</span>
										<button
											type="button"
											disabled={isLocked}
											onClick={() => handleCheckIn(attendee, "undo")}
											aria-label={`Undo check-in for ${attendee.name}`}
											className="rounded border border-line px-3 py-1 disabled:opacity-50"
										>
											Undo
										</button>
									</>
								) : (
									<button
										type="button"
										disabled={isLocked}
										onClick={() => handleCheckIn(attendee, "check-in")}
										aria-label={`Check in ${attendee.name}`}
										className="rounded bg-primary px-3 py-1 font-semibold text-primary-fg disabled:opacity-50"
									>
										Check in
									</button>
								)}
								<button
									type="button"
									disabled={isLocked}
									onClick={() => setEditor({ mode: "edit", attendee })}
									aria-label={`Edit ${attendee.name}`}
									className="rounded border border-line px-3 py-1 disabled:opacity-50"
								>
									Edit
								</button>
							</li>
						))}
					</ul>
				</>
			)}
		</section>
	);
}
