/** Default OpenRouter model slug. Swap here (or set OPENROUTER_MODEL) to change the model. */
export const DEFAULT_MODEL = "liquid/lfm-3-1.7b:free";

/** Pick the model slug: per-call argument, then OPENROUTER_MODEL, then DEFAULT_MODEL. */
export function getModel(requested?: string): string {
	return requested ?? process.env.OPENROUTER_MODEL ?? DEFAULT_MODEL;
}
