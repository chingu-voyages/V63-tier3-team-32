import { OpenRouterError } from "@openrouter/sdk/models/errors";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_MODEL } from "./models.js";

const sendResponse = vi.fn();

vi.mock("@openrouter/sdk", () => ({
	// Must be a function (not an arrow) so `new OpenRouter()` works.
	OpenRouter: vi.fn(function OpenRouter() {
		return { responses: { send: sendResponse } };
	}),
}));

import { OpenRouter } from "@openrouter/sdk";
import { getModelResponse, resetOpenRouterClient } from "./client.js";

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

describe("getModelResponse", () => {
	beforeEach(() => {
		vi.useFakeTimers();
		resetOpenRouterClient();
		sendResponse.mockReset();
		vi.mocked(OpenRouter).mockClear();
		vi.stubEnv("OPENROUTER_API_KEY", "test-key");
		delete process.env.OPENROUTER_MODEL;
	});

	afterEach(() => {
		vi.useRealTimers();
		vi.unstubAllEnvs();
		resetOpenRouterClient();
	});

	it("returns assistant text and sends the default model", async () => {
		sendResponse.mockResolvedValueOnce(
			completedResponse("hello from the model"),
		);

		const text = await getModelResponse({ userInput: "Say hello" });

		expect(text).toBe("hello from the model");
		expect(sendResponse).toHaveBeenCalledWith({
			responsesRequest: {
				model: DEFAULT_MODEL,
				input: "Say hello",
				stream: false,
			},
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
					content: [{ type: "output_text" as const, text: "ok" }],
				},
			],
			model: DEFAULT_MODEL,
		});

		const text = await getModelResponse({
			userInput: "Reply with exactly: ok",
		});

		expect(text).toBe("ok");
		expect(sendResponse).toHaveBeenCalledTimes(1);
	});

	it("lets a model argument override the default", async () => {
		sendResponse.mockResolvedValueOnce(completedResponse("ok"));

		const text = await getModelResponse({
			userInput: "ping",
			modelName: "anthropic/claude-sonnet-4",
		});

		expect(text).toBe("ok");
		expect(sendResponse).toHaveBeenCalledWith({
			responsesRequest: {
				model: "anthropic/claude-sonnet-4",
				input: "ping",
				stream: false,
			},
		});
	});

	it("retries a 429 and returns the next success", async () => {
		sendResponse
			.mockRejectedValueOnce(openRouterHttpError(429, "rate limited"))
			.mockResolvedValueOnce(completedResponse("recovered"));

		const request = getModelResponse({ userInput: "retry me" });
		await vi.advanceTimersByTimeAsync(0);
		expect(sendResponse).toHaveBeenCalledTimes(1);

		await vi.advanceTimersByTimeAsync(249);
		expect(sendResponse).toHaveBeenCalledTimes(1);

		await vi.advanceTimersByTimeAsync(1);
		const text = await request;

		expect(text).toBe("recovered");
		expect(sendResponse).toHaveBeenCalledTimes(2);
	});

	it("throws immediately on 401 without retrying", async () => {
		sendResponse.mockRejectedValueOnce(openRouterHttpError(401, "bad key"));

		await expect(getModelResponse({ userInput: "nope" })).rejects.toMatchObject(
			{
				name: "ModelCallError",
				code: "invalid_credentials",
				message: expect.stringMatching(/HTTP 401.*bad key/s),
			},
		);
		expect(sendResponse).toHaveBeenCalledTimes(1);
	});

	it("throws unavailable after three 503s", async () => {
		sendResponse
			.mockRejectedValueOnce(openRouterHttpError(503, "down"))
			.mockRejectedValueOnce(openRouterHttpError(503, "down"))
			.mockRejectedValueOnce(openRouterHttpError(503, "down"));

		const request = getModelResponse({ userInput: "keep failing" });
		const assertion = expect(request).rejects.toMatchObject({
			name: "ModelCallError",
			code: "unavailable",
			message: expect.stringMatching(/No available model provider.*HTTP 503/s),
		});

		await vi.advanceTimersByTimeAsync(0);
		expect(sendResponse).toHaveBeenCalledTimes(1);

		await vi.advanceTimersByTimeAsync(249);
		expect(sendResponse).toHaveBeenCalledTimes(1);
		await vi.advanceTimersByTimeAsync(1);
		expect(sendResponse).toHaveBeenCalledTimes(2);

		await vi.advanceTimersByTimeAsync(499);
		expect(sendResponse).toHaveBeenCalledTimes(2);
		await vi.advanceTimersByTimeAsync(1);
		await assertion;
		expect(sendResponse).toHaveBeenCalledTimes(3);
	});

	it("throws invalid_credentials without calling the SDK when the key is unset", async () => {
		vi.unstubAllEnvs();
		delete process.env.OPENROUTER_API_KEY;
		resetOpenRouterClient();

		await expect(
			getModelResponse({ userInput: "needs a key" }),
		).rejects.toMatchObject({
			name: "ModelCallError",
			code: "invalid_credentials",
			message: expect.stringContaining("OPENROUTER_API_KEY is not set"),
		});
		expect(sendResponse).not.toHaveBeenCalled();
		expect(OpenRouter).not.toHaveBeenCalled();
	});

	it("maps a failed response with errorType authentication to invalid_credentials", async () => {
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
			code: "invalid_credentials",
			message: expect.stringContaining("Invalid credentials"),
		});
		expect(sendResponse).toHaveBeenCalledTimes(1);
	});

	it("maps a failed response with error.code rate_limit_exceeded", async () => {
		sendResponse.mockResolvedValueOnce({
			status: "failed",
			error: {
				code: "rate_limit_exceeded",
				message: "Too many requests",
			},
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

	it("throws unavailable when a non-completed response has no error code", async () => {
		sendResponse.mockResolvedValueOnce({
			status: "incomplete",
			error: null,
			output: [],
		});

		await expect(
			getModelResponse({ userInput: "no signal" }),
		).rejects.toMatchObject({
			name: "ModelCallError",
			code: "unavailable",
			message: expect.stringContaining("incomplete"),
		});
		expect(sendResponse).toHaveBeenCalledTimes(1);
	});

	it("maps HTTP 404 to not_found", async () => {
		sendResponse.mockRejectedValueOnce(openRouterHttpError(404, "missing"));

		await expect(getModelResponse({ userInput: "gone" })).rejects.toMatchObject(
			{
				name: "ModelCallError",
				code: "not_found",
				message: expect.stringMatching(/HTTP 404.*openrouter.ai\/models/s),
			},
		);
		expect(sendResponse).toHaveBeenCalledTimes(1);
	});
});
