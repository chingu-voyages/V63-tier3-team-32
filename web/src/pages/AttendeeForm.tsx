import { hasNullChar, INVALID_CHARACTER } from "@event-planner/event-rules";
import { type FormEvent, useState } from "react";

export type AttendeeInput = {
	name: string;
	email: string | null;
	source: "email" | "social" | "referral" | "other" | null;
};

type Props = {
	initial?: AttendeeInput;
	submitLabel: string;
	error?: string;
	fieldErrors?: Record<string, string>;
	onSubmit: (input: AttendeeInput) => Promise<void>;
	onCancel: () => void;
};

const SOURCES = ["email", "social", "referral", "other"] as const;

const inputClass =
	"w-full rounded border border-line bg-surface px-3 py-1.5 text-fg";

export function AttendeeForm({
	initial,
	submitLabel,
	error,
	fieldErrors = {},
	onSubmit,
	onCancel,
}: Props) {
	const [name, setName] = useState(initial?.name ?? "");
	const [email, setEmail] = useState(initial?.email ?? "");
	const [source, setSource] = useState<AttendeeInput["source"]>(
		initial?.source ?? null,
	);
	const [saving, setSaving] = useState(false);
	const [localErrors, setLocalErrors] = useState<Record<string, string>>({});
	const shownErrors = { ...fieldErrors, ...localErrors };

	async function handleSubmit(e: FormEvent) {
		e.preventDefault();
		const next: Record<string, string> = {};
		const trimmedName = name.trim();
		const trimmedEmail = email.trim();
		if (hasNullChar(trimmedName)) next.name = INVALID_CHARACTER;
		if (trimmedEmail && hasNullChar(trimmedEmail))
			next.email = INVALID_CHARACTER;
		if (Object.keys(next).length > 0) {
			setLocalErrors(next);
			return;
		}
		setLocalErrors({});
		setSaving(true);
		try {
			await onSubmit({
				name: trimmedName,
				email: trimmedEmail || null,
				source,
			});
		} finally {
			setSaving(false);
		}
	}

	return (
		<form
			onSubmit={handleSubmit}
			className="my-4 grid gap-3 rounded border border-line bg-surface p-4 sm:grid-cols-3"
		>
			<label className="grid gap-1">
				<span>Name *</span>
				<input
					className={inputClass}
					value={name}
					required
					maxLength={200}
					onChange={(e) => setName(e.target.value)}
				/>
				{shownErrors.name && <span role="alert">{shownErrors.name}</span>}
			</label>
			<label className="grid gap-1">
				<span>Email</span>
				<input
					className={inputClass}
					type="email"
					value={email}
					maxLength={320}
					onChange={(e) => setEmail(e.target.value)}
				/>
				{shownErrors.email && <span role="alert">{shownErrors.email}</span>}
			</label>
			<label className="grid gap-1">
				<span>How did you hear about this event?</span>
				<select
					className={inputClass}
					value={source ?? ""}
					onChange={(e) =>
						setSource((e.target.value || null) as AttendeeInput["source"])
					}
				>
					<option value="">Unknown</option>
					{SOURCES.map((s) => (
						<option key={s} value={s}>
							{s}
						</option>
					))}
				</select>
			</label>
			{error && (
				<p role="alert" className="m-0 sm:col-span-3">
					{error}
				</p>
			)}
			<div className="flex gap-2 sm:col-span-3">
				<button
					type="submit"
					disabled={saving}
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
