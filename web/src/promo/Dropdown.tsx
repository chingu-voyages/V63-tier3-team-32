import { useState } from "react";

function selectedOption(
	value: string,
	presets: readonly string[],
	otherOption: string,
) {
	if (presets.includes(value)) return value;
	if (!value) return presets[0] ?? otherOption;
	return otherOption;
}

/**
 * Dropdown of presets plus an Other box.
 * The parent stores one string. This component is remounted (via `key`)
 * when a saved brief replaces that string, so it can show Other for a custom value.
 * While the organiser edits, the custom draft stays local so switching away
 * from Other and back does not clear it.
 */
export function Dropdown({
	label,
	presets,
	otherOption,
	initialValue,
	onChange,
	error,
	customLabel,
	placeholder,
	required = false,
}: {
	label: string;
	presets: readonly string[];
	otherOption: string;
	initialValue: string;
	onChange: (value: string) => void;
	error?: string;
	customLabel: string;
	placeholder: string;
	required?: boolean;
}) {
	const startingOption = selectedOption(initialValue, presets, otherOption);
	const [choice, setChoice] = useState(startingOption);
	const [custom, setCustom] = useState(
		startingOption === otherOption ? initialValue : "",
	);

	return (
		<label className="mb-3 block">
			<span className="mb-1 block font-medium">
				{label} {required && <span aria-hidden="true">*</span>}
			</span>
			<select
				className="w-full rounded border border-line bg-bg px-3 py-2"
				value={choice}
				onChange={(event) => {
					const next = event.target.value;
					setChoice(next);
					// Avoid pushing "" into the parent when Other is first selected;
					// an empty value remounts as the first preset.
					if (next === otherOption) {
						if (custom) onChange(custom);
						return;
					}
					onChange(next);
				}}
				aria-invalid={Boolean(error)}
			>
				{presets.map((option) => (
					<option key={option} value={option}>
						{option}
					</option>
				))}
				<option value={otherOption}>{otherOption}</option>
			</select>
			{choice === otherOption && (
				<input
					className="mt-2 w-full rounded border border-line bg-bg px-3 py-2"
					value={custom}
					onChange={(event) => {
						const next = event.target.value;
						setCustom(next);
						onChange(next);
					}}
					placeholder={placeholder}
					aria-label={customLabel}
				/>
			)}
			{error && <span className="mt-1 block text-sm text-accent">{error}</span>}
		</label>
	);
}
