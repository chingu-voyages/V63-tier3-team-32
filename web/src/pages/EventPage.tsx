import { hasStarted } from "@event-planner/event-rules";
import { useCallback, useEffect, useState } from "react";
import { Link, useParams } from "react-router";
import { client } from "../api";
import { getOrganizerAuthHeaders, isUnauthorized } from "../auth";
import { SignInPrompt } from "../components/SignInPrompt";
import { isUuid } from "../lib/eventId";
import { AttendeeForm, type AttendeeInput } from "./AttendeeForm";
import { CompleteEvent } from "./CompleteEvent";

type Event = {
	name: string;
	startsAt: string | null;
	endsAt: string | null;
	revenue: number | null;
	timezone: string;
	location: string | null;
	status: "draft" | "upcoming" | "completed";
};

type Attendee = {
	registrationId: string;
	name: string;
	email: string | null;
	source: AttendeeInput["source"];
	checkedInAt: string | null;
};

type ApiFailure = {
	error?: { message?: string; fields?: Record<string, string> };
};

// A registration ID is six characters from the server's alphabet.
const LOOKS_LIKE_ID = /^[A-HJKMNP-Z2-9]{6}$/i;

function formatStart(event: Event) {
	if (!event.startsAt) return "No start date yet";
	return new Intl.DateTimeFormat("en-GB", {
		dateStyle: "full",
		timeStyle: "short",
		timeZone: event.timezone,
	}).format(new Date(event.startsAt));
}

function formatTime(iso: string, timeZone: string) {
	return new Intl.DateTimeFormat("en-GB", {
		timeStyle: "short",
		timeZone,
	}).format(new Date(iso));
}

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

export function EventPage() {
	const { eventId = "" } = useParams();
	const [event, setEvent] = useState<Event | null>(null);
	const [attendees, setAttendees] = useState<Attendee[]>([]);
	const [loading, setLoading] = useState(true);
	const [loadError, setLoadError] = useState<string>();
	const [needsAuth, setNeedsAuth] = useState(false);
	const [search, setSearch] = useState("");
	const [editing, setEditing] = useState<Attendee | "new" | null>(null);
	const [formError, setFormError] = useState<string>();
	const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

	const loadAttendees = useCallback(async () => {
		const headers = await getOrganizerAuthHeaders();
		const term = search.trim();
		const requests = term
			? [
					client.api.events[":eventId"].registrations.$get(
						{
							param: { eventId },
							query: { name: term },
						},
						{ headers },
					),
				]
			: [
					client.api.events[":eventId"].registrations.$get(
						{
							param: { eventId },
							query: {},
						},
						{ headers },
					),
				];
		if (LOOKS_LIKE_ID.test(term)) {
			requests.push(
				client.api.events[":eventId"].registrations.$get(
					{
						param: { eventId },
						query: { registrationId: term },
					},
					{ headers },
				),
			);
		}

		const found = new Map<string, Attendee>();
		for (const res of await Promise.all(requests)) {
			if (isUnauthorized(res)) {
				setNeedsAuth(true);
				return [];
			}
			if (!res.ok) throw new Error((await failure(res)).message);
			for (const a of (await res.json()) as Attendee[]) {
				found.set(a.registrationId, a);
			}
		}
		return [...found.values()];
	}, [eventId, search]);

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

	useEffect(() => {
		if (!event || event.status === "draft") {
			setAttendees([]);
			setLoading(false);
			return;
		}
		let current = true;
		setLoading(true);
		loadAttendees()
			.then((list) => {
				if (!current) return;
				setAttendees(list);
				setLoadError(undefined);
			})
			.catch((e: Error) => current && setLoadError(e.message))
			.finally(() => current && setLoading(false));
		return () => {
			current = false;
		};
	}, [event, loadAttendees]);

	async function setCheckIn(a: Attendee, checkedIn: boolean) {
		const route =
			client.api.events[":eventId"].registrations[":registrationId"][
				"check-in"
			];
		const params = { param: { eventId, registrationId: a.registrationId } };
		const headers = await getOrganizerAuthHeaders();
		const res = await (checkedIn
			? route.$post(params, { headers })
			: route.$delete(params, { headers }));
		if (!res.ok) {
			setLoadError((await failure(res)).message);
			return;
		}
		setLoadError(undefined);
		setAttendees(await loadAttendees());
	}

	function close() {
		setEditing(null);
		setFormError(undefined);
		setFieldErrors({});
	}

	async function save(input: AttendeeInput) {
		const headers = await getOrganizerAuthHeaders();
		const res =
			editing === "new" || editing === null
				? await client.api.events[":eventId"].registrations.$post(
						{
							param: { eventId },
							json: {
								name: input.name,
								email: input.email ?? undefined,
								source: input.source ?? undefined,
							},
						},
						{ headers },
					)
				: await client.api.events[":eventId"].registrations[
						":registrationId"
					].$patch(
						{
							param: { eventId, registrationId: editing.registrationId },
							json: input,
						},
						{ headers },
					);
		if (!res.ok) {
			const f = await failure(res);
			setFormError(f.message);
			setFieldErrors(f.fields);
			return;
		}
		close();
		setAttendees(await loadAttendees());
	}

	if (needsAuth) {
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

	const locked = event?.status === "completed";
	const listed = event?.status === "upcoming" || event?.status === "completed";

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
					{listed && (
						<>
							<Link to={`/events/${eventId}/promote`}>Promote</Link>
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
				<CompleteEvent
					eventId={eventId}
					event={event}
					onChanged={(updated) => setEvent(updated as Event)}
				/>
			)}

			{event?.status === "draft" && (
				<p className="text-muted">
					Publish this event to add attendees, check people in, or promote it.
				</p>
			)}

			{listed && (
				<>
					<h2>
						Attendees ({attendees.length}) ·{" "}
						{attendees.filter((a) => a.checkedInAt).length} checked in
					</h2>
					{locked && (
						<p className="text-muted">
							This event is completed, so the list is read-only.{" "}
							<Link to={`/events/${eventId}/results`}>View results</Link>
						</p>
					)}
					<div className="flex gap-2">
						<input
							type="search"
							aria-label="Search name or registration ID"
							placeholder="Search name or registration ID…"
							value={search}
							onChange={(e) => setSearch(e.target.value)}
							className="w-full rounded border border-line bg-surface px-3 py-1.5 text-fg"
						/>
						<button
							type="button"
							disabled={locked}
							onClick={() => setEditing("new")}
							className="whitespace-nowrap rounded bg-primary px-4 py-1.5 font-semibold text-primary-fg hover:opacity-90 disabled:opacity-50"
						>
							+ Attendee
						</button>
					</div>

					{editing && (
						<AttendeeForm
							key={editing === "new" ? "new" : editing.registrationId}
							initial={editing === "new" ? undefined : editing}
							submitLabel={editing === "new" ? "Add attendee" : "Save changes"}
							error={formError}
							fieldErrors={fieldErrors}
							onSubmit={save}
							onCancel={close}
						/>
					)}

					{loadError && <p role="alert">{loadError}</p>}
					{!loading && attendees.length === 0 && !loadError && (
						<p className="text-muted">
							{search.trim() ? "No attendees match." : "No attendees yet."}
						</p>
					)}
					<ul className="m-0 mt-4 list-none divide-y divide-line rounded border border-line bg-surface p-0">
						{attendees.map((a) => (
							<li
								key={a.registrationId}
								className="flex items-center gap-4 px-4 py-2"
							>
								<span className="flex-1 font-semibold">{a.name}</span>
								<code>{a.registrationId}</code>
								<span className="w-20 text-muted">{a.source ?? "unknown"}</span>
								{a.checkedInAt ? (
									<>
										<span>
											✓ {event ? formatTime(a.checkedInAt, event.timezone) : ""}
										</span>
										<button
											type="button"
											disabled={locked}
											onClick={() => setCheckIn(a, false)}
											aria-label={`Undo check-in for ${a.name}`}
											className="rounded border border-line px-3 py-1 disabled:opacity-50"
										>
											Undo
										</button>
									</>
								) : (
									<button
										type="button"
										disabled={locked}
										onClick={() => setCheckIn(a, true)}
										aria-label={`Check in ${a.name}`}
										className="rounded bg-primary px-3 py-1 font-semibold text-primary-fg disabled:opacity-50"
									>
										Check in
									</button>
								)}
								<button
									type="button"
									disabled={locked}
									onClick={() => setEditing(a)}
									aria-label={`Edit ${a.name}`}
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
