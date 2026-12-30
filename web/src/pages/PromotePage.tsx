import { hasStarted } from "@event-planner/event-rules";
import type { FormEvent } from "react";
import { useEffect, useState } from "react";
import { Link, useParams } from "react-router";
import { SignInPrompt } from "../components/SignInPrompt";
import { isUuid } from "../lib/eventId";
import {
	fetchEventInformation,
	fetchPreferences,
	fetchPromotions,
	generatePromotion,
	revisePromotion,
	savePreferences,
	sendPromotion,
} from "../promo/api";
import { Dropdown } from "../promo/Dropdown";
import { PromoMarkdown } from "../promo/PromoMarkdown";
import { formatSentStamp } from "../promo/sent-date";
import type {
	EventInformation,
	EventPromotionPreferenceForm,
	PromoDraft,
	RevisionsRemaining,
} from "../promo/types";
import {
	DEFAULT_AUDIENCE,
	DEFAULT_PURPOSE,
	DEFAULT_TONE,
	MAX_REVISIONS,
	OTHER_OPTION,
	PROMO_AUDIENCES,
	PROMO_PURPOSES,
	PROMO_TONES,
} from "../promo/types";

type LoadState =
	| { status: "loading" }
	| { status: "not_found" }
	| { status: "unauthorized" }
	| {
			status: "error";
			message: string;
			eventInformation: EventInformation | null;
	  }
	| {
			status: "ready";
			eventInformation: EventInformation;
			preferences: EventPromotionPreferenceForm | null;
			latestPromotion: PromoDraft | null;
	  };

type SaveState =
	| { status: "idle" }
	| { status: "saving" }
	| { status: "saved"; message: string }
	| { status: "error"; message: string };

type GenerateState =
	| { status: "idle" }
	| { status: "generating" }
	| { status: "error"; message: string };

type ReviseState =
	| { status: "idle" }
	| { status: "revising" }
	| { status: "error"; message: string }
	| { status: "conflict"; message: string };

type SendState =
	| { status: "idle" }
	| { status: "sending" }
	| { status: "error"; message: string }
	| { status: "conflict"; message: string };

const IDLE = { status: "idle" } as const;

const REQUIRED_EVENT_DETAIL_LABELS = {
	startsAt: "start time",
	endsAt: "end time",
	registrationLink: "registration link",
} as const;

const NEXT_REVISIONS_REMAINING = {
	3: 2,
	2: 1,
	1: 0,
	0: 0,
} as const satisfies Record<RevisionsRemaining, RevisionsRemaining>;

const REQUIRED_EVENT_DETAILS = [
	"startsAt",
	"endsAt",
	"registrationLink",
] as const satisfies ReadonlyArray<keyof typeof REQUIRED_EVENT_DETAIL_LABELS>;

function getMissingEventDetails(
	eventInformation: Readonly<EventInformation>,
): string[] {
	return REQUIRED_EVENT_DETAILS.filter((field) => !eventInformation[field]).map(
		(field) => REQUIRED_EVENT_DETAIL_LABELS[field],
	);
}

function eventDetailLabel(field: string) {
	return (
		Object.entries(REQUIRED_EVENT_DETAIL_LABELS).find(
			([key]) => key === field,
		)?.[1] ?? field
	);
}

function missingEventDetailsMessage(labels: ReadonlyArray<string>) {
	return `Missing: ${labels.join(", ")}. Add them before generating.`;
}

function defaultForm(): EventPromotionPreferenceForm {
	return {
		promoDate: new Date().toISOString().slice(0, 10),
		audience: DEFAULT_AUDIENCE,
		purpose: DEFAULT_PURPOSE,
		tone: DEFAULT_TONE,
		callToAction: "",
	};
}

function trimPreferences(
	form: Readonly<EventPromotionPreferenceForm>,
): EventPromotionPreferenceForm {
	return {
		promoDate: form.promoDate,
		audience: form.audience,
		purpose: form.purpose.trim(),
		tone: form.tone.trim(),
		callToAction: form.callToAction.trim(),
	};
}

function isSameBrief(
	form: Readonly<EventPromotionPreferenceForm>,
	saved: Readonly<EventPromotionPreferenceForm>,
) {
	return (
		form.promoDate === saved.promoDate &&
		form.audience === saved.audience &&
		form.purpose === saved.purpose &&
		form.tone === saved.tone &&
		form.callToAction === saved.callToAction
	);
}

function revisionsLeftLabel(count: RevisionsRemaining) {
	return count === 1 ? "1 revision left" : `${count} revisions left`;
}

async function loadPromotionPage(eventId: string): Promise<LoadState> {
	if (!isUuid(eventId)) return { status: "not_found" };

	const eventRequest = fetchEventInformation(eventId);
	// Settled here so a failure in these requests cannot hide the event result.
	const promotionRequests = Promise.allSettled([
		fetchPreferences(eventId),
		fetchPromotions(eventId),
	]);

	const eventResult = await eventRequest;
	switch (eventResult.status) {
		case "unauthorized":
		case "not_found":
			return eventResult;
		case "error":
			return { ...eventResult, eventInformation: null };
		case "loaded":
			break;
	}
	const { eventInformation } = eventResult;

	const [preferenceOutcome, promotionsOutcome] = await promotionRequests;
	if (preferenceOutcome.status === "rejected") throw preferenceOutcome.reason;
	if (promotionsOutcome.status === "rejected") throw promotionsOutcome.reason;
	const preferenceResult = preferenceOutcome.value;
	const promotionsResult = promotionsOutcome.value;

	if (
		preferenceResult.status === "unauthorized" ||
		promotionsResult.status === "unauthorized"
	) {
		return { status: "unauthorized" };
	}
	if (preferenceResult.status === "error") {
		return { ...preferenceResult, eventInformation };
	}
	if (promotionsResult.status === "error") {
		return { ...promotionsResult, eventInformation };
	}

	return {
		status: "ready",
		eventInformation,
		preferences:
			preferenceResult.status === "loaded"
				? preferenceResult.preferences
				: null,
		latestPromotion: promotionsResult.promotions[0] ?? null,
	};
}

function usePromotionPage(eventId: string) {
	const [loadState, setLoadState] = useState<LoadState>({ status: "loading" });

	useEffect(() => {
		let isStale = false;
		setLoadState({ status: "loading" });

		loadPromotionPage(eventId)
			.catch((error: unknown): LoadState => {
				console.error("Failed to load promo brief:", error);
				return {
					status: "error",
					message: "Could not load the promo brief.",
					eventInformation: null,
				};
			})
			.then((next) => {
				if (!isStale) setLoadState(next);
			});

		return () => {
			isStale = true;
		};
	}, [eventId]);

	return { loadState };
}

type RetryButtonProps = Readonly<{
	isDisabled: boolean;
	onClick: () => void;
}>;

function RetryButton({ isDisabled, onClick }: RetryButtonProps) {
	return (
		<button
			type="button"
			disabled={isDisabled}
			onClick={onClick}
			className="rounded border border-line px-3 py-1 text-sm font-semibold text-fg disabled:opacity-60"
		>
			Retry
		</button>
	);
}

type PromoteContainerProps = Readonly<{
	eventId: string;
}>;

export function PromotePage() {
	const { eventId = "" } = useParams();
	// Remounting per event drops the previous event's draft and pending actions.
	return <PromoteContainer key={eventId} eventId={eventId} />;
}

function PromoteContainer({ eventId }: PromoteContainerProps) {
	const { loadState } = usePromotionPage(eventId);
	const [form, setForm] = useState<EventPromotionPreferenceForm>(defaultForm);
	const [savedBrief, setSavedBrief] =
		useState<EventPromotionPreferenceForm | null>(null);
	// Bumped only when a saved brief replaces the form, so the dropdowns remount
	// and re-read each string. Edits keep the same key and preserve an Other draft.
	const [formRevision, setFormRevision] = useState(0);
	const [saveState, setSaveState] = useState<SaveState>(IDLE);
	const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
	const [generateState, setGenerateState] = useState<GenerateState>(IDLE);
	const [draft, setDraft] = useState<PromoDraft | null>(null);
	const [revisionsRemaining, setRevisionsRemaining] =
		useState<RevisionsRemaining>(MAX_REVISIONS);
	const [revisionInstruction, setRevisionInstruction] = useState("");
	const [reviseState, setReviseState] = useState<ReviseState>(IDLE);
	const [sendState, setSendState] = useState<SendState>(IDLE);
	const [hasLostSession, setHasLostSession] = useState(false);

	function applyPreferencesToForm(
		preferences: Readonly<EventPromotionPreferenceForm>,
	) {
		setForm(preferences);
		setSavedBrief(preferences);
		setFormRevision((revision) => revision + 1);
	}

	useEffect(() => {
		if (loadState.status !== "ready") return;
		if (loadState.preferences) applyPreferencesToForm(loadState.preferences);
		setDraft(loadState.latestPromotion);
		setRevisionsRemaining(MAX_REVISIONS);
	}, [loadState]);

	const eventInformation =
		loadState.status === "ready" || loadState.status === "error"
			? loadState.eventInformation
			: null;
	const missingEventDetails =
		loadState.status === "ready"
			? getMissingEventDetails(loadState.eventInformation)
			: [];
	const isSaving = saveState.status === "saving";
	const isGenerating = generateState.status === "generating";
	const isRevising = reviseState.status === "revising";
	const isSending = sendState.status === "sending";
	const isDraftBusy = isGenerating || isRevising || isSending;
	const isBusy = isDraftBusy || isSaving;
	const isSent = Boolean(draft?.sentDate);
	const canGenerate =
		loadState.status === "ready" && missingEventDetails.length === 0 && !isBusy;
	const canEditRevision = !isSent && !isDraftBusy && revisionsRemaining > 0;
	const trimmedRevisionInstruction = revisionInstruction.trim();
	const canRevise =
		draft !== null && canEditRevision && trimmedRevisionInstruction !== "";
	const canSend = draft !== null && !isSent && !isDraftBusy;

	function updateForm(changes: Partial<EventPromotionPreferenceForm>) {
		setForm((previous) => ({ ...previous, ...changes }));
	}

	async function saveBrief(): Promise<boolean> {
		const preferences = trimPreferences(form);

		const formErrors = Object.fromEntries(
			Object.entries(preferences)
				.filter(([, value]) => !value)
				.map(([field]) => [field, "Required"]),
		);
		if (Object.keys(formErrors).length > 0) {
			setFieldErrors(formErrors);
			setSaveState({ status: "error", message: "Fix the highlighted fields." });
			return false;
		}

		setFieldErrors({});
		setSaveState({ status: "saving" });

		try {
			const result = await savePreferences({ eventId, preferences });
			switch (result.status) {
				case "unauthorized":
					setHasLostSession(true);
					return false;
				case "invalid":
					setFieldErrors(result.fields);
					setSaveState({ status: "error", message: result.message });
					return false;
				case "error":
					setSaveState({ status: "error", message: result.message });
					return false;
				case "saved":
					applyPreferencesToForm(result.preferences);
					setSaveState({ status: "saved", message: "Brief saved." });
					return true;
			}
		} catch {
			setSaveState({
				status: "error",
				message: "Could not save the promo brief.",
			});
			return false;
		}
	}

	async function handleSave(event: FormEvent) {
		event.preventDefault();
		await saveBrief();
	}

	async function handleGenerate() {
		if (!canGenerate) return;

		setGenerateState({ status: "generating" });
		setReviseState(IDLE);
		setSendState(IDLE);

		try {
			const isBriefUnchanged =
				savedBrief !== null && isSameBrief(trimPreferences(form), savedBrief);
			if (isBriefUnchanged) {
				setFieldErrors({});
				if (saveState.status === "error") setSaveState(IDLE);
			}
			const isSaved = isBriefUnchanged || (await saveBrief());
			if (!isSaved) {
				setGenerateState({
					status: "error",
					message: "Save the brief before generating.",
				});
				return;
			}

			const result = await generatePromotion(eventId);
			switch (result.status) {
				case "unauthorized":
					setHasLostSession(true);
					return;
				case "missing": {
					const labels = Object.keys(result.fields).map(eventDetailLabel);
					setGenerateState({
						status: "error",
						message:
							labels.length > 0
								? missingEventDetailsMessage(labels)
								: result.message,
					});
					return;
				}
				case "error":
					setGenerateState({ status: "error", message: result.message });
					return;
				case "generated":
					setDraft(result.draft);
					setRevisionsRemaining(MAX_REVISIONS);
					setRevisionInstruction("");
					setGenerateState(IDLE);
					return;
			}
		} catch {
			setGenerateState({
				status: "error",
				message: "Could not generate the promotion draft. Retry.",
			});
		}
	}

	async function handleRevise() {
		if (!draft || !canRevise) return;

		setReviseState({ status: "revising" });
		setSendState(IDLE);

		try {
			const result = await revisePromotion({
				eventId,
				promotionId: draft.id,
				revision: {
					revisionInstruction: trimmedRevisionInstruction,
					revisionsRemaining,
				},
			});
			switch (result.status) {
				case "unauthorized":
					setHasLostSession(true);
					return;
				case "not_allowed":
					setRevisionsRemaining(0);
					setReviseState({ status: "conflict", message: result.message });
					return;
				case "conflict":
					setReviseState({ status: "conflict", message: result.message });
					return;
				case "error":
					setReviseState({ status: "error", message: result.message });
					return;
				case "revised":
					setDraft(result.draft);
					setRevisionsRemaining(NEXT_REVISIONS_REMAINING[revisionsRemaining]);
					setReviseState(IDLE);
					return;
			}
		} catch {
			setReviseState({
				status: "error",
				message: "Could not revise the promotion draft. Retry.",
			});
		}
	}

	async function handleMarkSent() {
		if (!draft || !canSend) return;

		setSendState({ status: "sending" });
		setReviseState(IDLE);

		try {
			const result = await sendPromotion({ eventId, promotionId: draft.id });
			switch (result.status) {
				case "unauthorized":
					setHasLostSession(true);
					return;
				case "conflict":
					setSendState({ status: "conflict", message: result.message });
					return;
				case "error":
					setSendState({ status: "error", message: result.message });
					return;
				case "sent":
					setDraft(result.promotion);
					setSendState(IDLE);
					return;
			}
		} catch {
			setSendState({
				status: "error",
				message: "Could not mark the promotion as sent.",
			});
		}
	}

	if (hasLostSession || loadState.status === "unauthorized") {
		return (
			<section>
				<h1>Promote</h1>
				<SignInPrompt />
			</section>
		);
	}

	if (loadState.status === "not_found") {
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
					<h1 className="mb-0">
						Promote · {eventInformation?.name ?? "Event"}
					</h1>
				</div>
			</div>

			<div className="grid gap-6 lg:grid-cols-2">
				<div className="grid gap-6">
					<form
						onSubmit={handleSave}
						className="rounded border border-line bg-surface p-4"
						noValidate
					>
						<h2 className="mt-0">Brief</h2>

						{loadState.status === "loading" && (
							<p className="text-muted">Loading brief…</p>
						)}
						{loadState.status === "error" && (
							<p className="text-accent" role="status">
								{loadState.message}
							</p>
						)}

						<Dropdown
							variant="presets"
							label="Audience"
							isRequired
							presets={PROMO_AUDIENCES}
							value={form.audience}
							onChange={(audience) => updateForm({ audience })}
							error={fieldErrors.audience ?? null}
						/>

						<Dropdown
							key={`purpose-${formRevision}`}
							variant="other"
							label="Purpose"
							isRequired
							presets={PROMO_PURPOSES}
							otherOption={OTHER_OPTION}
							initialValue={form.purpose}
							onChange={(purpose) => updateForm({ purpose })}
							error={fieldErrors.purpose ?? null}
							customLabel="Custom purpose"
							placeholder="Describe the purpose"
						/>

						<Dropdown
							key={`tone-${formRevision}`}
							variant="other"
							label="Tone"
							isRequired
							presets={PROMO_TONES}
							otherOption={OTHER_OPTION}
							initialValue={form.tone}
							onChange={(tone) => updateForm({ tone })}
							error={fieldErrors.tone ?? null}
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
								onChange={(event) =>
									updateForm({ callToAction: event.target.value })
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
								onChange={(event) =>
									updateForm({ promoDate: event.target.value })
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
								disabled={isBusy}
								className="rounded bg-primary px-4 py-2 font-semibold text-primary-fg hover:opacity-90 disabled:opacity-60"
							>
								{isSaving ? "Saving…" : "Save brief"}
							</button>
							<button
								type="button"
								disabled={!canGenerate}
								onClick={() => void handleGenerate()}
								className="rounded border border-line px-4 py-2 font-semibold text-fg hover:opacity-90 disabled:opacity-60"
							>
								{isGenerating ? "Generating…" : "Generate"}
							</button>
						</div>
						{missingEventDetails.length > 0 && (
							<p className="mb-0 mt-3 text-accent" role="status">
								{missingEventDetailsMessage(missingEventDetails)}{" "}
								{hasStarted(eventInformation?.startsAt) ? (
									"Event details can no longer be changed."
								) : (
									<Link to={`/events/${eventId}/edit`}>Update the event</Link>
								)}
							</p>
						)}
						{isGenerating && (
							<p className="mb-0 mt-3 text-muted" role="status">
								Generating promotion draft…
							</p>
						)}
						{generateState.status === "error" && (
							<p className="mb-0 mt-3 text-accent" role="status">
								{generateState.message}{" "}
								<RetryButton
									isDisabled={isBusy}
									onClick={() => void handleGenerate()}
								/>
							</p>
						)}
						{(saveState.status === "saved" || saveState.status === "error") && (
							<p
								className={`mb-0 mt-3 ${
									saveState.status === "error" ? "text-accent" : "text-muted"
								}`}
								role="status"
							>
								{saveState.message}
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
					{draft && !isGenerating ? (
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
								{draft.sentDate ? (
									<p className="mb-0 text-sm text-muted" role="status">
										Marked as sent on {formatSentStamp(draft.sentDate)}.
										Generate again to start another wave.
									</p>
								) : (
									<p className="mb-0 text-sm text-muted" role="status">
										{revisionsLeftLabel(revisionsRemaining)}. Copy this email
										yourself, then mark it as sent. We do not send mail.
									</p>
								)}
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
											onChange={(event) =>
												setRevisionInstruction(event.target.value)
											}
											disabled={!canEditRevision}
										/>
										<button
											type="button"
											disabled={!canRevise}
											onClick={() => void handleRevise()}
											className="shrink-0 rounded border border-line px-4 py-2 font-semibold text-fg hover:opacity-90 disabled:opacity-60"
										>
											{isRevising ? "Improving…" : "Improve"}
										</button>
									</div>
								</div>
								<div className="flex flex-wrap gap-2">
									<button
										type="button"
										onClick={() => setRevisionInstruction("Shorter")}
										disabled={!canEditRevision}
										className="rounded border border-line px-3 py-1 text-sm font-semibold text-fg hover:opacity-90 disabled:opacity-60"
									>
										Shorter
									</button>
									<button
										type="button"
										onClick={() => setRevisionInstruction("Friendlier")}
										disabled={!canEditRevision}
										className="rounded border border-line px-3 py-1 text-sm font-semibold text-fg hover:opacity-90 disabled:opacity-60"
									>
										Friendlier
									</button>
								</div>
								<div className="flex flex-wrap items-center gap-3">
									<button
										type="button"
										disabled={!canSend}
										onClick={() => void handleMarkSent()}
										className="rounded bg-primary px-4 py-2 font-semibold text-primary-fg hover:opacity-90 disabled:opacity-60"
									>
										{isSending ? "Marking as sent…" : "Mark as sent"}
									</button>
								</div>
								{isSending && (
									<p className="mb-0 text-muted" role="status">
										Marking this promotion as sent…
									</p>
								)}
								{sendState.status === "conflict" && (
									<p className="mb-0 text-accent" role="status">
										{sendState.message}
									</p>
								)}
								{sendState.status === "error" && (
									<p className="mb-0 text-accent" role="status">
										{sendState.message}{" "}
										<RetryButton
											isDisabled={isBusy}
											onClick={() => void handleMarkSent()}
										/>
									</p>
								)}
								{isRevising && (
									<p className="mb-0 text-muted" role="status">
										Improving promotion draft…
									</p>
								)}
								{reviseState.status === "conflict" && (
									<p className="mb-0 text-accent" role="status">
										{reviseState.message}
									</p>
								)}
								{reviseState.status === "error" && (
									<p className="mb-0 text-accent" role="status">
										{reviseState.message}{" "}
										<RetryButton
											isDisabled={isBusy || !canRevise}
											onClick={() => void handleRevise()}
										/>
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
