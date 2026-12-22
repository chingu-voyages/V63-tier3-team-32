import type { OpenResponsesResult } from "@openrouter/sdk/models";
import {
	ConnectionError,
	OpenRouterError,
	RequestTimeoutError,
} from "@openrouter/sdk/models/errors";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_MODEL, DEFAULT_SYSTEM_PROMPT } from "./client.js";
import { ModelCallError, mapFailedResponse, mapThrownError } from "./errors.js";

const sendResponse = vi.fn();

vi.mock("@openrouter/sdk", () => ({
	// Must be a function (not an arrow) so `new OpenRouter()` works.
	OpenRouter: vi.fn(function OpenRouter() {
		return { responses: { send: sendResponse } };
	}),
}));

import { OpenRouter } from "@openrouter/sdk";
import { getModelResponse, resetOpenRouterClient } from "./client.js";

const RETRY_CODES = ["408", "429", "5XX"];

const FALLBACK_MODELS = [
	"z-ai/glm-5.3:free",
	"meta-llama/llama-3.1-8b-instruct",
] as const;

function expectedSend(
	input: string,
	instructions = DEFAULT_SYSTEM_PROMPT,
	primary = DEFAULT_MODEL,
) {
	return {
		responsesRequest: {
			models: [primary, ...FALLBACK_MODELS],
			input,
			instructions,
		},
	};
}

const expectedRetryConfig = {
	strategy: "backoff",
	retryConnectionErrors: true,
	backoff: {
		initialInterval: 500,
		maxInterval: 1000,
		exponent: 1.5,
		maxElapsedTime: 3000,
	},
};

function completedResponse(text: string, model = DEFAULT_MODEL) {
	return {
		status: "completed" as const,
		error: null,
		outputText: text,
		output: [
			{
				type: "message" as const,
				content: [{ type: "output_text" as const, text }],
			},
		],
		model,
	};
}

function openRouterHttpError(
	statusCode: number,
	message: string,
): OpenRouterError {
	return new OpenRouterError(message, {
		response: new Response(null, { status: statusCode }),
		request: new Request("https://openrouter.ai/api/v1/responses"),
		body: "",
	});
}

describe("ModelCallError", () => {
	it("stores name, code, and message when thrown", () => {
		const err = new ModelCallError(
			"authentication",
			"OPENROUTER_API_KEY is not set on the server.",
		);

		expect(err).toBeInstanceOf(Error);
		expect(err).toBeInstanceOf(ModelCallError);
		expect(err.name).toBe("ModelCallError");
		expect(err.code).toBe("authentication");
		expect(err.message).toBe("OPENROUTER_API_KEY is not set on the server.");
		expect(err.cause).toBeUndefined();
	});

	it("stores cause when the third argument is passed", () => {
		const original = new Error("fetch failed");
		const err = new ModelCallError("server", "Could not reach OpenRouter.", {
			cause: original,
		});

		expect(err.code).toBe("server");
		expect(err.cause).toBe(original);
	});
});

describe("mapFailedResponse", () => {
	it("maps errorType authentication to authentication, ignoring error.code", () => {
		const err = mapFailedResponse({
			status: "failed",
			errorType: "authentication",
			error: { code: "server_error", message: "Invalid credentials" },
			output: [],
		} as unknown as OpenResponsesResult);

		expect(err).toBeInstanceOf(ModelCallError);
		expect(err.code).toBe("authentication");
		expect(err.message).toContain("Invalid credentials");
	});

	it("maps errorType unprocessable to unprocessable", () => {
		const err = mapFailedResponse({
			status: "failed",
			errorType: "unprocessable",
			error: null,
			output: [],
		} as unknown as OpenResponsesResult);

		expect(err.code).toBe("unprocessable");
	});

	it("maps a non-main errorType (not_found) to server", () => {
		const err = mapFailedResponse({
			status: "failed",
			errorType: "not_found",
			error: null,
			output: [],
		} as unknown as OpenResponsesResult);

		expect(err.code).toBe("server");
	});

	it("maps a non-completed body with no errorType to server", () => {
		const err = mapFailedResponse({
			status: "incomplete",
			error: null,
			output: [],
		} as unknown as OpenResponsesResult);

		expect(err.code).toBe("server");
		expect(err.message).toContain("incomplete");
	});
});

describe("getModelResponse", () => {
	beforeEach(() => {
		resetOpenRouterClient();
		sendResponse.mockReset();
		vi.mocked(OpenRouter).mockClear();
		vi.stubEnv("OPENROUTER_API_KEY", "test-key");
		delete process.env.OPENROUTER_MODEL;
	});

	afterEach(() => {
		vi.unstubAllEnvs();
		resetOpenRouterClient();
	});

	it("returns assistant text and sends the default model and system prompt", async () => {
		sendResponse.mockResolvedValueOnce(
			completedResponse("hello from the model"),
		);

		const result = await getModelResponse({ userInput: "Say hello" });

		expect(result.modelOutput).toBe("hello from the model");
		expect(result.incompleteDetails).toBeNull();
		expect(OpenRouter).toHaveBeenCalledWith(
			expect.objectContaining({
				apiKey: "test-key",
				timeoutMs: 30_000,
				retryConfig: expectedRetryConfig,
			}),
		);
		expect(sendResponse).toHaveBeenCalledWith(expectedSend("Say hello"), {
			retryCodes: RETRY_CODES,
		});
	});

	it("reads message output_text when outputText is missing and reasoning precedes message", async () => {
		sendResponse.mockResolvedValueOnce({
			status: "completed" as const,
			error: null,
			output: [
				{ type: "reasoning" as const },
				{
					type: "message" as const,
					content: [
						{ type: "output_text" as const, text: "Hel" },
						{ type: "output_text" as const, text: "lo" },
					],
				},
			],
			model: DEFAULT_MODEL,
		});

		const result = await getModelResponse({
			userInput: "Reply with exactly: Hello",
		});

		expect(result.modelOutput).toBe("Hello");
		expect(result.incompleteDetails).toBeNull();
		expect(sendResponse).toHaveBeenCalledTimes(1);
	});

	it("lets a model argument override the default", async () => {
		sendResponse.mockResolvedValueOnce(completedResponse("ok"));

		const result = await getModelResponse({
			userInput: "ping",
			modelName: "anthropic/claude-sonnet-4",
		});

		expect(result.modelOutput).toBe("ok");
		expect(result.incompleteDetails).toBeNull();
		expect(sendResponse).toHaveBeenCalledWith(
			expectedSend("ping", DEFAULT_SYSTEM_PROMPT, "anthropic/claude-sonnet-4"),
			{ retryCodes: RETRY_CODES },
		);
	});

	it("lets a systemPrompt argument override the default", async () => {
		sendResponse.mockResolvedValueOnce(completedResponse("ok"));

		const result = await getModelResponse({
			userInput: "ping",
			systemPrompt: "Write a short social caption.",
		});

		expect(result.modelOutput).toBe("ok");
		expect(sendResponse).toHaveBeenCalledWith(
			expectedSend("ping", "Write a short social caption."),
			{ retryCodes: RETRY_CODES },
		);
	});

	it("maps HTTP 429 to rate_limit_exceeded", async () => {
		const httpError = openRouterHttpError(429, "rate limited");
		sendResponse.mockRejectedValueOnce(httpError);

		await expect(
			getModelResponse({ userInput: "retry me" }),
		).rejects.toMatchObject({
			name: "ModelCallError",
			code: "rate_limit_exceeded",
			cause: httpError,
		});
		expect(sendResponse).toHaveBeenCalledTimes(1);
	});

	it("maps HTTP 401 to authentication", async () => {
		const httpError = openRouterHttpError(401, "bad key");
		sendResponse.mockRejectedValueOnce(httpError);

		await expect(getModelResponse({ userInput: "nope" })).rejects.toMatchObject(
			{
				name: "ModelCallError",
				code: "authentication",
				cause: httpError,
			},
		);
		expect(sendResponse).toHaveBeenCalledTimes(1);
	});

	it("maps HTTP 503 to provider_unavailable", async () => {
		const httpError = openRouterHttpError(503, "down");
		sendResponse.mockRejectedValueOnce(httpError);

		await expect(
			getModelResponse({ userInput: "keep failing" }),
		).rejects.toMatchObject({
			name: "ModelCallError",
			code: "provider_unavailable",
			cause: httpError,
		});
		expect(sendResponse).toHaveBeenCalledTimes(1);
	});

	it("maps a ConnectionError to provider_unavailable", async () => {
		const networkError = new ConnectionError("dns failed");
		sendResponse.mockRejectedValueOnce(networkError);

		await expect(
			getModelResponse({ userInput: "offline" }),
		).rejects.toMatchObject({
			name: "ModelCallError",
			code: "provider_unavailable",
			cause: networkError,
		});
		expect(sendResponse).toHaveBeenCalledTimes(1);
	});

	it("maps a RequestTimeoutError to provider_unavailable", async () => {
		const timeout = new RequestTimeoutError("aborted");
		sendResponse.mockRejectedValueOnce(timeout);

		await expect(getModelResponse({ userInput: "slow" })).rejects.toMatchObject(
			{
				name: "ModelCallError",
				code: "provider_unavailable",
				cause: timeout,
			},
		);
		expect(sendResponse).toHaveBeenCalledTimes(1);
	});

	it("throws authentication without calling the SDK when the key is unset", async () => {
		vi.unstubAllEnvs();
		delete process.env.OPENROUTER_API_KEY;
		resetOpenRouterClient();

		await expect(
			getModelResponse({ userInput: "needs a key" }),
		).rejects.toMatchObject({
			name: "ModelCallError",
			code: "authentication",
			message: expect.stringContaining("OPENROUTER_API_KEY is not set"),
		});
		expect(sendResponse).not.toHaveBeenCalled();
		expect(OpenRouter).not.toHaveBeenCalled();
	});

	it("maps a failed response with errorType authentication to authentication, ignoring error.code", async () => {
		sendResponse.mockResolvedValueOnce({
			status: "failed",
			errorType: "authentication",
			error: { code: "server_error", message: "Invalid credentials" },
			output: [],
		});

		await expect(
			getModelResponse({ userInput: "auth fail" }),
		).rejects.toMatchObject({
			name: "ModelCallError",
			code: "authentication",
			message: expect.stringContaining("Invalid credentials"),
		});
		expect(sendResponse).toHaveBeenCalledTimes(1);
	});

	it("maps a failed response with errorType rate_limit_exceeded", async () => {
		sendResponse.mockResolvedValueOnce({
			status: "failed",
			errorType: "rate_limit_exceeded",
			// error.code is lossy; errorType must win over a misleading server_error.
			error: { code: "server_error", message: "Too many requests" },
			output: [],
		});

		await expect(
			getModelResponse({ userInput: "slow down" }),
		).rejects.toMatchObject({
			name: "ModelCallError",
			code: "rate_limit_exceeded",
			message: expect.stringContaining("Too many requests"),
		});
		expect(sendResponse).toHaveBeenCalledTimes(1);
	});

	it("throws empty_response when a completed body has no text", async () => {
		sendResponse.mockResolvedValueOnce({
			status: "completed" as const,
			error: null,
			outputText: "",
			output: [],
			model: DEFAULT_MODEL,
		});

		await expect(
			getModelResponse({ userInput: "say something" }),
		).rejects.toMatchObject({
			name: "ModelCallError",
			code: "empty_response",
			message: expect.stringContaining("no text"),
		});
		expect(sendResponse).toHaveBeenCalledTimes(1);
	});

	it("throws server when a non-completed response has no errorType", async () => {
		sendResponse.mockResolvedValueOnce({
			status: "incomplete",
			error: null,
			output: [],
		});

		await expect(
			getModelResponse({ userInput: "no signal" }),
		).rejects.toMatchObject({
			name: "ModelCallError",
			code: "server",
			message: expect.stringContaining("incomplete"),
		});
		expect(sendResponse).toHaveBeenCalledTimes(1);
	});

	it("maps HTTP 404 to server", async () => {
		const httpError = openRouterHttpError(404, "missing");
		sendResponse.mockRejectedValueOnce(httpError);

		await expect(getModelResponse({ userInput: "gone" })).rejects.toMatchObject(
			{
				name: "ModelCallError",
				code: "server",
				cause: httpError,
			},
		);
		expect(sendResponse).toHaveBeenCalledTimes(1);
	});
});

describe("mapThrownError", () => {
	it("returns an existing ModelCallError unchanged", () => {
		const original = new ModelCallError("empty_response", "no text");
		expect(mapThrownError(original)).toBe(original);
	});

	it("maps HTTP 402 to payment_required", () => {
		const httpError = openRouterHttpError(402, "need credits");
		const err = mapThrownError(httpError, DEFAULT_MODEL);
		expect(err.code).toBe("payment_required");
		expect(err.message).toContain("need credits");
		expect(err.cause).toBe(httpError);
	});
});
