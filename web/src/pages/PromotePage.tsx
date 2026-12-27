import { hasStarted } from "@event-planner/event-rules";
import { useEffect, useState } from "react";
import { Link, useParams } from "react-router";
import { SignInPrompt } from "../components/SignInPrompt";
import { isUuid } from "../lib/eventId";
import {
	fetchEventInformation,
	fetchPreferences,
	generatePromotion,
	revisePromotion,
	savePreferences,
} from "../promo/api";
import { Dropdown } from "../promo/Dropdown";
import { PromoMarkdown } from "../promo/PromoMarkdown";
import {
	DEFAULT_AUDIENCE,
	DEFAULT_PURPOSE,
	DEFAULT_TONE,
	type EventInformation,
	type EventPromotionPreferenceForm,
	MAX_REVISIONS,
	OTHER_OPTION,
	PROMO_AUDIENCES,
	PROMO_PURPOSES,
	PROMO_TONES,
	type PromoDraft,
	type RevisionsRemaining,
} from "../promo/types";

type LoadStatus = "loading" | "ready" | "error" | "unauthorized";

const REQUIRED_EVENT_DETAIL_LABELS = {
	startsAt: "start time",
	endsAt: "end time",
	registrationLink: "registration link",
} as const;

function getMissingEventDetails(info: EventInformation | null): string[] {
	const missing: string[] = [];
	if (!info?.startsAt) missing.push(REQUIRED_EVENT_DETAIL_LABELS.startsAt);
	if (!info?.endsAt) missing.push(REQUIRED_EVENT_DETAIL_LABELS.endsAt);
	if (!info?.registrationLink)
		missing.push(REQUIRED_EVENT_DETAIL_LABELS.registrationLink);
	return missing;
}

function missingEventDetailsMessage(labels: string[]) {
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
			// Only a saved brief should populate loadedPreferences (and remount
			// dropdowns). Defaults already live in the form state.
			setLoadedPreferences(null);

			if (!isUuid(eventId)) {
				setLoadStatus("error");
				setLoadMessage("Event not found");
				return;
			}

			try {
				const eventInformationResult = await fetchEventInformation(eventId);

				if (ignoreStaleLoad) return;

				if (eventInformationResult.status === "unauthorized") {
					setLoadStatus("unauthorized");
					return;
				}
				if (eventInformationResult.status === "not_found") {
					setLoadStatus("error");
					setLoadMessage("Event not found");
					return;
				}
				if (eventInformationResult.status === "error") {
					setLoadStatus("error");
					setLoadMessage(eventInformationResult.message);
					return;
				}

				setEventInformation(eventInformationResult.eventInformation);

				const preferenceResult = await fetchPreferences(eventId);

				if (ignoreStaleLoad) return;

				if (preferenceResult.status === "unauthorized") {
					setLoadStatus("unauthorized");
					return;
				}

				if (preferenceResult.status === "none") {
					setLoadStatus("ready");
					return;
				}

				if (preferenceResult.status === "error") {
					setLoadStatus("error");
					setLoadMessage(preferenceResult.message);
					return;
				}

				setLoadedPreferences(preferenceResult.preferences);
				setLoadStatus("ready");
			} catch (error: unknown) {
				if (ignoreStaleLoad) return;

				console.error("Failed to load promo brief:", error);

				setLoadStatus("error");
				setLoadMessage("Could not load the promo brief.");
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
	const [revisionsRemaining, setRevisionsRemaining] =
		useState<RevisionsRemaining>(MAX_REVISIONS);
	const [revisionInstruction, setRevisionInstruction] = useState("");
	const [reviseState, setReviseState] = useState<"idle" | "revising" | "error">(
		"idle",
	);
	const [reviseMessage, setReviseMessage] = useState<string | null>(null);
	const [needsAuth, setNeedsAuth] = useState(loadStatus === "unauthorized");

	function applyEventPromotionPreferencesToForm(
		preferences: EventPromotionPreferenceForm,
	) {
		setForm(preferences);
		setFormRevision((revision) => revision + 1);
	}

	useEffect(() => {
		if (loadStatus === "loading") {
			setForm(defaultForm());
			setFormRevision((revision) => revision + 1);
		}
		if (loadStatus === "unauthorized") setNeedsAuth(true);
	}, [loadStatus]);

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
				setNeedsAuth(true);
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
	const missingEventDetails = getMissingEventDetails(eventInformation);
	const draftBusy =
		generateState === "generating" || reviseState === "revising";

	const generateBlocked =
		loadStatus !== "ready" ||
		missingEventDetails.length > 0 ||
		draftBusy ||
		saveState === "saving";

	const trimmedRevisionInstruction = revisionInstruction.trim();
	const revisionBlocked =
		!draft ||
		!trimmedRevisionInstruction ||
		draftBusy ||
		revisionsRemaining <= 0;

	function revisionsLeftLabel(count: RevisionsRemaining) {
		return count === 1 ? "1 revision left" : `${count} revisions left`;
	}

	async function onGenerate() {
		if (!eventId || generateBlocked) return;

		setGenerateState("generating");
		setGenerateMessage(null);
		setDraft(null);
		setReviseState("idle");
		setReviseMessage(null);

		try {
			const saved = await persistBrief();
			if (!saved) {
				setGenerateState("error");
				setGenerateMessage("Save the brief before generating.");
				return;
			}

			const result = await generatePromotion(eventId);

			if (result.status === "unauthorized") {
				setNeedsAuth(true);
				return;
			}

			if (result.status === "missing") {
				setGenerateState("error");
				const labels = Object.keys(result.fields).map(
					(field) =>
						REQUIRED_EVENT_DETAIL_LABELS[
							field as keyof typeof REQUIRED_EVENT_DETAIL_LABELS
						] ?? field,
				);
				setGenerateMessage(
					labels.length > 0
						? missingEventDetailsMessage(labels)
						: result.message,
				);
				return;
			}

			if (result.status === "error") {
				setGenerateState("error");
				setGenerateMessage(result.message);
				return;
			}

			setDraft(result.draft);
			setRevisionsRemaining(MAX_REVISIONS);
			setRevisionInstruction("");
			setGenerateState("idle");
		} catch {
			setGenerateState("error");
			setGenerateMessage("Could not generate the promotion draft. Retry.");
		}
	}

	async function onRevise() {
		if (!eventId || !draft || revisionBlocked) return;

		setReviseState("revising");
		setReviseMessage(null);

		try {
			const result = await revisePromotion(eventId, {
				draft,
				revisionInstruction: trimmedRevisionInstruction,
				revisionsRemaining,
			});

			if (result.status === "unauthorized") {
				setNeedsAuth(true);
				return;
			}

			if (result.status === "not_allowed") {
				setRevisionsRemaining(0);
				setReviseState("error");
				setReviseMessage(result.message);
				return;
			}

			if (result.status === "missing" || result.status === "error") {
				setReviseState("error");
				setReviseMessage(result.message);
				return;
			}

			setDraft(result.draft);
			setRevisionsRemaining((revisionsRemaining - 1) as RevisionsRemaining);
			setReviseState("idle");
		} catch {
			setReviseState("error");
			setReviseMessage("Could not revise the promotion draft. Retry.");
		}
	}

	if (needsAuth || loadStatus === "unauthorized") {
		return (
			<section>
				<h1>Promote</h1>
				<SignInPrompt />
			</section>
		);
	}

	if (loadStatus === "error" && loadMessage === "Event not found") {
		return (
			<section>
				<h1>Promote</h1>
				<p role="alert">Event not found</p>
			</section>
		);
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

			<div className="grid gap-6 lg:grid-cols-2">
				<div className="grid gap-6">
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
								className={
									loadStatus === "error" ? "text-accent" : "text-muted"
								}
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
							onChange={(audience) =>
								setForm((prev) => ({ ...prev, audience }))
							}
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
								disabled={saveState === "saving" || draftBusy}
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
						{missingEventDetails.length > 0 && loadStatus === "ready" && (
							<p className="mb-0 mt-3 text-accent" role="status">
								{missingEventDetailsMessage(missingEventDetails)}{" "}
								{hasStarted(eventInformation?.startsAt) ? (
									"Event details can no longer be changed."
								) : (
									<Link to={`/events/${eventId}/edit`}>Update the event</Link>
								)}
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
						<h2 className="mt-0">Event details</h2>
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

				<aside className="rounded border border-line bg-surface p-4">
					<h2 className="mt-0">Promotion</h2>
					{draft ? (
						<>
							<dl className="m-0 grid gap-4">
								<div>
									<dt className="text-sm text-muted">Email subject</dt>
									<dd className="m-0 font-medium">{draft.emailSubject}</dd>
								</div>
								<div>
									<dt className="text-sm text-muted">Email body</dt>
									<dd className="m-0">
										<PromoMarkdown>{draft.emailBody}</PromoMarkdown>
									</dd>
								</div>
								<div>
									<dt className="text-sm text-muted">Social caption</dt>
									<dd className="m-0">
										<PromoMarkdown>{draft.socialCaption}</PromoMarkdown>
									</dd>
								</div>
							</dl>

							<div className="mt-6 grid gap-3">
								<p className="mb-0 text-sm text-muted" role="status">
									{revisionsLeftLabel(revisionsRemaining)}
								</p>
								<div>
									<label
										htmlFor="revision-instructions"
										className="mb-1 block font-medium"
									>
										Revision instructions
									</label>
									<div className="flex items-end gap-3">
										<textarea
											id="revision-instructions"
											className="w-full rounded border border-line bg-bg px-3 py-2"
											rows={3}
											maxLength={500}
											placeholder="Make it shorter and friendlier"
											value={revisionInstruction}
											onChange={(e) => setRevisionInstruction(e.target.value)}
											disabled={draftBusy || revisionsRemaining <= 0}
										/>
										<button
											type="button"
											disabled={revisionBlocked}
											onClick={() => void onRevise()}
											className="shrink-0 rounded border border-line px-4 py-2 font-semibold text-fg hover:opacity-90 disabled:opacity-60"
										>
											{reviseState === "revising" ? "Improving…" : "Improve"}
										</button>
									</div>
								</div>
								<div className="flex flex-wrap gap-2">
									<button
										type="button"
										onClick={() => setRevisionInstruction("Shorter")}
										disabled={draftBusy || revisionsRemaining <= 0}
										className="rounded border border-line px-3 py-1 text-sm font-semibold text-fg hover:opacity-90 disabled:opacity-60"
									>
										Shorter
									</button>
									<button
										type="button"
										onClick={() => setRevisionInstruction("Friendlier")}
										disabled={draftBusy || revisionsRemaining <= 0}
										className="rounded border border-line px-3 py-1 text-sm font-semibold text-fg hover:opacity-90 disabled:opacity-60"
									>
										Friendlier
									</button>
								</div>
								{reviseState === "revising" && (
									<p className="mb-0 text-muted" role="status">
										Improving promotion draft…
									</p>
								)}
								{reviseMessage && reviseState === "error" && (
									<p className="mb-0 text-accent" role="status">
										{reviseMessage}{" "}
										{!revisionBlocked && (
											<button
												type="button"
												onClick={() => void onRevise()}
												className="rounded border border-line px-3 py-1 text-sm font-semibold text-fg"
											>
												Retry
											</button>
										)}
									</p>
								)}
							</div>
						</>
					) : (
						<p className="mb-0 text-muted">
							Email subject, body, and social caption will appear here after you
							generate.
						</p>
					)}
				</aside>
			</div>
		</section>
	);
}
