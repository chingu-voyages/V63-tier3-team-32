/** Saved preference fields for the promo brief. */
export type EventPromotionPreferenceForm = {
	promoDate: string;
	audience: string;
	purpose: string;
	tone: string;
	callToAction: string;
};

/** Read-only event details shown beside the preference form. */
export type EventInformation = {
	name: string;
	date: string;
	time: string;
	startsAt: string | null;
	endsAt: string | null;
	endTime: string;
	location: string;
	registrationLink: string | null;
};

export type PromoDraft = {
	emailSubject: string;
	emailBody: string;
	socialCaption: string;
};

/** Remaining AI revisions the organiser still has after generate (starts at 3). */
export type RevisionsRemaining = 0 | 1 | 2 | 3;

export const MAX_REVISIONS: RevisionsRemaining = 3;

/**
 * JSON body for POST /api/events/:eventId/promotions when revising a draft.
 * Initial generation sends `{}` on the same endpoint.
 */
export type RevisionRequest = {
	draft: PromoDraft;
	revisionInstruction: string;
	revisionsRemaining: RevisionsRemaining;
};

// UI presets for the promo brief form. API fields stay free-text strings.
export const PROMO_TONES = [
	"Friendly & Energetic",
	"Professional & Polite",
	"Informative & Approachable",
	"Warm & Inviting",
] as const;

export const PROMO_AUDIENCES = [
	"Working Professionals",
	"Students & Academicians",
	"Entrepreneurs & Business Leaders",
	"Arts, Music & Entertainment Enthusiasts",
	"Lifestyle & Hobby Enthusiasts",
	"General Public & Communities",
] as const;

export const PROMO_PURPOSES = [
	"Upcoming Event Announcement",
	"Event Updates & Announcements",
	"Special Offers & Promotions",
	"Post-Event Follow-Up",
] as const;

export const DEFAULT_AUDIENCE = "General Public & Communities";
export const DEFAULT_PURPOSE = "Upcoming Event Announcement";
export const DEFAULT_TONE = "Friendly & Energetic";

export const OTHER_OPTION = "Other";
