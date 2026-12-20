import { useEffect, useState } from "react";
import { Link, useParams } from "react-router";
import {
	fetchEventInformation,
	fetchPreferences,
	generatePromotion,
	savePreferences,
} from "../promo/api";
import { Dropdown } from "../promo/Dropdown";
import {
	DEFAULT_AUDIENCE,
	DEFAULT_PURPOSE,
	DEFAULT_TONE,
	type EventInformation,
	type EventPromotionPreferenceForm,
	OTHER_OPTION,
	PROMO_AUDIENCES,
	PROMO_PURPOSES,
	PROMO_TONES,
	type PromoDraft,
} from "../promo/types";

type Tab = "brief" | "promotions";
type LoadStatus = "loading" | "ready" | "error";

const FACT_LABELS = {
	startsAt: "start time",
	endsAt: "end time",
	registrationLink: "registration link",
} as const;

function missingGenerateFacts(info: EventInformation | null): string[] {
	const missing: string[] = [];
	if (!info?.startsAt) missing.push(FACT_LABELS.startsAt);
	if (!info?.endsAt) missing.push(FACT_LABELS.endsAt);
	if (!info?.registrationLink) missing.push(FACT_LABELS.registrationLink);
	return missing;
}

function missingFactsMessage(labels: string[]) {
	return `Missing: ${labels.join(", ")}. Add them before generating.`;
}

const defaultForm = (): EventPromotionPreferenceForm => ({
	promoDate: new Date().toISOString().slice(0, 10),
	audience: DEFAULT_AUDIENCE,
	purpose: DEFAULT_PURPOSE,
	tone: DEFAULT_TONE,
	callToAction: "",
});

function usePromoBrief(eventId: string) {
	const [eventInformation, setEventInformation] =
		useState<EventInformation | null>(null);

	const [loadedPreferences, setLoadedPreferences] =
		useState<EventPromotionPreferenceForm | null>(null);

	const [loadStatus, setLoadStatus] = useState<LoadStatus>("loading");
	const [loadMessage, setLoadMessage] = useState<string | null>(null);

	useEffect(() => {
		if (!eventId) return;

		let ignoreStaleLoad = false;

		async function loadInitialData() {
			setLoadStatus("loading");
			setLoadMessage(null);

			setEventInformation(null);
			setLoadedPreferences(defaultForm());

			try {
				const eventInformationResult = await fetchEventInformation(eventId);

				if (ignoreStaleLoad) return;

				setEventInformation(eventInformationResult);

				const preferenceResult = await fetchPreferences(eventId);

				if (ignoreStaleLoad) return;

				if (preferenceResult.status === "unauthorized") {
					setLoadStatus("error");
					setLoadMessage("Sign in required to load or save a promo brief.");
					setLoadedPreferences(defaultForm());
					return;
				}

				if (preferenceResult.status === "none") {
					setLoadedPreferences(defaultForm());
					setLoadStatus("ready");
					return;
				}

				if (preferenceResult.status === "error") {
					setLoadStatus("error");
					setLoadMessage(preferenceResult.message);
					setLoadedPreferences(defaultForm());
					return;
				}

				setLoadedPreferences(preferenceResult.preferences);
				setLoadStatus("ready");
			} catch (error: unknown) {
				if (ignoreStaleLoad) return;

				console.error("Failed to load promo brief:", error);

				setLoadStatus("error");
				setLoadMessage("Could not load the promo brief.");
				setLoadedPreferences(defaultForm());
			}
		}

		loadInitialData();

		return () => {
			ignoreStaleLoad = true;
		};
	}, [eventId]);

	return {
		eventInformation,
		loadedPreferences,
		loadStatus,
		loadMessage,
	};
}

export function PromotePage() {
	const { eventId = "" } = useParams();
	const { eventInformation, loadedPreferences, loadStatus, loadMessage } =
		usePromoBrief(eventId);
	const [tab, setTab] = useState<Tab>("brief");
	const [form, setForm] = useState<EventPromotionPreferenceForm>(defaultForm);
	// Bumped only when a saved brief replaces the form, so the dropdowns remount
	// and re-read each string. Edits keep the same key and preserve an Other draft.
	const [formRevision, setFormRevision] = useState(0);
	const [saveState, setSaveState] = useState<
		"idle" | "saving" | "saved" | "error"
	>("idle");
	const [saveMessage, setSaveMessage] = useState<string | null>(null);
	const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
	const [generateState, setGenerateState] = useState<
		"idle" | "generating" | "error"
	>("idle");
	const [generateMessage, setGenerateMessage] = useState<string | null>(null);
	const [draft, setDraft] = useState<PromoDraft | null>(null);

	function applyEventPromotionPreferencesToForm(
		preferences: EventPromotionPreferenceForm,
	) {
		setForm(preferences);
		setFormRevision((revision) => revision + 1);
	}

	useEffect(() => {
		if (loadedPreferences) {
			applyEventPromotionPreferencesToForm(loadedPreferences);
		}
	}, [loadedPreferences]);

	async function persistBrief(): Promise<boolean> {
		if (!eventId) return false;

		const body: EventPromotionPreferenceForm = {
			promoDate: form.promoDate,
			audience: form.audience.trim(),
			purpose: form.purpose.trim(),
			tone: form.tone.trim(),
			callToAction: form.callToAction.trim(),
		};

		const formErrors: Record<string, string> = {};
		if (!body.callToAction) formErrors.callToAction = "Required";
		if (!body.audience) formErrors.audience = "Required";
		if (!body.purpose) formErrors.purpose = "Required";
		if (!body.tone) formErrors.tone = "Required";
		if (!body.promoDate) formErrors.promoDate = "Required";
		if (Object.keys(formErrors).length > 0) {
			setFieldErrors(formErrors);
			setSaveState("error");
			setSaveMessage("Fix the highlighted fields.");
			return false;
		}

		setFieldErrors({});
		setSaveState("saving");
		setSaveMessage(null);

		try {
			const saveResult = await savePreferences(eventId, body);

			if (saveResult.status === "unauthorized") {
				setSaveState("error");
				setSaveMessage("Sign in required to save a promo brief.");
				return false;
			}

			if (saveResult.status === "invalid") {
				setFieldErrors(saveResult.fields);
				setSaveState("error");
				setSaveMessage(saveResult.message);
				return false;
			}

			if (saveResult.status === "error") {
				setSaveState("error");
				setSaveMessage(saveResult.message);
				return false;
			}

			applyEventPromotionPreferencesToForm(saveResult.preferences);
			setSaveState("saved");
			setSaveMessage("Brief saved.");
			return true;
		} catch {
			setSaveState("error");
			setSaveMessage("Could not save the promo brief.");
			return false;
		}
	}

	async function onSave(e: React.FormEvent) {
		e.preventDefault();
		await persistBrief();
	}

	const eventDisplayName = eventInformation?.name ?? "Event";
	const missingFacts = missingGenerateFacts(eventInformation);
	const generateBlocked =
		loadStatus !== "ready" ||
		missingFacts.length > 0 ||
		generateState === "generating" ||
		saveState === "saving";

	async function onGenerate() {
		if (!eventId || generateBlocked) return;

		setGenerateState("generating");
		setGenerateMessage(null);
		setDraft(null);

		try {
			const saved = await persistBrief();
			if (!saved) {
				setGenerateState("error");
				setGenerateMessage("Save the brief before generating.");
				return;
			}

			const result = await generatePromotion(eventId);

			if (result.status === "unauthorized") {
				setGenerateState("error");
				setGenerateMessage("Sign in required to generate a promotion draft.");
				return;
			}

			if (result.status === "missing") {
				setGenerateState("error");
				const labels = Object.keys(result.fields).map(
					(field) => FACT_LABELS[field as keyof typeof FACT_LABELS] ?? field,
				);
				setGenerateMessage(
					labels.length > 0 ? missingFactsMessage(labels) : result.message,
				);
				return;
			}

			if (result.status === "error") {
				setGenerateState("error");
				setGenerateMessage(result.message);
				return;
			}

			setDraft(result.draft);
			setGenerateState("idle");
			setTab("promotions");
		} catch {
			setGenerateState("error");
			setGenerateMessage("Could not generate the promotion draft. Retry.");
		}
	}

	return (
		<section>
			<div className="mb-6 flex flex-wrap items-start justify-between gap-4">
				<div>
					<p className="mb-1 text-sm text-muted">
						<Link to={`/events/${eventId}`} className="no-underline">
							← Back to event
						</Link>
					</p>
					<h1 className="mb-0">Promote · {eventDisplayName}</h1>
				</div>
			</div>

			<div
				role="tablist"
				aria-label="Promotion sections"
				className="mb-6 flex gap-2 border-b border-line"
			>
				<button
					type="button"
					role="tab"
					id="tab-brief"
					aria-selected={tab === "brief"}
					aria-controls="panel-brief"
					className={`rounded-t px-3 py-2 text-sm no-underline ${
						tab === "brief"
							? "border border-b-0 border-line bg-surface font-semibold text-fg"
							: "text-muted hover:text-fg"
					}`}
					onClick={() => setTab("brief")}
				>
					Brief
				</button>
				<button
					type="button"
					role="tab"
					id="tab-promotions"
					aria-selected={tab === "promotions"}
					aria-controls="panel-promotions"
					className={`rounded-t px-3 py-2 text-sm no-underline ${
						tab === "promotions"
							? "border border-b-0 border-line bg-surface font-semibold text-fg"
							: "text-muted hover:text-fg"
					}`}
					onClick={() => setTab("promotions")}
				>
					Promotions
				</button>
			</div>

			<div
				role="tabpanel"
				id="panel-brief"
				aria-labelledby="tab-brief"
				hidden={tab !== "brief"}
				className="grid gap-6 lg:grid-cols-2"
			>
				<form
					onSubmit={onSave}
					className="rounded border border-line bg-surface p-4"
					noValidate
				>
					<h2 className="mt-0">Brief</h2>

					{loadStatus === "loading" && (
						<p className="text-muted">Loading brief…</p>
					)}
					{loadMessage && (
						<p
							className={loadStatus === "error" ? "text-accent" : "text-muted"}
							role="status"
						>
							{loadMessage}
						</p>
					)}

					<Dropdown
						key={`audience-${formRevision}`}
						label="Audience"
						required
						presets={PROMO_AUDIENCES}
						otherOption={OTHER_OPTION}
						initialValue={form.audience}
						onChange={(audience) => setForm((prev) => ({ ...prev, audience }))}
						error={fieldErrors.audience}
						customLabel="Custom audience"
						placeholder="Describe the audience"
					/>

					<Dropdown
						key={`purpose-${formRevision}`}
						label="Purpose"
						required
						presets={PROMO_PURPOSES}
						otherOption={OTHER_OPTION}
						initialValue={form.purpose}
						onChange={(purpose) => setForm((prev) => ({ ...prev, purpose }))}
						error={fieldErrors.purpose}
						customLabel="Custom purpose"
						placeholder="Describe the purpose"
					/>

					<Dropdown
						key={`tone-${formRevision}`}
						label="Tone"
						required
						presets={PROMO_TONES}
						otherOption={OTHER_OPTION}
						initialValue={form.tone}
						onChange={(tone) => setForm((prev) => ({ ...prev, tone }))}
						error={fieldErrors.tone}
						customLabel="Custom tone"
						placeholder="Describe the tone"
					/>

					<label className="mb-3 block">
						<span className="mb-1 block font-medium">
							Call to action <span aria-hidden="true">*</span>
						</span>
						<input
							className="w-full rounded border border-line bg-bg px-3 py-2"
							value={form.callToAction}
							onChange={(e) =>
								setForm((prev) => ({
									...prev,
									callToAction: e.target.value,
								}))
							}
							aria-invalid={Boolean(fieldErrors.callToAction)}
							required
						/>
						{fieldErrors.callToAction && (
							<span className="mt-1 block text-sm text-accent">
								{fieldErrors.callToAction}
							</span>
						)}
					</label>

					<label className="mb-4 block">
						<span className="mb-1 block font-medium">
							Promo date <span aria-hidden="true">*</span>
						</span>
						<input
							type="date"
							className="w-full rounded border border-line bg-bg px-3 py-2"
							value={form.promoDate}
							onChange={(e) =>
								setForm((prev) => ({ ...prev, promoDate: e.target.value }))
							}
							aria-invalid={Boolean(fieldErrors.promoDate)}
							required
						/>
						{fieldErrors.promoDate && (
							<span className="mt-1 block text-sm text-accent">
								{fieldErrors.promoDate}
							</span>
						)}
					</label>

					<div className="flex flex-wrap items-center gap-3">
						<button
							type="submit"
							disabled={
								saveState === "saving" || generateState === "generating"
							}
							className="rounded bg-primary px-4 py-2 font-semibold text-primary-fg hover:opacity-90 disabled:opacity-60"
						>
							{saveState === "saving" ? "Saving…" : "Save brief"}
						</button>
						<button
							type="button"
							disabled={generateBlocked}
							onClick={() => void onGenerate()}
							className="rounded border border-line px-4 py-2 font-semibold text-fg hover:opacity-90 disabled:opacity-60"
						>
							{generateState === "generating" ? "Generating…" : "Generate"}
						</button>
					</div>
					{missingFacts.length > 0 && loadStatus === "ready" && (
						<p className="mb-0 mt-3 text-accent" role="status">
							{missingFactsMessage(missingFacts)}{" "}
							<Link to={`/events/${eventId}`}>Update the event</Link>
						</p>
					)}
					{generateState === "generating" && (
						<p className="mb-0 mt-3 text-muted" role="status">
							Generating promotion draft…
						</p>
					)}
					{generateMessage && generateState === "error" && (
						<p className="mb-0 mt-3 text-accent" role="status">
							{generateMessage}{" "}
							<button
								type="button"
								onClick={() => void onGenerate()}
								className="rounded border border-line px-3 py-1 text-sm font-semibold text-fg"
							>
								Retry
							</button>
						</p>
					)}
					{saveMessage && (
						<p
							className={`mb-0 mt-3 ${
								saveState === "error" ? "text-accent" : "text-muted"
							}`}
							role="status"
						>
							{saveMessage}
						</p>
					)}
				</form>

				<aside className="rounded border border-line bg-surface p-4">
					<h2 className="mt-0">Event facts</h2>
					<p className="mb-2 text-sm text-muted">
						Confirmed details are shown read-only. Missing values are never
						invented.
					</p>
					<dl className="m-0 grid gap-2">
						<div>
							<dt className="text-sm text-muted">Name</dt>
							<dd className="m-0 font-medium">
								{eventInformation?.name ?? "—"}
							</dd>
						</div>
						<div>
							<dt className="text-sm text-muted">Date</dt>
							<dd className="m-0 font-medium">
								{eventInformation?.date ?? "—"}
							</dd>
						</div>
						<div>
							<dt className="text-sm text-muted">Time</dt>
							<dd className="m-0 font-medium">
								{eventInformation?.time ?? "—"}
							</dd>
						</div>
						<div>
							<dt className="text-sm text-muted">End time</dt>
							<dd className="m-0 font-medium">
								{eventInformation?.endTime ?? "—"}
							</dd>
						</div>
						<div>
							<dt className="text-sm text-muted">Location</dt>
							<dd className="m-0 font-medium">
								{eventInformation?.location ?? "—"}
							</dd>
						</div>
						<div>
							<dt className="text-sm text-muted">Registration link</dt>
							<dd className="m-0 font-medium">
								{eventInformation?.registrationLink ?? "—"}
							</dd>
						</div>
					</dl>
				</aside>
			</div>

			<div
				role="tabpanel"
				id="panel-promotions"
				aria-labelledby="tab-promotions"
				hidden={tab !== "promotions"}
				className="rounded border border-line bg-surface p-4"
			>
				<h2 className="mt-0">Promotions</h2>
				{draft ? (
					<dl className="m-0 grid gap-4">
						<div>
							<dt className="text-sm text-muted">Email subject</dt>
							<dd className="m-0 font-medium">{draft.emailSubject}</dd>
						</div>
						<div>
							<dt className="text-sm text-muted">Email body</dt>
							<dd className="m-0 whitespace-pre-wrap">{draft.emailBody}</dd>
						</div>
						<div>
							<dt className="text-sm text-muted">Social caption</dt>
							<dd className="m-0 whitespace-pre-wrap">{draft.socialCaption}</dd>
						</div>
					</dl>
				) : (
					<p className="mb-0 text-muted">
						Generated email subject, body, and social caption will appear here.
						Save a brief first, then generate from this screen.
					</p>
				)}
			</div>
		</section>
	);
}
