import type { Enums } from "@event-planner/db-types";

type RegistrationSource = Enums<"registration_source"> | "unknown";

export const REGISTRATION_SOURCE_LABELS = {
	email: "Email",
	social: "Social media",
	referral: "Referral",
	other: "Other",
	unknown: "Unknown",
} as const satisfies Record<RegistrationSource, string>;
