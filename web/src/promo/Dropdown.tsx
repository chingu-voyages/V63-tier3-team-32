import type { ChangeEvent, ReactNode } from "react";
import { useState } from "react";

const FIELD_CLASS = "w-full rounded border border-line bg-bg px-3 py-2";

type DropdownFieldProps = Readonly<{
	label: string;
	isRequired: boolean;
	error: string | null;
}>;

type PresetsDropdownProps<TPreset extends string> = DropdownFieldProps &
	Readonly<{
		variant: "presets";
		presets: ReadonlyArray<TPreset>;
		value: TPreset;
		onChange: (value: TPreset) => void;
	}>;

type OtherDropdownProps = DropdownFieldProps &
	Readonly<{
		variant: "other";
		presets: ReadonlyArray<string>;
		initialValue: string;
		otherOption: string;
		customLabel: string;
		placeholder: string;
		onChange: (value: string) => void;
	}>;

type DropdownProps<TPreset extends string> =
	| PresetsDropdownProps<TPreset>
	| OtherDropdownProps;

type DropdownFieldLayoutProps = DropdownFieldProps &
	Readonly<{
		children: ReactNode;
	}>;

function DropdownFieldLayout({
	label,
	isRequired,
	error,
	children,
}: DropdownFieldLayoutProps) {
	return (
		<label className="mb-3 block">
			<span className="mb-1 block font-medium">
				{label} {isRequired && <span aria-hidden="true">*</span>}
			</span>
			{children}
			{error && <span className="mt-1 block text-sm text-accent">{error}</span>}
		</label>
	);
}

type PresetOptionsProps = Readonly<{
	presets: ReadonlyArray<string>;
}>;

function PresetOptions({ presets }: PresetOptionsProps) {
	return presets.map((preset) => (
		<option key={preset} value={preset}>
			{preset}
		</option>
	));
}

function PresetsDropdown<TPreset extends string>({
	presets,
	value,
	onChange,
	label,
	isRequired,
	error,
}: PresetsDropdownProps<TPreset>) {
	function handleChange(event: ChangeEvent<HTMLSelectElement>) {
		const preset = presets.find((option) => option === event.target.value);
		if (preset !== undefined) onChange(preset);
	}

	return (
		<DropdownFieldLayout label={label} isRequired={isRequired} error={error}>
			<select
				className={FIELD_CLASS}
				value={value}
				onChange={handleChange}
				aria-invalid={error !== null}
			>
				<PresetOptions presets={presets} />
			</select>
		</DropdownFieldLayout>
	);
}

/**
 * Remount with `key` when a saved value replaces `initialValue`. The custom
 * text stays local so switching away from Other and back does not clear it.
 */
function OtherDropdown({
	presets,
	initialValue,
	otherOption,
	customLabel,
	placeholder,
	onChange,
	label,
	isRequired,
	error,
}: OtherDropdownProps) {
	const isCustomInitialValue =
		initialValue !== "" && !presets.includes(initialValue);
	const [choice, setChoice] = useState(() => {
		if (presets.includes(initialValue)) return initialValue;
		if (isCustomInitialValue) return otherOption;
		return presets[0] ?? otherOption;
	});
	const [custom, setCustom] = useState(
		isCustomInitialValue ? initialValue : "",
	);

	function handleChoiceChange(event: ChangeEvent<HTMLSelectElement>) {
		const next = event.target.value;
		setChoice(next);
		if (next !== otherOption) {
			onChange(next);
		} else if (custom) {
			onChange(custom);
		}
	}

	function handleCustomChange(event: ChangeEvent<HTMLInputElement>) {
		const next = event.target.value;
		setCustom(next);
		onChange(next);
	}

	return (
		<DropdownFieldLayout label={label} isRequired={isRequired} error={error}>
			<select
				className={FIELD_CLASS}
				value={choice}
				onChange={handleChoiceChange}
				aria-invalid={error !== null}
			>
				<PresetOptions presets={presets} />
				<option value={otherOption}>{otherOption}</option>
			</select>
			{choice === otherOption && (
				<input
					className={`mt-2 ${FIELD_CLASS}`}
					value={custom}
					onChange={handleCustomChange}
					placeholder={placeholder}
					aria-label={customLabel}
				/>
			)}
		</DropdownFieldLayout>
	);
}

export function Dropdown<TPreset extends string>(
	props: DropdownProps<TPreset>,
) {
	switch (props.variant) {
		case "presets":
			return <PresetsDropdown {...props} />;
		case "other":
			return <OtherDropdown {...props} />;
	}
}
