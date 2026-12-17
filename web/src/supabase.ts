import type { Database } from "@event-planner/db-types";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

let client: SupabaseClient<Database> | null = null;

// Lazy singleton: created on first use so importing this module (e.g. in tests)
// doesn't require Vite env vars to be set.
export function getSupabaseClient(): SupabaseClient<Database> {
	if (client) return client;

	const url = import.meta.env.VITE_SUPABASE_URL;
	const publishableKey = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;

	if (!url || !publishableKey) {
		throw new Error(
			"VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY must be set",
		);
	}

	client = createClient<Database>(url, publishableKey);
	return client;
}
