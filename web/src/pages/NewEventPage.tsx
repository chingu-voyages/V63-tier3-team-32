import { Constants } from "@event-planner/db-types";
import { type FormEvent, type ReactNode, useState } from "react";
import { Link, useNavigate } from "react-router";
import { client } from "../api";
import { getOrganizerAuthHeaders } from "../auth";
import { zonedToIso } from "../lib/zonedTime";

const { event_category, event_format } = Constants.public.Enums;

const label = (value: string) => {
	const spaced = value.replace(/_/g, " ");
	return spaced.charAt(0).toUpperCase() + spaced.slice(1);
};

const browserZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
const ZONES = [
	...new Set([browserZone, ...Intl.supportedValuesOf("timeZone")]),
];

const inputClass =
	"w-full rounded border border-line bg-surface px-3 py-1.5 text-fg";

function Field({
	name,
	text,
	error,
	children,
}: {
	name: string;
	text: string;
	error?: string;
	children: ReactNode;
}) {
	return (
		<div className="grid gap-1">
			<label htmlFor={name}>{text}</label>
			{children}
			{error && (
				<span role="alert" id={`${name}-error`}>
					{error}
				</span>
			)}
		</div>
	);
}

export function NewEventPage() {
	const navigate = useNavigate();
	const [errors, setErrors] = useState<Record<string, string>>({});
	const [formError, setFormError] = useState<string>();
	const [saving, setSaving] = useState(false);
	const [timezone, setTimezone] = useState(browserZone);

	async function submit(e: FormEvent<HTMLFormElement>) {
		e.preventDefault();
		const form = new FormData(e.currentTarget);
		const text = (key: string) => String(form.get(key) ?? "").trim();
		const instant = (key: string) =>
			text(`${key}Date`) && text(`${key}Time`)
				? zonedToIso(text(`${key}Date`), text(`${key}Time`), timezone)
				: undefined;

		const startsAt = instant("start");
		if (!startsAt) {
			setErrors({ startsAt: "Enter a start date and time" });
			return;
		}
		const registrationLink = text("registrationLink");
		if (!registrationLink) {
			setErrors({ registrationLink: "Required" });
			return;
		}
		const endsAt = instant("end");
		if (!endsAt) {
			setErrors({ endsAt: "Enter an end date and time" });
			return;
		}
		const ticketPrice = text("ticketPrice");

		setSaving(true);
		setFormError(undefined);
		setErrors({});
		try {
			const res = await client.api.events.$post(
				{
					json: {
						name: text("name"),
						startsAt,
						endsAt,
						timezone,
						location: text("location"),
						description: text("description") || undefined,
						category: text("category") as (typeof event_category)[number],
						format: text("format") as (typeof event_format)[number],
						targetAttendance: Number(text("targetAttendance")),
						ticketPrice: ticketPrice ? Number(ticketPrice) : undefined,
						registrationLink,
					},
				},
				{ headers: await getOrganizerAuthHeaders() },
			);
			if (!res.ok) {
				const body = (await res.json().catch(() => ({}))) as {
					error?: { message?: string; fields?: Record<string, string> };
				};
				setErrors(body.error?.fields ?? {});
				setFormError(body.error?.message ?? "Something went wrong");
				return;
			}
			const created = (await res.json()) as { id: string };
			navigate(`/events/${created.id}`);
		} finally {
			setSaving(false);
		}
	}

	return (
		<section>
			<h1>New event</h1>
			<form
				onSubmit={submit}
				className="grid max-w-3xl gap-4 rounded border border-line bg-surface p-4 sm:grid-cols-2"
			>
				<div className="sm:col-span-2">
					<Field name="name" text="Name *" error={errors.name}>
						<input
							id="name"
							name="name"
							required
							maxLength={200}
							placeholder="Community Tech Meetup"
							className={inputClass}
						/>
					</Field>
				</div>

				<Field name="startDate" text="Start date *" error={errors.startsAt}>
					<input
						id="startDate"
						name="startDate"
						type="date"
						required
						className={inputClass}
					/>
				</Field>
				<Field name="startTime" text="Start time *">
					<input
						id="startTime"
						name="startTime"
						type="time"
						required
						className={inputClass}
					/>
				</Field>
				<Field name="endDate" text="End date *" error={errors.endsAt}>
					<input
						id="endDate"
						name="endDate"
						type="date"
						required
						className={inputClass}
					/>
				</Field>
				<Field name="endTime" text="End time *">
					<input
						id="endTime"
						name="endTime"
						type="time"
						required
						className={inputClass}
					/>
				</Field>
				<Field name="timezone" text="Timezone *" error={errors.timezone}>
					<select
						id="timezone"
						value={timezone}
						onChange={(e) => setTimezone(e.target.value)}
						className={inputClass}
					>
						{ZONES.map((zone) => (
							<option key={zone} value={zone}>
								{zone}
							</option>
						))}
					</select>
				</Field>
				<Field name="location" text="Location *" error={errors.location}>
					<input
						id="location"
						name="location"
						required
						maxLength={200}
						placeholder="Address or meeting link"
						className={inputClass}
					/>
				</Field>

				<Field name="format" text="Format" error={errors.format}>
					<select
						id="format"
						name="format"
						defaultValue="in_person"
						className={inputClass}
					>
						{event_format.map((value) => (
							<option key={value} value={value}>
								{label(value)}
							</option>
						))}
					</select>
				</Field>
				<Field name="category" text="Category" error={errors.category}>
					<select
						id="category"
						name="category"
						defaultValue="others"
						className={inputClass}
					>
						{event_category.map((value) => (
							<option key={value} value={value}>
								{label(value)}
							</option>
						))}
					</select>
				</Field>
				<Field
					name="targetAttendance"
					text="Expected attendance *"
					error={errors.targetAttendance}
				>
					<input
						id="targetAttendance"
						name="targetAttendance"
						type="number"
						min="0"
						step="1"
						required
						placeholder="60"
						className={inputClass}
					/>
				</Field>
				<Field
					name="ticketPrice"
					text="Ticket price"
					error={errors.ticketPrice}
				>
					<input
						id="ticketPrice"
						name="ticketPrice"
						type="number"
						min="0"
						step="0.01"
						placeholder="0.00"
						className={inputClass}
					/>
				</Field>
				<div className="sm:col-span-2">
					<Field
						name="registrationLink"
						text="Registration link *"
						error={errors.registrationLink}
					>
						<input
							id="registrationLink"
							name="registrationLink"
							type="url"
							required
							placeholder="https://example.com/register"
							className={inputClass}
						/>
					</Field>
				</div>
				<div className="sm:col-span-2">
					<Field
						name="description"
						text="Description"
						error={errors.description}
					>
						<textarea
							id="description"
							name="description"
							rows={4}
							maxLength={2000}
							placeholder="What the event covers"
							className={inputClass}
						/>
					</Field>
				</div>

				{formError && (
					<p role="alert" className="m-0 sm:col-span-2">
						{formError}
					</p>
				)}
				<div className="flex gap-2 sm:col-span-2">
					<button
						type="submit"
						disabled={saving}
						className="rounded bg-primary px-4 py-1.5 font-semibold text-primary-fg hover:opacity-90 disabled:opacity-50"
					>
						Save
					</button>
					<Link
						to="/events"
						className="rounded border border-line px-4 py-1.5 text-fg no-underline"
					>
						Cancel
					</Link>
				</div>
			</form>
		</section>
	);
}
