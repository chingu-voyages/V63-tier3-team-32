import type { InferResponseType } from "hono/client";
import type { FormEvent } from "react";
import { useState } from "react";
import { client } from "../api";
import { getOrganizerAuthHeaders } from "../auth";

type EventApi = (typeof client)["api"]["events"][":id"];

type EventRecord = InferResponseType<EventApi["complete"]["$post"], 200>;

type CompleteEventContainerProps = Readonly<{
	eventId: string;
	event: Readonly<
		Pick<EventRecord, "status" | "startsAt" | "endsAt" | "revenue">
	>;
	onChanged: (event: EventRecord) => void;
}>;

const UNEXPECTED_ERROR = "Something went wrong";

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === "object" && value !== null;
}

async function readErrorMessage(response: Response) {
	const body: unknown = await response.json().catch(() => null);
	if (!isRecord(body) || !isRecord(body.error)) return UNEXPECTED_ERROR;
	const { fields, message } = body.error;
	if (isRecord(fields) && typeof fields.revenue === "string") {
		return fields.revenue;
	}
	return typeof message === "string" ? message : UNEXPECTED_ERROR;
}

function formatRevenue(revenue: number) {
	return revenue.toFixed(2);
}

export function CompleteEventContainer({
	eventId,
	event,
	onChanged,
}: CompleteEventContainerProps) {
	const [isOpen, setIsOpen] = useState(false);
	const [revenue, setRevenue] = useState("");
	const [isSaving, setIsSaving] = useState(false);
	const [error, setError] = useState<string | null>(null);

	if (event.status === "draft") return null;

	const isCompleted = event.status === "completed";
	const end = event.endsAt ?? event.startsAt;
	const hasEnded = end !== null && Date.parse(end) <= Date.now();

	function handleOpen() {
		setRevenue(
			isCompleted && event.revenue !== null ? formatRevenue(event.revenue) : "",
		);
		setError(null);
		setIsOpen(true);
	}

	function handleCancel() {
		setIsOpen(false);
	}

	async function handleSubmit(formEvent: FormEvent) {
		formEvent.preventDefault();
		setIsSaving(true);
		setError(null);
		try {
			const json = { revenue: Number(revenue) };
			const param = { id: eventId };
			const headers = await getOrganizerAuthHeaders();
			const response = isCompleted
				? await client.api.events[":id"].$patch({ param, json }, { headers })
				: await client.api.events[":id"].complete.$post(
						{ param, json },
						{ headers },
					);
			if (!response.ok) {
				setError(await readErrorMessage(response));
				return;
			}
			setIsOpen(false);
			onChanged(await response.json());
		} finally {
			setIsSaving(false);
		}
	}

	return (
		<div className="my-4">
			{isCompleted ? (
				<p className="m-0">
					<strong>Completed.</strong> Revenue:{" "}
					{event.revenue === null
						? "not entered"
						: formatRevenue(event.revenue)}{" "}
					{!isOpen && (
						<button
							type="button"
							onClick={handleOpen}
							className="ml-2 rounded border border-line px-3 py-1"
						>
							Correct revenue
						</button>
					)}
				</p>
			) : (
				!isOpen && (
					<button
						type="button"
						disabled={!hasEnded}
						title={hasEnded ? undefined : "Available after the event ends"}
						onClick={handleOpen}
						className="rounded bg-primary px-4 py-1.5 font-semibold text-primary-fg hover:opacity-90 disabled:opacity-50"
					>
						Complete event
					</button>
				)
			)}
			{isOpen && (
				<form
					onSubmit={handleSubmit}
					className="mt-2 grid max-w-sm gap-3 rounded border border-line bg-surface p-4"
				>
					<label className="grid gap-1">
						<span>Revenue *</span>
						<input
							type="number"
							min="0"
							step="0.01"
							required
							value={revenue}
							onChange={(changeEvent) => setRevenue(changeEvent.target.value)}
							className="w-full rounded border border-line bg-surface px-3 py-1.5 text-fg"
						/>
					</label>
					{!isCompleted && (
						<p className="m-0 text-muted">
							This locks the attendee list. Use 0 if there was no revenue.
						</p>
					)}
					{error && (
						<p role="alert" className="m-0">
							{error}
						</p>
					)}
					<div className="flex gap-2">
						<button
							type="submit"
							disabled={isSaving}
							className="rounded bg-primary px-4 py-1.5 font-semibold text-primary-fg hover:opacity-90 disabled:opacity-50"
						>
							{isCompleted ? "Save revenue" : "Complete event"}
						</button>
						<button
							type="button"
							onClick={handleCancel}
							className="rounded border border-line px-4 py-1.5"
						>
							Cancel
						</button>
					</div>
				</form>
			)}
		</div>
	);
}
