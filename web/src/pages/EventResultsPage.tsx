import { useEffect, useState } from "react";
import { Link, useParams } from "react-router";
import { SignInPrompt } from "../components/SignInPrompt";
import { AudienceCompositionChart } from "../results/AudienceCompositionChart";
import { loadEventResults } from "../results/api";
import { DailyRegistrationsChart } from "../results/DailyRegistrationsChart";
import {
	formatKpiCount,
	formatKpiRate,
	formatRevenue,
} from "../results/figures-display";
import { KpiCard } from "../results/KpiCard";
import { RegistrationActivityByDayOfWeekChart } from "../results/RegistrationActivityByDayOfWeekChart";
import { RegistrationsBySourceChart } from "../results/RegistrationsBySourceChart";
import { RegistrationsVsAttendanceChart } from "../results/RegistrationsVsAttendanceChart";
import type { EventFigures, EventResultsLoad } from "../results/types";

type EventResultsState = { status: "loading" } | EventResultsLoad;

type EventResultsContainerProps = Readonly<{
	eventId: string;
}>;

type EventResultsProps = Readonly<{
	eventId: string;
	figures: Readonly<EventFigures>;
}>;

export function EventResultsPage() {
	const { eventId = "" } = useParams();
	return <EventResultsContainer key={eventId} eventId={eventId} />;
}

function EventResultsContainer({ eventId }: EventResultsContainerProps) {
	const [state, setState] = useState<EventResultsState>({
		status: "loading",
	});

	useEffect(() => {
		let isCurrent = true;
		void loadEventResults(eventId).then((result) => {
			if (isCurrent) setState(result);
		});
		return () => {
			isCurrent = false;
		};
	}, [eventId]);

	switch (state.status) {
		case "loading":
			return (
				<section>
					<h1>Results</h1>
				</section>
			);
		case "unauthorized":
			return (
				<section>
					<h1>Results</h1>
					<SignInPrompt />
				</section>
			);
		case "error":
			return (
				<section>
					<h1>Results</h1>
					<p role="alert">{state.message}</p>
				</section>
			);
		case "loaded":
			return <EventResults eventId={eventId} figures={state.figures} />;
		default:
			return state satisfies never;
	}
}

function EventResults({ eventId, figures }: EventResultsProps) {
	const noShowRate =
		figures.registrations === 0
			? null
			: (figures.registrations - figures.attendees) / figures.registrations;
	const kpis = [
		{
			label: "Total Registrations",
			value: formatKpiCount(figures.registrations),
		},
		{ label: "Actual Attendance", value: formatKpiCount(figures.attendees) },
		{ label: "Turnout Rate", value: formatKpiRate(figures.attendanceRate) },
		{ label: "No-show Rate", value: formatKpiRate(noShowRate) },
	];
	return (
		<section>
			<h1>Results · {figures.name}</h1>
			<p>
				<Link to={`/events/${eventId}`}>Back to the event</Link>
			</p>
			{figures.status !== "completed" && (
				<p className="text-muted">
					This event is not completed yet, so these are the figures so far.
				</p>
			)}

			<dl className="m-0 grid gap-4 sm:grid-cols-4">
				{kpis.map((kpi) => (
					<KpiCard key={kpi.label} label={kpi.label} value={kpi.value} />
				))}
			</dl>
			<p>Revenue: {formatRevenue(figures.totalRevenue)}</p>

			<div className="mb-6 min-w-0">
				<h2>Daily Registrations Before Event</h2>
				<DailyRegistrationsChart
					registrationsByDay={figures.registrationsByDay}
					earlierRegistrations={figures.earlierRegistrations}
					totalRegistrations={figures.registrations}
				/>
			</div>

			<div className="mb-6 grid gap-6 md:grid-cols-2">
				<div className="min-w-0">
					<h2>Registrations vs Attendance</h2>
					<RegistrationsVsAttendanceChart
						turnoutBySegment={figures.turnoutBySegment}
					/>
				</div>
				<div className="min-w-0">
					<h2>Registration Activity by Day of Week</h2>
					<RegistrationActivityByDayOfWeekChart
						registrationsByDayOfWeek={figures.registrationsByDayOfWeek}
					/>
				</div>
			</div>

			<div className="grid gap-6 md:grid-cols-2">
				<div className="min-w-0">
					<h2>Audience Composition</h2>
					<AudienceCompositionChart
						turnoutBySegment={figures.turnoutBySegment}
					/>
				</div>
				<div className="min-w-0">
					<h2>How People Found Your Event</h2>
					<RegistrationsBySourceChart
						turnoutBySource={figures.turnoutBySource}
					/>
				</div>
			</div>
		</section>
	);
}
