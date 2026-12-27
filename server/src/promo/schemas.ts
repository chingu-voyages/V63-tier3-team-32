import { hasNullChar, INVALID_CHARACTER } from "@event-planner/event-rules";
import { z } from "zod";

export const PROMO_TONES = [
	"Friendly & Energetic",
	"Professional & Polite",
	"Informative & Approachable",
	"Warm & Inviting",
] as const;

export const ToneEnum = z.enum(PROMO_TONES);

export const PROMO_AUDIENCES = [
	"Working Professionals",
	"Students & Academicians",
	"Entrepreneurs & Business Leaders",
	"Arts, Music & Entertainment Enthusiasts",
	"Lifestyle & Hobby Enthusiasts",
	"General Public & Communities",
] as const;

export const AudienceEnum = z.enum(PROMO_AUDIENCES);

export const PROMO_PURPOSES = [
	"Upcoming Event Announcement",
	"Event Updates & Announcements",
	"Special Offers & Promotions",
	"Post-Event Follow-Up",
] as const;

export const PurposeEnum = z.enum(PROMO_PURPOSES);

const noNullChar = (value: string) => !hasNullChar(value);
const requiredText = (max: number) =>
	z.string().trim().min(1).max(max).refine(noNullChar, INVALID_CHARACTER);

export const CreatePromoBriefSchema = z.strictObject({
	promoDate: z.iso.date(),
	audience: requiredText(200).default("General Public & Communities"),
	purpose: requiredText(2000).default("Upcoming Event Announcement"),
	tone: requiredText(200).default("Friendly & Energetic"),
	callToAction: requiredText(200),
});

export type CreatePromoBrief = z.infer<typeof CreatePromoBriefSchema>;

const draftText = z
	.string()
	.trim()
	.min(1)
	.refine(noNullChar, INVALID_CHARACTER);

export const PromoDraftOutputSchema = z.object({
	emailSubject: draftText,
	emailBody: draftText,
	socialCaption: draftText,
});

export type PromoDraftOutput = z.infer<typeof PromoDraftOutputSchema>;

export const RevisePromoDraftRequestSchema = z.strictObject({
	draft: PromoDraftOutputSchema,
	revisionInstruction: requiredText(500),
	revisionsRemaining: z.union([
		z.literal(0),
		z.literal(1),
		z.literal(2),
		z.literal(3),
	]),
});

export type RevisePromoDraftRequest = z.infer<
	typeof RevisePromoDraftRequestSchema
>;

/** Empty body for initial draft generation on POST /promotions. */
export const GeneratePromoDraftRequestSchema = z.strictObject({});

/**
 * POST /api/events/:eventId/promotions accepts either:
 * - `{}` for initial generation, or
 * - a revision request with draft + instruction + remaining count.
 */
export const PostPromoDraftRequestSchema = z.union([
	RevisePromoDraftRequestSchema,
	GeneratePromoDraftRequestSchema,
]);

export type PostPromoDraftRequest = z.infer<typeof PostPromoDraftRequestSchema>;

// Used when generation runs without a saved brief. promoDate is set in mapping.
export const DEFAULT_PROMO_PREFERENCES = {
	audience: "General Public & Communities",
	purpose: "Upcoming Event Announcement",
	tone: "Friendly & Energetic",
	callToAction: "Register for this event",
} as const;
