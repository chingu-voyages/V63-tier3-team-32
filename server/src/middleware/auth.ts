import type { Database } from "@event-planner/db-types";
import {
	createClient,
	isAuthApiError,
	type SupabaseClient,
} from "@supabase/supabase-js";
import { env } from "hono/adapter";
import { createMiddleware } from "hono/factory";
import { apiError } from "../lib/errors.js";

export type OrganizerEnv = {
	Variables: { organizerId: string; db: SupabaseClient<Database> };
};

// Verifies the Organizer's Supabase session and gives the route a client that
// acts as them, so row-level security limits what it can read and write.
export const requireOrganizer = createMiddleware<OrganizerEnv>(
	async (c, next) => {
		const token = c.req.header("Authorization")?.match(/^Bearer (\S+)$/)?.[1];
		if (!token) return apiError(c, 401, "unauthorized", "Sign in required");

		// env() reads Worker bindings on Cloudflare and process.env on Node.
		const { SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY } = env<{
			SUPABASE_URL?: string;
			SUPABASE_PUBLISHABLE_KEY?: string;
		}>(c);
		if (!SUPABASE_URL || !SUPABASE_PUBLISHABLE_KEY) {
			throw new Error("SUPABASE_URL and SUPABASE_PUBLISHABLE_KEY must be set");
		}

		const db = createClient<Database>(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
			global: { headers: { Authorization: `Bearer ${token}` } },
			auth: { persistSession: false, autoRefreshToken: false },
		});

		const { data, error } = await db.auth.getUser(token);
		if (error) {
			// An outage must not look like a bad session.
			if (isAuthApiError(error) && error.status < 500) {
				return apiError(c, 401, "unauthorized", "Invalid or expired session");
			}
			throw error;
		}

		c.set("organizerId", data.user.id);
		c.set("db", db);
		await next();
	},
);
