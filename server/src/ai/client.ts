import { OpenRouter as OpenRouterClient } from "@openrouter/sdk";
import type {
	IncompleteDetails,
	OpenResponsesResult,
} from "@openrouter/sdk/models";
import {
	ModelCallError,
	mapEmptyResponse,
	mapFailedResponse,
	mapThrownError,
} from "./errors.js";

/** Per-request HTTP timeout for OpenRouter calls. */
const REQUEST_TIMEOUT_SECONDS = 30;

/** Status codes the SDK should retry (408/429 plus any 5xx). */
const RETRY_CODES = ["408", "429", "5XX"];

/** Default OpenRouter model slug. Swap here (or set OPENROUTER_MODEL) to change the model. */
export const DEFAULT_MODEL = "openai/gpt-oss-20b";

/** Default invite-copy system prompt when the caller does not pass one. */
export const DEFAULT_SYSTEM_PROMPT =
	"You have to assist the user in creating an event invite message. Below are the details of the event:";

/** Pick the model slug: per-call argument, then OPENROUTER_MODEL, then DEFAULT_MODEL. */
export function getModel(requested?: string): string {
	return requested ?? process.env.OPENROUTER_MODEL ?? DEFAULT_MODEL;
}

/** Pick the system prompt: per-call argument, then DEFAULT_SYSTEM_PROMPT. */
export function getSystemPrompt(requested?: string): string {
	return requested ?? DEFAULT_SYSTEM_PROMPT;
}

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
			"authentication",
			"OPENROUTER_API_KEY is not set on the server. Add a key from https://openrouter.ai/keys to the environment and restart the server.",
		);
	}

	client = new OpenRouterClient({
		apiKey,
		httpReferer: process.env.OPENROUTER_HTTP_REFERER,
		appTitle: process.env.OPENROUTER_APP_TITLE ?? "Event Planner",
		timeoutMs: REQUEST_TIMEOUT_SECONDS * 1000,
		retryConfig: {
			strategy: "backoff",
			retryConnectionErrors: true,
			backoff: {
				initialInterval: 500,
				maxInterval: 1000,
				exponent: 1.5,
				maxElapsedTime: 3000,
			},
		},
	});
	return client;
}

function getTextfromResponse(
	response: OpenResponsesResult,
): string | undefined {
	if (
		typeof response.outputText === "string" &&
		response.outputText.length > 0
	) {
		return response.outputText;
	}

	const parts: string[] = [];
	for (const item of response.output) {
		if (item.type !== "message") continue;
		for (const part of item.content) {
			if (part.type === "output_text" && part.text.length > 0) {
				parts.push(part.text);
			}
		}
	}
	return parts.length > 0 ? parts.join("") : undefined;
}

export type ModelRequest = {
	/** User message sent as `input`. */
	userInput: string;
	modelName?: string;
	/** Sent as Responses `instructions`. Omit to use DEFAULT_SYSTEM_PROMPT. */
	systemPrompt?: string;
};

export type ModelResponse = {
	modelOutput: string;
	incompleteDetails: IncompleteDetails | null;
};

/**
 * Sends the user message and system prompt to OpenRouter and returns the reply.
 * The system prompt is sent as Responses `instructions`.
 * Transient HTTP failures use the SDK's backoff retry (including Retry-After).
 */
export async function getModelResponse({
	userInput,
	modelName: requestedModel,
	systemPrompt: requestedSystemPrompt,
}: ModelRequest): Promise<ModelResponse> {
	const openRouter = getOpenRouterClient();
	const primaryModel = getModel(requestedModel);
	const models = [
		primaryModel,
		"z-ai/glm-5.3:free",
		"meta-llama/llama-3.1-8b-instruct",
	];
	const instructions = getSystemPrompt(requestedSystemPrompt);

	try {
		const response: OpenResponsesResult = await openRouter.responses.send(
			{
				responsesRequest: {
					models,
					input: userInput,
					instructions,
				},
			},
			{ retryCodes: RETRY_CODES },
		);

		if (response.status !== "completed") {
			throw mapFailedResponse(response);
		}

		const text = getTextfromResponse(response);
		if (!text) {
			throw mapEmptyResponse(response.model ?? primaryModel);
		}

		return {
			modelOutput: text,
			incompleteDetails: response.incompleteDetails ?? null,
		};
	} catch (error) {
		throw mapThrownError(error, primaryModel);
	}
}
