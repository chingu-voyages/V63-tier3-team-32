import type { InferResponseType } from "hono/client";
import type { client } from "../api";

type EventsApi = (typeof client)["api"]["events"];

export type EventFigures = InferResponseType<
	EventsApi[":eventId"]["figures"]["$get"],
	200
>;

export type DailyRegistrations = EventFigures["registrationsByDay"][number];
export type WeekdayRegistrations =
	EventFigures["registrationsByDayOfWeek"][number];
export type SegmentTurnout = EventFigures["turnoutBySegment"][number];
export type SourceTurnout = EventFigures["turnoutBySource"][number];

export type EventResultsLoad =
	| { status: "loaded"; figures: EventFigures }
	| { status: "unauthorized" }
	| { status: "error"; message: string };
