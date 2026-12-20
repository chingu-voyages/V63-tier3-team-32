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

const requiredText = (max: number) => z.string().trim().min(1).max(max);

export const CreatePromoBriefSchema = z.strictObject({
	promoDate: z.iso.date(),
	audience: requiredText(200).default("General Public & Communities"),
	purpose: requiredText(2000).default("Upcoming Event Announcement"),
	tone: requiredText(200).default("Friendly & Energetic"),
	callToAction: requiredText(200),
});

export type CreatePromoBrief = z.infer<typeof CreatePromoBriefSchema>;
