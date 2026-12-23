import { Link, useLocation } from "react-router";

export function SignInPrompt({ message }: { message?: string }) {
	const location = useLocation();
	const returnTo = encodeURIComponent(location.pathname);
	return (
		<div className="rounded border border-line bg-surface p-4">
			<p className="mt-0">{message ?? "Please sign in to continue."}</p>
			<Link
				to={`/sign-in?returnTo=${returnTo}`}
				className="inline-block rounded bg-primary px-4 py-1.5 font-semibold text-primary-fg no-underline hover:opacity-90"
			>
				Sign in
			</Link>
		</div>
	);
}
