import { getSupabaseClient } from "./supabase";

export async function getOrganizerAuthHeaders(): Promise<
	Record<string, string>
> {
	const { data } = await getSupabaseClient().auth.getSession();
	const accessToken = data.session?.access_token;
	if (!accessToken) return {};
	return { Authorization: `Bearer ${accessToken}` };
}

export function isUnauthorized(res: { status: number }) {
	return res.status === 401;
}

// Only same-origin paths are safe. Reject protocol-relative URLs.
export function safeReturnTo(value: string | null) {
	if (!value) return "/events";
	if (!value.startsWith("/") || value.startsWith("//")) return "/events";
	if (value.startsWith("/sign-in")) return "/events";
	return value;
}
