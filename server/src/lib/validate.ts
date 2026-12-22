import { zValidator } from "@hono/zod-validator";
import type { ValidationTargets } from "hono";
import type { z } from "zod";
import { apiError } from "./errors.js";

export function validationFields(
	error: z.core.$ZodError,
): Record<string, string> {
	// One message per field: the first problem found with it.
	const fields: Record<string, string> = {};
	for (const issue of error.issues) {
		if (issue.code === "unrecognized_keys") {
			for (const key of issue.keys) fields[key] = "Unknown field";
		} else if (issue.path.length > 0) {
			fields[String(issue.path[0])] ??= issue.message;
		}
	}
	return fields;
}

export function validate<
	Target extends keyof ValidationTargets,
	Schema extends z.ZodType,
>(target: Target, schema: Schema) {
	return zValidator(target, schema, (result, c) => {
		if (result.success) return;
		return apiError(
			c,
			400,
			"validation_error",
			"Invalid request",
			validationFields(result.error),
		);
	});
}
