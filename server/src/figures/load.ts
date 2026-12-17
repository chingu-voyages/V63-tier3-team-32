import type { Database, Tables } from "@event-planner/db-types";
import type { SupabaseClient } from "@supabase/supabase-js";
import { computeEventFigures, type FiguresRegistration } from "./figures.js";

// PostgREST returns at most this many rows per request (max_rows in config.toml).
const PAGE_SIZE = 1000;

type Page<T> = PromiseLike<{
	data: T[] | null;
	error: { message: string } | null;
}>;

// Reads every row, so the totals cannot be cut off at the row limit.
async function readAll<T>(
	what: string,
	page: (from: number, to: number) => Page<T>,
) {
	const rows: T[] = [];
	for (let from = 0; ; from += PAGE_SIZE) {
		const { data, error } = await page(from, from + PAGE_SIZE - 1);
		if (error) throw new Error(`Reading ${what}: ${error.message}`);
		rows.push(...(data ?? []));
		if (!data || data.length < PAGE_SIZE) return rows;
	}
}

export async function loadEventFigures(
	db: SupabaseClient<Database>,
	event: Pick<Tables<"events">, "id" | "target_attendance" | "revenue">,
) {
	const [registrations, feedback] = await Promise.all([
		readAll<FiguresRegistration>("attendees", (from, to) =>
			db
				.from("registrations")
				.select("source, checked_in_at")
				.eq("event_id", event.id)
				.order("id")
				.range(from, to),
		),
		readAll("feedback", (from, to) =>
			db
				.from("event_feedback")
				.select("overall_rating, would_attend_again")
				.eq("event_id", event.id)
				.order("id")
				.range(from, to),
		),
	]);
	return computeEventFigures({ event, registrations, feedback });
}
