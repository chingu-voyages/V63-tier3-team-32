import HCaptcha from "@hcaptcha/react-hcaptcha";
import { useEffect, useRef, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router";
import { safeReturnTo } from "../auth";
import { getSupabaseClient } from "../supabase";

type SignInStatus = "verifying" | "signed_out" | "signing_in" | "signed_in";

const sitekey = import.meta.env.VITE_HCAPTCHA_SITE_KEY as string | undefined;

export function SignInPage() {
	const navigate = useNavigate();
	const [searchParams] = useSearchParams();
	const returnTo = safeReturnTo(searchParams.get("returnTo"));
	const [status, setStatus] = useState<SignInStatus>("verifying");
	const [errorMessage, setErrorMessage] = useState<string | null>(null);
	const [captchaToken, setCaptchaToken] = useState<string>();
	const captcha = useRef<HCaptcha>(null);

	useEffect(() => {
		let ignore = false;

		async function loadSession() {
			const { data, error } = await getSupabaseClient().auth.getSession();
			if (ignore) return;

			if (error) {
				setErrorMessage(error.message);
				setStatus("signed_out");
				return;
			}

			setStatus(data.session ? "signed_in" : "signed_out");
		}

		loadSession();

		return () => {
			ignore = true;
		};
	}, []);

	async function continueAsGuest() {
		if (!captchaToken) {
			setErrorMessage("Complete the CAPTCHA before continuing.");
			return;
		}

		setStatus("signing_in");
		setErrorMessage(null);

		const { data, error } = await getSupabaseClient().auth.signInAnonymously({
			options: { captchaToken },
		});

		captcha.current?.resetCaptcha();
		setCaptchaToken(undefined);

		if (error) {
			setErrorMessage(error.message);
			setStatus("signed_out");
			return;
		}

		if (!data.session) {
			setStatus("signed_out");
			setErrorMessage("Sign-in did not return a session.");
			return;
		}

		setStatus("signed_in");
		navigate(returnTo);
	}

	return (
		<section className="mx-auto max-w-md py-8 text-center">
			<h1>Sign in</h1>
			<p className="text-muted">
				Continue as a guest to try Event Planner. Your session is temporary and
				expires after a day.
			</p>

			{status === "verifying" && (
				<p className="text-muted" role="status">
					Verifying session…
				</p>
			)}

			{(status === "signed_out" || status === "signing_in") && (
				<div className="flex flex-col items-center gap-4">
					{sitekey ? (
						<HCaptcha
							ref={captcha}
							sitekey={sitekey}
							onVerify={(token) => {
								setCaptchaToken(token);
							}}
						/>
					) : (
						<p className="text-accent" role="alert">
							VITE_HCAPTCHA_SITE_KEY is not set.
						</p>
					)}

					<button
						type="button"
						onClick={continueAsGuest}
						disabled={status === "signing_in" || !captchaToken}
						className="rounded bg-primary px-6 py-2 font-semibold text-primary-fg hover:opacity-90 disabled:opacity-60"
					>
						{status === "signing_in" ? "Signing in…" : "Continue as guest"}
					</button>
				</div>
			)}

			{status === "signed_in" && (
				<div>
					<p className="text-muted" role="status">
						You are signed in as a guest.
					</p>
					<Link
						to={returnTo}
						className="inline-block rounded bg-primary px-6 py-2 font-semibold text-primary-fg no-underline hover:opacity-90"
					>
						Continue
					</Link>
				</div>
			)}

			{errorMessage && (
				<p className="mt-3 text-accent" role="alert">
					{errorMessage}
				</p>
			)}
		</section>
	);
}
