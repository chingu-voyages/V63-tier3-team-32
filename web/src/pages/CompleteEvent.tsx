import { type FormEvent, useState } from "react";
import { client } from "../api";

export type EventStatus = {
	status: "draft" | "upcoming" | "completed";
	startsAt: string | null;
	endsAt: string | null;
	revenue: number | null;
};

type Props = {
	eventId: string;
	event: EventStatus;
	onChanged: (event: unknown) => void;
};

type ApiFailure = {
	error?: { message?: string; fields?: Record<string, string> };
};

const money = (n: number) => n.toFixed(2);

export function CompleteEvent({ eventId, event, onChanged }: Props) {
	const [open, setOpen] = useState(false);
	const [revenue, setRevenue] = useState("");
	const [saving, setSaving] = useState(false);
	const [error, setError] = useState<string>();

	if (event.status === "draft") return null;

	const completed = event.status === "completed";
	const end = event.endsAt ?? event.startsAt;
	const ended = end !== null && Date.parse(end) <= Date.now();

	function show() {
		setRevenue(completed && event.revenue !== null ? money(event.revenue) : "");
		setError(undefined);
		setOpen(true);
	}

	async function submit(e: FormEvent) {
		e.preventDefault();
		setSaving(true);
		setError(undefined);
		try {
			const json = { revenue: Number(revenue) };
			const param = { id: eventId };
			const res = completed
				? await client.api.events[":id"].$patch({ param, json })
				: await client.api.events[":id"].complete.$post({ param, json });
			if (!res.ok) {
				const body = (await res.json().catch(() => ({}))) as ApiFailure;
				setError(
					body.error?.fields?.revenue ??
						body.error?.message ??
						"Something went wrong",
				);
				return;
			}
			setOpen(false);
			onChanged(await res.json());
		} finally {
			setSaving(false);
		}
	}

	return (
		<div className="my-4">
			{completed ? (
				<p className="m-0">
					<strong>Completed.</strong> Revenue:{" "}
					{event.revenue === null ? "not entered" : money(event.revenue)}{" "}
					{!open && (
						<button
							type="button"
							onClick={show}
							className="ml-2 rounded border border-line px-3 py-1"
						>
							Correct revenue
						</button>
					)}
				</p>
			) : (
				!open && (
					<button
						type="button"
						disabled={!ended}
						title={ended ? undefined : "Available after the event ends"}
						onClick={show}
						className="rounded bg-primary px-4 py-1.5 font-semibold text-primary-fg hover:opacity-90 disabled:opacity-50"
					>
						Complete event
					</button>
				)
			)}
			{open && (
				<form
					onSubmit={submit}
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
							onChange={(e) => setRevenue(e.target.value)}
							className="w-full rounded border border-line bg-surface px-3 py-1.5 text-fg"
						/>
					</label>
					{!completed && (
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
							disabled={saving}
							className="rounded bg-primary px-4 py-1.5 font-semibold text-primary-fg hover:opacity-90 disabled:opacity-50"
						>
							{completed ? "Save revenue" : "Complete event"}
						</button>
						<button
							type="button"
							onClick={() => setOpen(false)}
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
