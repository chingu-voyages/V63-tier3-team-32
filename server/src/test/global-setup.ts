import { execSync } from "node:child_process";

// Route tests run against the local Supabase stack (`supabase start`).
export default function setup() {
	if (
		!process.env.SUPABASE_URL ||
		!process.env.SUPABASE_PUBLISHABLE_KEY ||
		!process.env.SUPABASE_SECRET_KEY
	) {
		const status = JSON.parse(
			execSync("npx --yes supabase status -o json", {
				encoding: "utf8",
				stdio: ["ignore", "pipe", "ignore"],
			}),
		);
		process.env.SUPABASE_URL = status.API_URL;
		process.env.SUPABASE_PUBLISHABLE_KEY = status.PUBLISHABLE_KEY;
		process.env.SUPABASE_SECRET_KEY = status.SECRET_KEY;
	}

	// Tests create users and events, so they must never reach a hosted project.
	const { hostname } = new URL(process.env.SUPABASE_URL as string);
	if (hostname !== "127.0.0.1" && hostname !== "localhost") {
		throw new Error(`Tests need a local Supabase, not ${hostname}`);
	}
}
