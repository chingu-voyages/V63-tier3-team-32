import type { OpenResponsesResult } from "@openrouter/sdk/models";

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
 * Thrown when the API key is missing, the body is not completed, or a
 * completed body has no text. SDK throws are not wrapped.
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
