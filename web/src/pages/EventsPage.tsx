import { useEffect, useState } from "react";
import { Link } from "react-router";
import { client } from "../api";
import { getOrganizerAuthHeaders } from "../auth";

type Status = "draft" | "upcoming" | "completed";

type EventSummary = {
	id: string;
	name: string;
	startsAt: string | null;
	timezone: string;
	location: string;
	targetAttendance: number;
	status: Status;
};

type Filter = Status | "all";

const FILTERS: [Filter, string][] = [
	["all", "All"],
	["upcoming", "Upcoming"],
	["draft", "Drafts"],
	["completed", "Completed"],
];

function formatStart(event: EventSummary) {
	if (!event.startsAt) return "No date yet";
	return new Intl.DateTimeFormat("en-GB", {
		dateStyle: "medium",
		timeStyle: "short",
		timeZone: event.timezone,
	}).format(new Date(event.startsAt));
}

export function EventsPage() {
	const [filter, setFilter] = useState<Filter>("all");
	const [events, setEvents] = useState<EventSummary[] | null>(null);
	const [error, setError] = useState<string>();

	useEffect(() => {
		let current = true;
		setEvents(null);
		setError(undefined);
		(async () => {
			const res = await client.api.events.$get(
				{ query: filter === "all" ? {} : { status: filter } },
				{ headers: await getOrganizerAuthHeaders() },
			);
			if (!res.ok) {
				const body = (await res.json().catch(() => ({}))) as {
					error?: { message?: string };
				};
				throw new Error(body.error?.message ?? "Something went wrong");
			}
			if (current) setEvents((await res.json()) as EventSummary[]);
		})().catch((e: Error) => current && setError(e.message));
		return () => {
			current = false;
		};
	}, [filter]);

	return (
		<section>
			<div className="flex items-center justify-between gap-4">
				<h1>My events</h1>
				<Link
					to="/events/new"
					className="rounded bg-primary px-4 py-1.5 font-semibold text-primary-fg no-underline hover:opacity-90"
				>
					+ New event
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

			{error && <p role="alert">{error}</p>}
			{events?.length === 0 && (
				<p className="text-muted">
					{filter === "all"
						? "No events yet. Use New event to create one."
						: "No events match this filter."}
				</p>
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
									{formatStart(event)} · {event.location}
								</div>
							</div>
							<span className="text-muted">
								Target {event.targetAttendance}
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
