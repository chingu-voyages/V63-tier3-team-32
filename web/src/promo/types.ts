import { Constants } from "@event-planner/db-types";
import type { InferRequestType, InferResponseType } from "hono/client";
import type { client } from "../api";

type EventsApi = (typeof client)["api"]["events"];
type PromotionsApi = EventsApi[":eventId"]["promotions"];

export const PROMO_AUDIENCES = Constants.public.Enums.audience;

export type Audience = (typeof PROMO_AUDIENCES)[number];

export type EventRecord = InferResponseType<EventsApi[":id"]["$get"], 200>;

type PromoBrief = InferResponseType<
	EventsApi[":eventId"]["promo-brief"]["$get"],
	200
>;

/** Saved preference fields for the promo brief. */
export type EventPromotionPreferenceForm = Pick<
	PromoBrief,
	"promoDate" | "audience" | "purpose" | "tone" | "callToAction"
>;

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

export type PromoDraft = InferResponseType<PromotionsApi["$post"], 200>;

/** JSON body for POST /api/events/:eventId/promotions/:promotionId/revisions. */
export type RevisionRequest = InferRequestType<
	PromotionsApi[":promotionId"]["revisions"]["$post"]
>["json"];

/** Remaining AI revisions the organiser still has after generate (starts at 3). */
export type RevisionsRemaining = RevisionRequest["revisionsRemaining"];

export const MAX_REVISIONS = 3 satisfies RevisionsRemaining;

// Audience is the shared enum. Purpose and tone stay copy fields with UI presets.
export const PROMO_TONES = [
	"Friendly & Energetic",
	"Professional & Polite",
	"Informative & Approachable",
	"Warm & Inviting",
] as const;

export const PROMO_PURPOSES = [
	"Upcoming Event Announcement",
	"Event Updates & Announcements",
	"Special Offers & Promotions",
	"Post-Event Follow-Up",
] as const;

export const DEFAULT_AUDIENCE =
	"General Public & Communities" satisfies Audience;
export const DEFAULT_PURPOSE =
	"Upcoming Event Announcement" satisfies (typeof PROMO_PURPOSES)[number];
export const DEFAULT_TONE =
	"Friendly & Energetic" satisfies (typeof PROMO_TONES)[number];

export const OTHER_OPTION = "Other";
