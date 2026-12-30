import { client } from "../api";
import { getOrganizerAuthHeaders, isUnauthorized } from "../auth";
import { isUuid } from "../lib/eventId";
import type { EventResultsLoad } from "./types";

const EVENT_NOT_FOUND = "Event not found";
const UNEXPECTED_ERROR = "Something went wrong";

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === "object" && value !== null;
}

async function readErrorMessage(response: Response) {
	if (response.status === 404) return EVENT_NOT_FOUND;
	const body: unknown = await response.json().catch(() => null);
	if (!isRecord(body) || !isRecord(body.error)) return UNEXPECTED_ERROR;
	const { message } = body.error;
	return typeof message === "string" ? message : UNEXPECTED_ERROR;
}

export async function loadEventResults(
	eventId: string,
): Promise<EventResultsLoad> {
	if (!isUuid(eventId)) return { status: "error", message: EVENT_NOT_FOUND };

	try {
		const headers = await getOrganizerAuthHeaders();
		const figuresResponse = await client.api.events[":eventId"].figures.$get(
			{ param: { eventId } },
			{ headers },
		);

		if (isUnauthorized(figuresResponse)) {
			return { status: "unauthorized" };
		}
		if (!figuresResponse.ok) {
			return {
				status: "error",
				message: await readErrorMessage(figuresResponse),
			};
		}

		return { status: "loaded", figures: await figuresResponse.json() };
	} catch (error) {
		return {
			status: "error",
			message: error instanceof Error ? error.message : UNEXPECTED_ERROR,
		};
	}
}
