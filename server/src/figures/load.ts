import type { Database, Tables } from "@event-planner/db-types";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { FiguresEvent, FiguresRegistration } from "./figures.js";
import { computeEventFigures } from "./figures.js";
import type { EventFigures } from "./schemas.js";

// PostgREST returns at most this many rows per request (max_rows in config.toml).
const PAGE_SIZE = 1000;

type Page<TRow> = PromiseLike<{
	data: ReadonlyArray<TRow> | null;
	error: { message: string } | null;
}>;

type ReadAllInput<TRow> = Readonly<{
	rowName: string;
	readPage: (from: number, to: number) => Page<TRow>;
}>;

// Reads every row, so the totals cannot be cut off at the row limit.
async function readAll<TRow>({ rowName, readPage }: ReadAllInput<TRow>) {
	const rows: TRow[] = [];
	for (let from = 0; ; from += PAGE_SIZE) {
		const { data, error } = await readPage(from, from + PAGE_SIZE - 1);
		if (error) throw new Error(`Reading ${rowName}: ${error.message}`);
		rows.push(...(data ?? []));
		if (!data || data.length < PAGE_SIZE) return rows;
	}
}

type LoadEventFiguresInput = Readonly<{
	db: SupabaseClient<Database>;
	event: FiguresEvent & Pick<Tables<"events">, "id">;
}>;

export async function loadEventFigures({
	db,
	event,
}: LoadEventFiguresInput): Promise<EventFigures> {
	const [registrations, feedback] = await Promise.all([
		readAll<FiguresRegistration>({
			rowName: "attendees",
			readPage: (from, to) =>
				db
					.from("registrations")
					.select("source, segment, checked_in_at, date")
					.eq("event_id", event.id)
					.order("id")
					.range(from, to),
		}),
		readAll({
			rowName: "feedback",
			readPage: (from, to) =>
				db
					.from("event_feedback")
					.select("overall_rating, would_attend_again")
					.eq("event_id", event.id)
					.order("id")
					.range(from, to),
		}),
	]);
	return computeEventFigures({ event, registrations, feedback });
}
