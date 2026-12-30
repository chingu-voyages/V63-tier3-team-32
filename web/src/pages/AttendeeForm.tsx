import type { Enums } from "@event-planner/db-types";
import { Constants } from "@event-planner/db-types";
import { hasNullChar, INVALID_CHARACTER } from "@event-planner/event-rules";
import type { ChangeEvent, FormEvent } from "react";
import { useState } from "react";
import { REGISTRATION_SOURCE_LABELS } from "../lib/registrationSource";
import type { Audience } from "../promo/types";
import { PROMO_AUDIENCES } from "../promo/types";

export type AttendeeInput = {
	name: string;
	email: string | null;
	source: Enums<"registration_source"> | null;
	segment: Audience | null;
};

type AttendeeFormProps = Readonly<{
	initialAttendee?: Readonly<AttendeeInput>;
	submitLabel: string;
	error?: string;
	fieldErrors?: Readonly<Record<string, string>>;
	onSubmit: (input: AttendeeInput) => Promise<void>;
	onCancel: () => void;
}>;

const SOURCES = Constants.public.Enums.registration_source;

const INPUT_CLASS =
	"w-full rounded border border-line bg-surface px-3 py-1.5 text-fg";

export function AttendeeForm({
	initialAttendee,
	submitLabel,
	error,
	fieldErrors = {},
	onSubmit,
	onCancel,
}: AttendeeFormProps) {
	const [name, setName] = useState(initialAttendee?.name ?? "");
	const [email, setEmail] = useState(initialAttendee?.email ?? "");
	const [source, setSource] = useState<AttendeeInput["source"]>(
		initialAttendee?.source ?? null,
	);
	const [segment, setSegment] = useState<AttendeeInput["segment"]>(
		initialAttendee?.segment ?? null,
	);
	const [isSaving, setIsSaving] = useState(false);
	const [localErrors, setLocalErrors] = useState<Record<string, string>>({});
	const shownErrors = { ...fieldErrors, ...localErrors };

	function handleSourceChange(event: ChangeEvent<HTMLSelectElement>) {
		const { value } = event.target;
		setSource(SOURCES.find((option) => option === value) ?? null);
	}

	function handleSegmentChange(event: ChangeEvent<HTMLSelectElement>) {
		const { value } = event.target;
		setSegment(PROMO_AUDIENCES.find((audience) => audience === value) ?? null);
	}

	async function handleSubmit(event: FormEvent) {
		event.preventDefault();
		const validationErrors: Record<string, string> = {};
		const trimmedName = name.trim();
		const trimmedEmail = email.trim();
		if (hasNullChar(trimmedName)) validationErrors.name = INVALID_CHARACTER;
		if (trimmedEmail && hasNullChar(trimmedEmail))
			validationErrors.email = INVALID_CHARACTER;
		if (Object.keys(validationErrors).length > 0) {
			setLocalErrors(validationErrors);
			return;
		}
		setLocalErrors({});
		setIsSaving(true);
		try {
			await onSubmit({
				name: trimmedName,
				email: trimmedEmail || null,
				source,
				segment,
			});
		} finally {
			setIsSaving(false);
		}
	}

	return (
		<form
			onSubmit={handleSubmit}
			className="my-4 grid gap-3 rounded border border-line bg-surface p-4 sm:grid-cols-2"
		>
			<label className="grid gap-1">
				<span>Name *</span>
				<input
					className={INPUT_CLASS}
					value={name}
					required
					maxLength={200}
					onChange={(event) => setName(event.target.value)}
				/>
				{shownErrors.name && <span role="alert">{shownErrors.name}</span>}
			</label>
			<label className="grid gap-1">
				<span>Email</span>
				<input
					className={INPUT_CLASS}
					type="email"
					value={email}
					maxLength={320}
					onChange={(event) => setEmail(event.target.value)}
				/>
				{shownErrors.email && <span role="alert">{shownErrors.email}</span>}
			</label>
			<label className="grid gap-1">
				<span>How did you hear about this event?</span>
				<select
					className={INPUT_CLASS}
					value={source ?? ""}
					onChange={handleSourceChange}
				>
					<option value="">{REGISTRATION_SOURCE_LABELS.unknown}</option>
					{SOURCES.map((option) => (
						<option key={option} value={option}>
							{REGISTRATION_SOURCE_LABELS[option]}
						</option>
					))}
				</select>
			</label>
			<label className="grid gap-1">
				<span>Audience</span>
				<select
					className={INPUT_CLASS}
					value={segment ?? ""}
					onChange={handleSegmentChange}
				>
					<option value="">Unknown</option>
					{PROMO_AUDIENCES.map((audience) => (
						<option key={audience} value={audience}>
							{audience}
						</option>
					))}
				</select>
				{shownErrors.segment && <span role="alert">{shownErrors.segment}</span>}
			</label>
			{error && (
				<p role="alert" className="m-0 sm:col-span-2">
					{error}
				</p>
			)}
			<div className="flex gap-2 sm:col-span-2">
				<button
					type="submit"
					disabled={isSaving}
					className="rounded bg-primary px-4 py-1.5 font-semibold text-primary-fg hover:opacity-90 disabled:opacity-50"
				>
					{submitLabel}
				</button>
				<button
					type="button"
					onClick={onCancel}
					className="rounded border border-line px-4 py-1.5"
				>
					Cancel
				</button>
			</div>
		</form>
	);
}
