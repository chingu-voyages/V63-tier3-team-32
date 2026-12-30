/** Local display for email_promotion.sent_date (ISO from API). */
export function formatSentStamp(timestamp: string): string {
	const sentDate = new Date(timestamp);
	if (Number.isNaN(sentDate.getTime())) return timestamp;
	return new Intl.DateTimeFormat("en-GB", {
		dateStyle: "medium",
		timeStyle: "short",
	}).format(sentDate);
}
