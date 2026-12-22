import type { OpenResponsesResult } from "@openrouter/sdk/models";
import {
	ConnectionError,
	OpenRouterError,
	RequestTimeoutError,
} from "@openrouter/sdk/models/errors";

/**
 * Client-facing codes. The five main codes use OpenRouter's errorType strings;
 * `empty_response` is client-only; `server` is the catch-all for everything else.
 */
export type ClientErrorCode =
	| "authentication"
	| "payment_required"
	| "rate_limit_exceeded"
	| "unprocessable"
	| "provider_unavailable"
	| "empty_response"
	| "server";

/**
 * Thrown when the API key is missing, the body is not completed, a completed
 * body has no text, or the OpenRouter SDK throws.
 */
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
	errorType?: string;
	model?: string;
};

function formatProviderMessage(message?: string): string {
	const trimmed = message?.trim();
	if (!trimmed) return "";
	return ` OpenRouter said: "${trimmed}".`;
}

function formatModel(model?: string): string {
	return model ? ` Model: ${model}.` : "";
}

function formatErrorType(errorType?: string): string {
	return errorType ? ` (${errorType})` : "";
}

function formatClientMessage(
	code: ClientErrorCode,
	details: ModelCallErrorDetails = {},
): string {
	const { providerMessage, errorType, model } = details;
	const quotedMessage = formatProviderMessage(providerMessage);
	const errorTypeSuffix = formatErrorType(errorType);
	const modelText = formatModel(model);

	switch (code) {
		case "authentication":
			return `OpenRouter rejected the API credentials${errorTypeSuffix}.${quotedMessage} The key is missing, expired, or invalid. Create a new key at https://openrouter.ai/keys and set OPENROUTER_API_KEY.`;
		case "payment_required":
			return `OpenRouter reports insufficient credits${errorTypeSuffix}.${quotedMessage} Add credits at https://openrouter.ai/settings/credits and retry.`;
		case "rate_limit_exceeded":
			return `OpenRouter rate-limited this request${errorTypeSuffix}.${quotedMessage} Wait a few seconds and retry; if this persists, slow down or switch models.`;
		case "unprocessable":
			return `OpenRouter could not process this request${errorTypeSuffix}.${quotedMessage}${modelText} Check the prompt length and request parameters, then retry.`;
		case "provider_unavailable":
			return `No available model provider could serve this request${errorTypeSuffix}.${quotedMessage}${modelText} Retry later or switch models.`;
		case "empty_response":
			return `OpenRouter marked the response completed but returned no text.${modelText} Retry or switch models.`;
		case "server":
			return `OpenRouter returned an error${errorTypeSuffix}.${quotedMessage}${modelText} Retry later or switch models.`;
	}
}

function modelCallError(
	code: ClientErrorCode,
	details: ModelCallErrorDetails,
	cause?: unknown,
): ModelCallError {
	return new ModelCallError(code, formatClientMessage(code, details), {
		cause,
	});
}

/** One place that decides the code from OpenRouter's errorType. */
function codeFromErrorType(errorType?: string): ClientErrorCode {
	switch (errorType) {
		case "authentication":
		case "payment_required":
		case "rate_limit_exceeded":
		case "unprocessable":
		case "provider_unavailable":
			return errorType;
		default:
			return "server";
	}
}

/** HTTP 200 body whose status is not "completed". */
export function mapFailedResponse(
	response: OpenResponsesResult,
): ModelCallError {
	const providerError = response.error;
	// Prefer canonical errorType; Responses error.code is lossy (e.g. auth → server_error).
	const errorType = response.errorType;
	const details: ModelCallErrorDetails = {
		providerMessage:
			providerError?.message ??
			`Response Status: ${response.status}. No error details were provided.`,
		errorType,
		model: response.model,
	};
	const cause = providerError ?? undefined;

	return modelCallError(codeFromErrorType(errorType), details, cause);
}

/** Completed HTTP 200 body with no assistant text. */
export function mapEmptyResponse(model?: string): ModelCallError {
	return modelCallError("empty_response", { model });
}

function codeFromHttpStatus(statusCode: number): ClientErrorCode {
	if (statusCode === 401 || statusCode === 403) return "authentication";
	if (statusCode === 402) return "payment_required";
	if (statusCode === 408) return "provider_unavailable";
	if (statusCode === 422) return "unprocessable";
	if (statusCode === 429) return "rate_limit_exceeded";
	if (statusCode >= 500) return "provider_unavailable";
	return "server";
}

/**
 * Maps SDK HTTP, timeout, and connection throws to ModelCallError.
 * Leaves an existing ModelCallError unchanged.
 */
export function mapThrownError(error: unknown, model?: string): ModelCallError {
	if (error instanceof ModelCallError) return error;

	if (error instanceof OpenRouterError) {
		return modelCallError(
			codeFromHttpStatus(error.statusCode),
			{
				providerMessage: error.message,
				errorType: `http_${error.statusCode}`,
				model,
			},
			error,
		);
	}

	if (error instanceof RequestTimeoutError) {
		return modelCallError(
			"provider_unavailable",
			{ providerMessage: error.message, errorType: "timeout", model },
			error,
		);
	}

	if (error instanceof ConnectionError) {
		return modelCallError(
			"provider_unavailable",
			{ providerMessage: error.message, errorType: "connection", model },
			error,
		);
	}

	const providerMessage =
		error instanceof Error ? error.message : String(error);
	return modelCallError("server", { providerMessage, model }, error);
}
