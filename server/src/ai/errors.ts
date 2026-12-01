import type {
	ApiErrorType,
	CodeEnum,
	OpenResponsesResult,
} from "@openrouter/sdk/models";
import {
	ConnectionError,
	OpenRouterError,
	RequestTimeoutError,
} from "@openrouter/sdk/models/errors";

/** Client-facing codes. Names follow OpenRouter's typed error_type vocabulary. */
export type ClientErrorCode =
	| "invalid_credentials"
	| "invalid_request"
	| "payment_required"
	| "forbidden"
	| "not_found"
	| "rate_limit_exceeded"
	| "unavailable";

/** Thrown after OpenRouter calls fail or return unusable output. Message says what to do next. */
export class ModelCallError extends Error {
	readonly code: ClientErrorCode;

	constructor(
		code: ClientErrorCode,
		message: string,
		options?: { cause?: unknown },
	) {
		super(message, options);
		this.name = "ModelCallError";
		this.code = code;
	}
}

type ModelCallErrorDetails = {
	providerMessage?: string;
	statusCode?: number;
	errorType?: string;
	responseErrorCode?: string;
	model?: string;
	retryAfter?: string;
};

function formatStatusCode(statusCode?: number): string {
	return statusCode === undefined ? "" : ` HTTP ${statusCode}`;
}

function formatProviderMessage(message?: string): string {
	const trimmed = message?.trim();
	if (!trimmed) return "";
	return ` OpenRouter said: "${trimmed}".`;
}

function formatModel(model?: string): string {
	return model ? ` Model: ${model}.` : "";
}

function formatErrorIdentifiers(
	errorType?: string,
	responseErrorCode?: string,
): string {
	const parts = [errorType, responseErrorCode].filter(Boolean);
	if (parts.length === 0) return "";
	return ` (${parts.join(", ")})`;
}

function formatClientMessage(
	code: ClientErrorCode,
	details: ModelCallErrorDetails = {},
): string {
	const {
		providerMessage,
		statusCode,
		errorType,
		responseErrorCode,
		model,
		retryAfter,
	} = details;
	const quotedMessage = formatProviderMessage(providerMessage);
	const errorTypeSuffix = formatErrorIdentifiers(errorType, responseErrorCode);
	const statusText = formatStatusCode(statusCode);
	const modelText = formatModel(model);

	switch (code) {
		case "invalid_credentials":
			return `OpenRouter rejected the API credentials${statusText}${errorTypeSuffix}.${quotedMessage} The key is missing, expired, or invalid. Create a new key at https://openrouter.ai/keys and set OPENROUTER_API_KEY.`;
		case "invalid_request":
			return `OpenRouter rejected this request as invalid${statusText}${errorTypeSuffix}.${quotedMessage}${modelText} Check the model slug, prompt length, and request parameters, then retry.`;
		case "payment_required":
			return `OpenRouter reports insufficient credits${statusText}${errorTypeSuffix}.${quotedMessage} Add credits at https://openrouter.ai/settings/credits and retry.`;
		case "forbidden":
			return `OpenRouter forbade this request${statusText}${errorTypeSuffix}.${quotedMessage}${modelText} The API key may lack permission, or a content guardrail blocked the prompt. Check key permissions or change the prompt.`;
		case "not_found":
			return `OpenRouter could not find the requested resource${statusText}${errorTypeSuffix}.${quotedMessage}${modelText} The model slug is often wrong. Check OPENROUTER_MODEL or the modelName argument against https://openrouter.ai/models.`;
		case "rate_limit_exceeded": {
			const wait = retryAfter
				? ` Wait ${retryAfter} seconds (Retry-After) and retry.`
				: " Wait a few seconds and retry; if this persists, slow down or switch models.";
			return `OpenRouter rate-limited this request${statusText}${errorTypeSuffix}.${quotedMessage}${wait}`;
		}
		case "unavailable":
			switch (statusCode) {
				case 408:
					return `OpenRouter timed out the request${statusText}.${quotedMessage}${modelText} Retry; if it keeps happening, use a faster model.`;
				case 502:
					return `The chosen model is down, or OpenRouter got an invalid provider response${statusText}.${quotedMessage}${modelText} Retry later or switch models.`;
				case 503:
					return `No available model provider matches the routing rules${statusText}.${quotedMessage}${modelText} Retry later or switch models.`;
				default:
					return `OpenRouter or the model provider is unavailable${statusText}${errorTypeSuffix}.${quotedMessage}${modelText} Retry later or switch models.`;
			}
	}
}

function mapApiErrorType(errorType: ApiErrorType): ClientErrorCode {
	switch (errorType) {
		case "authentication":
			return "invalid_credentials";
		case "payment_required":
			return "payment_required";
		case "permission_denied":
		case "content_policy_violation":
		case "refusal":
			return "forbidden";
		case "not_found":
		case "image_not_found":
			return "not_found";
		case "rate_limit_exceeded":
			return "rate_limit_exceeded";
		case "invalid_prompt":
		case "invalid_request":
		case "unprocessable":
		case "payload_too_large":
		case "context_length_exceeded":
		case "max_tokens_exceeded":
		case "token_limit_exceeded":
		case "string_too_long":
			return "invalid_request";
		default:
			return "unavailable";
	}
}

function mapResponseErrorCode(code: CodeEnum): ClientErrorCode {
	switch (code) {
		case "rate_limit_exceeded":
			return "rate_limit_exceeded";
		case "permission_denied":
		case "image_content_policy_violation":
		case "bio_policy":
		case "cyber_policy":
		case "misalignment_policy_violation":
			return "forbidden";
		case "invalid_prompt":
		case "invalid_image":
		case "invalid_image_format":
		case "invalid_base64_image":
		case "invalid_image_url":
		case "image_too_large":
		case "image_too_small":
		case "image_parse_error":
		case "invalid_image_mode":
		case "image_file_too_large":
		case "unsupported_image_media_type":
		case "empty_image_file":
		case "failed_to_download_image":
		case "image_file_not_found":
		case "data_residency_mismatch":
			return "invalid_request";
		case "server_error":
		case "vector_store_timeout":
		case "flex_unavailable":
		default:
			return "unavailable";
	}
}

function mapHttpError(error: OpenRouterError, model?: string): ModelCallError {
	const code: ClientErrorCode = (() => {
		switch (error.statusCode) {
			case 401:
				return "invalid_credentials";
			case 400:
			case 413:
			case 422:
				return "invalid_request";
			case 402:
				return "payment_required";
			case 403:
				return "forbidden";
			case 404:
				return "not_found";
			case 429:
				return "rate_limit_exceeded";
			default:
				return "unavailable";
		}
	})();

	return new ModelCallError(
		code,
		formatClientMessage(code, {
			providerMessage: error.message,
			statusCode: error.statusCode,
			retryAfter: error.headers.get("retry-after") ?? undefined,
			model,
		}),
		{ cause: error },
	);
}

/** HTTP 200 body whose status is not "completed". */
export function mapFailedResponse(
	response: OpenResponsesResult,
): ModelCallError {
	const providerError = response.error;
	const errorType = response.errorType;

	const code = errorType
		? mapApiErrorType(errorType)
		: providerError
			? mapResponseErrorCode(providerError.code)
			: "unavailable";

	const providerMessage =
		providerError?.message ??
		`Response ended as ${response.status} with no error details.`;

	return new ModelCallError(
		code,
		formatClientMessage(code, {
			providerMessage,
			errorType,
			responseErrorCode: providerError?.code,
			model: response.model,
		}),
		{ cause: providerError ?? undefined },
	);
}

export function normalizeModelCallError(
	error: unknown,
	model?: string,
): ModelCallError {
	if (error instanceof ModelCallError) return error;
	if (error instanceof OpenRouterError) return mapHttpError(error, model);
	if (
		error instanceof ConnectionError ||
		error instanceof RequestTimeoutError
	) {
		return new ModelCallError(
			"unavailable",
			`Could not reach OpenRouter (${error instanceof RequestTimeoutError ? "request timed out" : "network error"}): ${error.message} Check connectivity and retry.`,
			{ cause: error },
		);
	}
	return new ModelCallError(
		"unavailable",
		`OpenRouter call failed unexpectedly: ${error instanceof Error ? error.message : String(error)}. Retry later or switch models.`,
		{ cause: error },
	);
}
