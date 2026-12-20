import { getSupabaseClient } from "./supabase";

export async function getOrganizerAuthHeaders(): Promise<
	Record<string, string>
> {
	const { data } = await getSupabaseClient().auth.getSession();
	const accessToken = data.session?.access_token;
	if (!accessToken) return {};
	return { Authorization: `Bearer ${accessToken}` };
}
