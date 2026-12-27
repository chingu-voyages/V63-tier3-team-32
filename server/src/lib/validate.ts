import { zValidator } from "@hono/zod-validator";
import type { ValidationTargets } from "hono";
import type { z } from "zod";
import { apiError } from "./errors.js";

function fieldMessage(issue: z.core.$ZodIssue): string {
	if (issue.code === "custom") return issue.message;
	if (issue.code === "invalid_type") {
		return issue.message.includes("received undefined")
			? "Required"
			: "Invalid value";
	}
	if (issue.code === "too_small") {
		if (issue.origin === "string" && issue.minimum === 1) return "Required";
		return `Must be at least ${issue.minimum}`;
	}
	if (issue.code === "too_big") {
		if (issue.origin === "string") {
			return `Must be at most ${issue.maximum} characters`;
		}
		return `Must be at most ${issue.maximum}`;
	}
	if (issue.code === "invalid_format") {
		if (issue.format === "email") return "Enter a valid email";
		if (issue.format === "datetime" || issue.format === "date") {
			return "Enter a valid date and time";
		}
		return "Invalid value";
	}
	if (issue.code === "not_multiple_of") {
		return "Must have at most 2 decimal places";
	}
	if (issue.code === "invalid_value") return "Invalid value";
	return issue.message;
}

export function validationFields(
	error: z.core.$ZodError,
): Record<string, string> {
	// One message per field: the first problem found with it.
	const fields: Record<string, string> = {};
	for (const issue of error.issues) {
		if (issue.code === "unrecognized_keys") {
			for (const key of issue.keys) fields[key] = "Unknown field";
		} else if (issue.path.length > 0) {
			fields[String(issue.path[0])] ??= fieldMessage(issue);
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
