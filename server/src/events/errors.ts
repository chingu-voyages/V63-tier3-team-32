export class EventNotFoundError extends Error {
	readonly eventId: string;

	constructor(eventId: string) {
		super(`Event not found: ${eventId}`);
		this.name = "EventNotFoundError";
		this.eventId = eventId;
	}
}
