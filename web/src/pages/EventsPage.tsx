import type { InferResponseType } from "hono/client";
import { useEffect, useState } from "react";
import { Link } from "react-router";
import { client } from "../api";
import { getOrganizerAuthHeaders, isUnauthorized } from "../auth";
import { SignInPrompt } from "../components/SignInPrompt";

type EventSummary = InferResponseType<
	(typeof client)["api"]["events"]["$get"],
	200
>[number];

type Filter = EventSummary["status"] | "all";

type EventsLoad =
	| { status: "loading" }
	| { status: "unauthorized" }
	| { status: "error"; message: string }
	| { status: "loaded"; events: ReadonlyArray<EventSummary> };

const UNEXPECTED_ERROR = "Something went wrong";

const FILTERS = [
	["all", "All"],
	["upcoming", "Upcoming"],
	["draft", "Drafts"],
	["completed", "Completed"],
] as const satisfies ReadonlyArray<readonly [Filter, string]>;

const EMPTY_MESSAGES = {
	all: "No events yet. Use New event to create one.",
	upcoming: "No Upcoming Events",
	draft: "No Draft Events",
	completed: "No Completed Events",
} as const satisfies Record<Filter, string>;

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === "object" && value !== null;
}

async function readErrorMessage(response: Response) {
	const body: unknown = await response.json().catch(() => null);
	if (!isRecord(body) || !isRecord(body.error)) return UNEXPECTED_ERROR;
	const { message } = body.error;
	return typeof message === "string" ? message : UNEXPECTED_ERROR;
}

function filterEvents(events: ReadonlyArray<EventSummary>, filter: Filter) {
	if (filter === "all") return events;
	return events.filter((event) => event.status === filter);
}

function formatStart(event: Readonly<EventSummary>) {
	if (!event.startsAt) return "No date yet";
	return new Intl.DateTimeFormat("en-GB", {
		dateStyle: "medium",
		timeStyle: "short",
		timeZone: event.timezone,
	}).format(new Date(event.startsAt));
}

async function loadEvents(): Promise<EventsLoad> {
	try {
		const response = await client.api.events.$get(
			{ query: {} },
			{ headers: await getOrganizerAuthHeaders() },
		);
		if (isUnauthorized(response)) return { status: "unauthorized" };
		if (!response.ok) {
			return { status: "error", message: await readErrorMessage(response) };
		}
		return { status: "loaded", events: await response.json() };
	} catch (error) {
		return {
			status: "error",
			message: error instanceof Error ? error.message : UNEXPECTED_ERROR,
		};
	}
}

export function EventsPage() {
	const [filter, setFilter] = useState<Filter>("all");
	const [load, setLoad] = useState<EventsLoad>({ status: "loading" });

	useEffect(() => {
		let isCurrent = true;
		loadEvents().then((result) => {
			if (isCurrent) setLoad(result);
		});
		return () => {
			isCurrent = false;
		};
	}, []);

	if (load.status === "unauthorized") {
		return (
			<section>
				<h1>My events</h1>
				<SignInPrompt />
			</section>
		);
	}

	const events =
		load.status === "loaded" ? filterEvents(load.events, filter) : null;

	return (
		<section>
			<div className="flex items-center justify-between gap-4">
				<h1>My events</h1>
				<Link
					to="/events/new"
					className="rounded bg-primary px-4 py-1.5 font-semibold text-primary-fg no-underline hover:opacity-90"
				>
					Add New Event
				</Link>
			</div>
			<div className="mb-4 flex flex-wrap gap-2">
				{FILTERS.map(([value, label]) => (
					<button
						key={value}
						type="button"
						aria-pressed={filter === value}
						onClick={() => setFilter(value)}
						className="rounded-full border border-line bg-surface px-4 py-1 aria-pressed:border-primary aria-pressed:bg-primary aria-pressed:text-primary-fg"
					>
						{label}
					</button>
				))}
			</div>

			{load.status === "error" && <p role="alert">{load.message}</p>}
			{events?.length === 0 && (
				<p className="text-muted">{EMPTY_MESSAGES[filter]}</p>
			)}
			{events && events.length > 0 && (
				<ul className="m-0 list-none divide-y divide-line rounded border border-line bg-surface p-0">
					{events.map((event) => (
						<li key={event.id} className="flex items-center gap-4 px-4 py-3">
							<div className="flex-1">
								<Link
									to={`/events/${event.id}`}
									className="font-semibold text-fg"
								>
									{event.name}
								</Link>
								<div className="text-muted">
									{formatStart(event)} · {event.location || "No location yet"}
								</div>
							</div>
							<span className="text-muted">
								{event.targetAttendance == null
									? "No target yet"
									: `Target ${event.targetAttendance}`}
							</span>
							<span className="w-24 rounded-full border border-line px-3 py-0.5 text-center">
								{event.status}
							</span>
						</li>
					))}
				</ul>
			)}
		</section>
	);
}
