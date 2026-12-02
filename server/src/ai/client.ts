import { OpenRouter as OpenRouterClient } from "@openrouter/sdk";
import type { OpenResponsesResult } from "@openrouter/sdk/models";
import {
	ConnectionError,
	OpenRouterError,
	RequestTimeoutError,
} from "@openrouter/sdk/models/errors";
import {
	ModelCallError,
	mapFailedResponse,
	normalizeModelCallError,
} from "./errors.js";
import { getModel } from "./models.js";

const MAX_RETRY_ATTEMPTS = 3;
const INITIAL_BACKOFF_MS = 250;

const RETRYABLE_STATUS_CODES = new Set([
	408, 429, 500, 502, 503, 504, 524, 529,
]);

let client: OpenRouterClient | null = null;

/** Clears the cached client so the next call re-reads env (used by tests). */
export function resetOpenRouterClient(): void {
	client = null;
}

function getOpenRouterClient(): OpenRouterClient {
	if (client) return client;

	const apiKey = process.env.OPENROUTER_API_KEY;
	if (!apiKey) {
		throw new ModelCallError(
			"invalid_credentials",
			"OPENROUTER_API_KEY is not set on the server. Add a key from https://openrouter.ai/keys to the environment and restart the server.",
		);
	}

	client = new OpenRouterClient({
		apiKey,
		httpReferer: process.env.OPENROUTER_HTTP_REFERER,
		appTitle: process.env.OPENROUTER_APP_TITLE ?? "Event Planner",
		retryConfig: { strategy: "none" },
	});
	return client;
}

function sleep(ms: number): Promise<void> {
	return new Promise((resolve) => setTimeout(resolve, ms));
}

function isRetryable(error: unknown): boolean {
	if (
		error instanceof ConnectionError ||
		error instanceof RequestTimeoutError
	) {
		return true;
	}
	if (error instanceof OpenRouterError) {
		return RETRYABLE_STATUS_CODES.has(error.statusCode);
	}
	return false;
}

function getResponseText(response: OpenResponsesResult): string | undefined {
	if (
		typeof response.outputText === "string" &&
		response.outputText.length > 0
	) {
		return response.outputText;
	}

	for (const item of response.output) {
		if (item.type !== "message") continue;
		for (const part of item.content) {
			if (part.type === "output_text" && part.text.length > 0) {
				return part.text;
			}
		}
	}
	return undefined;
}

export type ModelRequest = {
	userInput: string;
	modelName?: string;
};

/**
 * Sends the user's prompt to OpenRouter (hosted model gateway) and returns the reply.
 * Retries transient failures up to 3 times with exponential backoff.
 */
export async function getModelResponse({
	userInput,
	modelName: requestedModel,
}: ModelRequest): Promise<string> {
	const openRouter = getOpenRouterClient();
	const model = getModel(requestedModel);

	for (let attempt = 1; attempt <= MAX_RETRY_ATTEMPTS; attempt++) {
		try {
			const response: OpenResponsesResult = await openRouter.responses.send({
				responsesRequest: {
					model,
					input: userInput,
				},
			});

			if (response.status !== "completed") {
				throw mapFailedResponse(response);
			}

			const text = getResponseText(response);
			if (!text) {
				throw new ModelCallError(
					"unavailable",
					`OpenRouter marked the response completed but returned no text. Model: ${model}. Retry or switch models.`,
				);
			}

			return text;
		} catch (error) {
			const retry = isRetryable(error) && attempt < MAX_RETRY_ATTEMPTS;
			if (!retry) {
				throw normalizeModelCallError(error, model);
			}

			await sleep(INITIAL_BACKOFF_MS * 2 ** (attempt - 1));
		}
	}

	// Unreachable: the last attempt always throws in the catch above.
	throw new ModelCallError(
		"unavailable",
		`OpenRouter or the model provider is unavailable after ${MAX_RETRY_ATTEMPTS} attempts. Model: ${model}. Retry later or switch models.`,
	);
}
