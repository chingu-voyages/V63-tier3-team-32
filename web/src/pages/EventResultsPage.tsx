import { useEffect, useState } from "react";
import { Link, useParams } from "react-router";
import { client } from "../api";
import { getOrganizerAuthHeaders, isUnauthorized } from "../auth";
import { SignInPrompt } from "../components/SignInPrompt";
import { isUuid } from "../lib/eventId";

type Event = { name: string; status: "draft" | "upcoming" | "completed" };

type Figures = {
	registrations: number;
	attendees: number;
	attendanceRate: number | null;
	performanceVsTarget: number | null;
	totalRevenue: number | null;
	turnoutBySource: {
		source: string;
		registrations: number;
		checkedIn: number;
	}[];
};

type ApiFailure = { error?: { message?: string } };

const percent = (value: number | null) =>
	value === null ? "—" : `${Math.round(value * 100)}%`;

async function failure(res: Response) {
	const body = (await res.json().catch(() => ({}))) as ApiFailure;
	if (res.status === 404) return "Event not found";
	return body.error?.message ?? "Something went wrong";
}

export function EventResultsPage() {
	const { eventId = "" } = useParams();
	const [event, setEvent] = useState<Event | null>(null);
	const [figures, setFigures] = useState<Figures | null>(null);
	const [error, setError] = useState<string>();
	const [needsAuth, setNeedsAuth] = useState(false);

	useEffect(() => {
		let current = true;
		async function load() {
			if (!isUuid(eventId)) {
				if (current) setError("Event not found");
				return;
			}
			const headers = await getOrganizerAuthHeaders();
			const [eventRes, figuresRes] = await Promise.all([
				client.api.events[":id"].$get({ param: { id: eventId } }, { headers }),
				client.api.events[":eventId"].figures.$get(
					{ param: { eventId } },
					{ headers },
				),
			]);
			if (isUnauthorized(eventRes) || isUnauthorized(figuresRes)) {
				if (current) setNeedsAuth(true);
				return;
			}
			if (!eventRes.ok) throw new Error(await failure(eventRes));
			if (!figuresRes.ok) throw new Error(await failure(figuresRes));
			const loaded = [await eventRes.json(), await figuresRes.json()];
			if (current) {
				setEvent(loaded[0] as Event);
				setFigures(loaded[1] as Figures);
			}
		}
		load().catch((e: Error) => current && setError(e.message));
		return () => {
			current = false;
		};
	}, [eventId]);

	if (needsAuth) {
		return (
			<section>
				<h1>Results</h1>
				<SignInPrompt />
			</section>
		);
	}
	if (error) {
		return (
			<section>
				<h1>Results</h1>
				<p role="alert">{error}</p>
			</section>
		);
	}
	if (!event || !figures) {
		return (
			<section>
				<h1>Results</h1>
			</section>
		);
	}

	const tiles = [
		["Registered", String(figures.registrations)],
		["Attended", String(figures.attendees)],
		["Rate", percent(figures.attendanceRate)],
		["vs target", percent(figures.performanceVsTarget)],
	];

	return (
		<section>
			<h1>Results · {event.name}</h1>
			<p>
				<Link to={`/events/${eventId}`}>Back to the event</Link>
			</p>
			{event.status !== "completed" && (
				<p className="text-muted">
					This event is not completed yet, so these are the figures so far.
				</p>
			)}

			<dl className="m-0 grid gap-4 sm:grid-cols-4">
				{tiles.map(([label, value]) => (
					<div
						key={label}
						className="rounded border border-line bg-surface p-4"
					>
						<dt className="text-muted">{label}</dt>
						<dd className="m-0 text-2xl font-bold">{value}</dd>
					</div>
				))}
			</dl>
			<p>
				Revenue:{" "}
				{figures.totalRevenue === null ? "—" : figures.totalRevenue.toFixed(2)}
			</p>

			<h2>Turnout by source</h2>
			<ul className="m-0 list-none p-0">
				{figures.turnoutBySource.map((row) => (
					<li key={row.source} className="flex items-center gap-4 py-1">
						<span className="w-24">{row.source}</span>
						<progress
							className="flex-1"
							aria-label={`${row.source} turnout`}
							value={row.checkedIn}
							max={Math.max(row.registrations, 1)}
						/>
						<span className="w-20 text-right">
							{row.checkedIn} / {row.registrations}
						</span>
					</li>
				))}
			</ul>
		</section>
	);
}
