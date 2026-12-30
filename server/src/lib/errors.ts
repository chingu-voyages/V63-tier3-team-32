import type { Context } from "hono";

export type ErrorCode =
	| "validation_error"
	| "unauthorized"
	| "not_found"
	| "not_allowed"
	| "conflict"
	| "draft_could_not_be_created";

export function apiError<S extends 400 | 401 | 404 | 405 | 409 | 502>(
	c: Context,
	status: S,
	code: ErrorCode,
	message: string,
	fields?: Record<string, string>,
) {
	return c.json({ error: { code, message, fields } }, status);
}
