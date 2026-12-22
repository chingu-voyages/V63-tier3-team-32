import { Constants } from "@event-planner/db-types";
import {
	hasLetter,
	INVALID_REGISTRATION_LINK,
	isRegistrationLink,
	MIN_ATTENDANCE,
	NAME_NEEDS_LETTER,
	timeErrors,
	todayInTimeZone,
	venueError,
} from "@event-planner/event-rules";
import { type FormEvent, type ReactNode, useState } from "react";
import { Link } from "react-router";
import { isoToZonedParts, zonedToIso } from "../lib/zonedTime";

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

export type EventFormValues = {
	name: string;
	startsAt: string | null;
	endsAt: string | null;
	timezone: string;
	location: string;
	description: string | null;
	category: (typeof event_category)[number];
	format: (typeof event_format)[number];
	targetAttendance: number;
	ticketPrice: number | null;
	registrationLink: string | null;
	status: "draft" | "upcoming" | "completed";
};

export type EventFormPayload = {
	name: string;
	startsAt?: string;
	endsAt?: string | null;
	timezone: string;
	location: string;
	description?: string | null;
	category: (typeof event_category)[number];
	format: (typeof event_format)[number];
	targetAttendance: number;
	ticketPrice?: number;
	registrationLink: string;
};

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

type Props = {
	initialValues?: EventFormValues;
	onSubmit: (data: EventFormPayload) => void | Promise<void>;
	saving: boolean;
	errors: Record<string, string>;
	formError?: string;
	submitLabel: string;
	cancelTo: string;
};

export function EventForm({
	initialValues,
	onSubmit,
	saving,
	errors: serverErrors,
	formError,
	submitLabel,
	cancelTo,
}: Props) {
	const editing = initialValues !== undefined;
	const requireTimes = !editing || initialValues.status !== "draft";
	const [errors, setErrors] = useState<Record<string, string>>({});
	const [timezone, setTimezone] = useState(
		initialValues?.timezone ?? browserZone,
	);
	const shown = Object.keys(errors).length > 0 ? errors : serverErrors;
	const today = todayInTimeZone(timezone);

	const start = initialValues?.startsAt
		? isoToZonedParts(initialValues.startsAt, initialValues.timezone)
		: undefined;
	const end = initialValues?.endsAt
		? isoToZonedParts(initialValues.endsAt, initialValues.timezone)
		: undefined;

	async function submit(e: FormEvent<HTMLFormElement>) {
		e.preventDefault();
		const form = new FormData(e.currentTarget);
		const text = (key: string) => String(form.get(key) ?? "").trim();
		const instant = (key: string) =>
			text(`${key}Date`) && text(`${key}Time`)
				? zonedToIso(text(`${key}Date`), text(`${key}Time`), timezone)
				: undefined;
		const partial = (key: string) =>
			Boolean(text(`${key}Date`) || text(`${key}Time`)) &&
			!(text(`${key}Date`) && text(`${key}Time`));

		const next: Record<string, string> = {};
		const name = text("name");
		if (!name) next.name = "Required";
		else if (!hasLetter(name)) next.name = NAME_NEEDS_LETTER;

		const startsAt = instant("start");
		if (!startsAt && (requireTimes || partial("start"))) {
			next.startsAt = "Enter a start date and time";
		}
		const endsAt = instant("end");
		if (!endsAt && (requireTimes || partial("end"))) {
			next.endsAt = "Enter an end date and time";
		}
		if (startsAt || endsAt) {
			Object.assign(next, timeErrors({ startsAt, endsAt, timezone }));
		}

		const location = text("location");
		const venue = venueError(text("format"), location);
		if (!location) next.location = "Required";
		else if (venue) next.location = venue;

		const targetAttendance = Number(text("targetAttendance"));
		if (
			!Number.isInteger(targetAttendance) ||
			targetAttendance < MIN_ATTENDANCE
		) {
			next.targetAttendance = `Must be at least ${MIN_ATTENDANCE}`;
		}

		const registrationLink = text("registrationLink");
		if (!registrationLink) next.registrationLink = "Required";
		else if (!isRegistrationLink(registrationLink)) {
			next.registrationLink = INVALID_REGISTRATION_LINK;
		}

		if (Object.keys(next).length > 0) {
			setErrors(next);
			return;
		}

		const ticketPrice = text("ticketPrice");
		const description = text("description");

		setErrors({});
		await onSubmit({
			name,
			...(startsAt ? { startsAt } : {}),
			endsAt: endsAt ?? (editing ? null : undefined),
			timezone,
			location,
			description: description || (editing ? null : undefined),
			category: text("category") as (typeof event_category)[number],
			format: text("format") as (typeof event_format)[number],
			targetAttendance,
			ticketPrice: ticketPrice ? Number(ticketPrice) : editing ? 0 : undefined,
			registrationLink,
		});
	}

	return (
		<form
			onSubmit={submit}
			className="grid max-w-3xl gap-4 rounded border border-line bg-surface p-4 sm:grid-cols-2"
			noValidate
		>
			<div className="sm:col-span-2">
				<Field name="name" text="Name *" error={shown.name}>
					<input
						id="name"
						name="name"
						required
						maxLength={200}
						placeholder="Community Tech Meetup"
						defaultValue={initialValues?.name}
						className={inputClass}
					/>
				</Field>
			</div>

			<Field
				name="startDate"
				text={requireTimes ? "Start date *" : "Start date"}
				error={shown.startsAt}
			>
				<input
					id="startDate"
					name="startDate"
					type="date"
					required={requireTimes}
					min={today}
					defaultValue={start?.date}
					className={inputClass}
				/>
			</Field>
			<Field
				name="startTime"
				text={requireTimes ? "Start time *" : "Start time"}
			>
				<input
					id="startTime"
					name="startTime"
					type="time"
					required={requireTimes}
					defaultValue={start?.time}
					className={inputClass}
				/>
			</Field>
			<Field
				name="endDate"
				text={requireTimes ? "End date *" : "End date"}
				error={shown.endsAt}
			>
				<input
					id="endDate"
					name="endDate"
					type="date"
					required={requireTimes}
					min={today}
					defaultValue={end?.date}
					className={inputClass}
				/>
			</Field>
			<Field name="endTime" text={requireTimes ? "End time *" : "End time"}>
				<input
					id="endTime"
					name="endTime"
					type="time"
					required={requireTimes}
					defaultValue={end?.time}
					className={inputClass}
				/>
			</Field>
			<Field name="timezone" text="Timezone *" error={shown.timezone}>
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
			<Field name="location" text="Location *" error={shown.location}>
				<input
					id="location"
					name="location"
					required
					maxLength={200}
					placeholder="Address or meeting link"
					defaultValue={initialValues?.location}
					className={inputClass}
				/>
			</Field>

			<Field name="format" text="Format" error={shown.format}>
				<select
					id="format"
					name="format"
					defaultValue={initialValues?.format ?? "in_person"}
					className={inputClass}
				>
					{event_format.map((value) => (
						<option key={value} value={value}>
							{label(value)}
						</option>
					))}
				</select>
			</Field>
			<Field name="category" text="Category" error={shown.category}>
				<select
					id="category"
					name="category"
					defaultValue={initialValues?.category ?? "others"}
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
				error={shown.targetAttendance}
			>
				<input
					id="targetAttendance"
					name="targetAttendance"
					type="number"
					min={MIN_ATTENDANCE}
					step="1"
					required
					placeholder="60"
					defaultValue={initialValues?.targetAttendance}
					className={inputClass}
				/>
			</Field>
			<Field name="ticketPrice" text="Ticket price" error={shown.ticketPrice}>
				<input
					id="ticketPrice"
					name="ticketPrice"
					type="number"
					min="0"
					step="0.01"
					placeholder="0.00"
					defaultValue={initialValues?.ticketPrice ?? undefined}
					className={inputClass}
				/>
			</Field>
			<div className="sm:col-span-2">
				<Field
					name="registrationLink"
					text="Registration link *"
					error={shown.registrationLink}
				>
					<input
						id="registrationLink"
						name="registrationLink"
						type="url"
						required
						placeholder="https://example.com/register"
						defaultValue={initialValues?.registrationLink ?? undefined}
						className={inputClass}
					/>
				</Field>
			</div>
			<div className="sm:col-span-2">
				<Field name="description" text="Description" error={shown.description}>
					<textarea
						id="description"
						name="description"
						rows={4}
						maxLength={2000}
						placeholder="What the event covers"
						defaultValue={initialValues?.description ?? undefined}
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
					{submitLabel}
				</button>
				<Link
					to={cancelTo}
					className="rounded border border-line px-4 py-1.5 text-fg no-underline"
				>
					Cancel
				</Link>
			</div>
		</form>
	);
}
