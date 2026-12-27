import { Constants } from "@event-planner/db-types";
import {
	hasLetter,
	hasNullChar,
	INVALID_CHARACTER,
	INVALID_REGISTRATION_LINK,
	isRegistrationLink,
	MIN_ATTENDANCE,
	NAME_NEEDS_LETTER,
	timeErrors,
	todayInTimeZone,
	venueError,
} from "@event-planner/event-rules";
import { type FormEvent, type ReactNode, useRef, useState } from "react";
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

function hasAtMostTwoDecimals(value: number) {
	return Math.abs(value * 100 - Math.round(value * 100)) < 1e-6;
}

export type EventFormValues = {
	name: string;
	startsAt: string | null;
	endsAt: string | null;
	timezone: string;
	location: string | null;
	description: string | null;
	category: (typeof event_category)[number];
	format: (typeof event_format)[number];
	targetAttendance: number | null;
	ticketPrice: number | null;
	registrationLink: string | null;
	status: "draft" | "upcoming" | "completed";
};

export type EventFormPayload = {
	name: string;
	startsAt?: string | null;
	endsAt?: string | null;
	timezone: string;
	location?: string | null;
	description?: string | null;
	category: (typeof event_category)[number];
	format: (typeof event_format)[number];
	targetAttendance?: number | null;
	ticketPrice?: number;
	registrationLink?: string | null;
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
			<span
				className="mt-1 min-h-5 text-sm"
				{...(error ? { role: "alert", id: `${name}-error` } : {})}
			>
				{error ?? ""}
			</span>
		</div>
	);
}

type Props = {
	initialValues?: EventFormValues;
	onSubmit: (data: EventFormPayload) => void | Promise<void>;
	onPublish?: (data: EventFormPayload) => void | Promise<void>;
	saving: boolean;
	errors: Record<string, string>;
	formError?: string;
	submitLabel: string;
	cancelTo: string;
};

export function EventForm({
	initialValues,
	onSubmit,
	onPublish,
	saving,
	errors: serverErrors,
	formError,
	submitLabel,
	cancelTo,
}: Props) {
	const editing = initialValues !== undefined;
	const listed = editing && initialValues.status !== "draft";
	const formRef = useRef<HTMLFormElement>(null);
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

	async function save(form: HTMLFormElement, publishing: boolean) {
		const data = new FormData(form);
		const text = (key: string) => String(data.get(key) ?? "").trim();
		const instant = (key: string) =>
			text(`${key}Date`) && text(`${key}Time`)
				? zonedToIso(text(`${key}Date`), text(`${key}Time`), timezone)
				: undefined;
		const partial = (key: string) =>
			Boolean(text(`${key}Date`) || text(`${key}Time`)) &&
			!(text(`${key}Date`) && text(`${key}Time`));
		const requireListing = publishing || listed;

		const next: Record<string, string> = {};
		const name = text("name");
		if (!name) next.name = "Required";
		else if (hasNullChar(name)) next.name = INVALID_CHARACTER;
		else if (!hasLetter(name)) next.name = NAME_NEEDS_LETTER;

		const startsAt = instant("start");
		if (!startsAt && (requireListing || partial("start"))) {
			next.startsAt = "Enter a start date and time";
		}
		const endsAt = instant("end");
		if (!endsAt && (requireListing || partial("end"))) {
			next.endsAt = "Enter an end date and time";
		}
		if (startsAt || endsAt) {
			Object.assign(next, timeErrors({ startsAt, endsAt, timezone }));
		}

		const location = text("location");
		if (!location && requireListing) next.location = "Required";
		else if (location && hasNullChar(location))
			next.location = INVALID_CHARACTER;
		else if (location) {
			const venue = venueError(text("format"), location);
			if (venue) next.location = venue;
		}

		const attendanceText = text("targetAttendance");
		const targetAttendance = attendanceText
			? Number(attendanceText)
			: undefined;
		if (requireListing && targetAttendance === undefined) {
			next.targetAttendance = "Required";
		} else if (
			targetAttendance !== undefined &&
			(!Number.isInteger(targetAttendance) || targetAttendance < MIN_ATTENDANCE)
		) {
			next.targetAttendance = `Must be at least ${MIN_ATTENDANCE}`;
		}

		const registrationLink = text("registrationLink");
		if (!registrationLink && requireListing) next.registrationLink = "Required";
		else if (registrationLink && hasNullChar(registrationLink)) {
			next.registrationLink = INVALID_CHARACTER;
		} else if (registrationLink && !isRegistrationLink(registrationLink)) {
			next.registrationLink = INVALID_REGISTRATION_LINK;
		}

		const ticketPriceText = text("ticketPrice");
		const ticketPrice = ticketPriceText ? Number(ticketPriceText) : undefined;
		if (ticketPriceText) {
			if (!Number.isFinite(ticketPrice) || (ticketPrice as number) < 0) {
				next.ticketPrice = "Must be 0 or more";
			} else if (!hasAtMostTwoDecimals(ticketPrice as number)) {
				next.ticketPrice = "Must have at most 2 decimal places";
			}
		}

		const description = text("description");
		if (description && hasNullChar(description)) {
			next.description = INVALID_CHARACTER;
		}

		if (Object.keys(next).length > 0) {
			setErrors(next);
			return;
		}
		const payload: EventFormPayload = {
			name,
			...(startsAt ? { startsAt } : editing ? { startsAt: null } : {}),
			endsAt: endsAt ?? (editing ? null : undefined),
			timezone,
			location: location || (editing ? null : undefined),
			description: description || (editing ? null : undefined),
			category: text("category") as (typeof event_category)[number],
			format: text("format") as (typeof event_format)[number],
			targetAttendance: targetAttendance ?? (editing ? null : undefined),
			ticketPrice: ticketPrice ?? (editing ? 0 : undefined),
			registrationLink: registrationLink || (editing ? null : undefined),
		};

		setErrors({});
		if (publishing && onPublish) await onPublish(payload);
		else await onSubmit(payload);
	}

	async function submit(e: FormEvent<HTMLFormElement>) {
		e.preventDefault();
		await save(e.currentTarget, false);
	}

	return (
		<form
			ref={formRef}
			onSubmit={submit}
			className="grid max-w-3xl items-start gap-4 rounded border border-line bg-surface p-4 sm:grid-cols-2"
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
				text={listed ? "Start date *" : "Start date"}
				error={shown.startsAt}
			>
				<input
					id="startDate"
					name="startDate"
					type="date"
					required={listed}
					min={today}
					defaultValue={start?.date}
					className={inputClass}
				/>
			</Field>
			<Field name="startTime" text={listed ? "Start time *" : "Start time"}>
				<input
					id="startTime"
					name="startTime"
					type="time"
					required={listed}
					defaultValue={start?.time}
					className={inputClass}
				/>
			</Field>
			<Field
				name="endDate"
				text={listed ? "End date *" : "End date"}
				error={shown.endsAt}
			>
				<input
					id="endDate"
					name="endDate"
					type="date"
					required={listed}
					min={today}
					defaultValue={end?.date}
					className={inputClass}
				/>
			</Field>
			<Field name="endTime" text={listed ? "End time *" : "End time"}>
				<input
					id="endTime"
					name="endTime"
					type="time"
					required={listed}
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
			<Field
				name="location"
				text={listed ? "Location *" : "Location"}
				error={shown.location}
			>
				<input
					id="location"
					name="location"
					required={listed}
					maxLength={200}
					placeholder="Address or meeting link"
					defaultValue={initialValues?.location ?? ""}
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
				text={listed ? "Expected attendance *" : "Expected attendance"}
				error={shown.targetAttendance}
			>
				<input
					id="targetAttendance"
					name="targetAttendance"
					type="number"
					min={MIN_ATTENDANCE}
					step="1"
					required={listed}
					placeholder="60"
					defaultValue={initialValues?.targetAttendance ?? undefined}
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
					text={listed ? "Registration link *" : "Registration link"}
					error={shown.registrationLink}
				>
					<input
						id="registrationLink"
						name="registrationLink"
						type="url"
						required={listed}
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
				{onPublish && (
					<button
						type="button"
						disabled={saving}
						onClick={() => {
							if (formRef.current) void save(formRef.current, true);
						}}
						className="rounded border border-line px-4 py-1.5 font-semibold text-fg hover:opacity-90 disabled:opacity-50"
					>
						Save and publish
					</button>
				)}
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
