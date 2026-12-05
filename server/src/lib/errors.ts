import type { Context } from "hono";

export type ErrorCode = "validation_error" | "unauthorized" | "not_found";

export function apiError<S extends 400 | 401 | 404>(
	c: Context,
	status: S,
	code: ErrorCode,
	message: string,
	fields?: Record<string, string>,
) {
	return c.json({ error: { code, message, fields } }, status);
}
