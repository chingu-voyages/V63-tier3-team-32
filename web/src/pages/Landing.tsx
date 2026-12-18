import { Link } from "react-router";

const features = [
	{
		title: "Track attendees",
		text: "Add the people who register, search them by name or registration ID, and see where they heard about the event.",
	},
	{
		title: "Check in at the door",
		text: "One click checks a guest in, one click undoes it. Attendance updates as people arrive.",
	},
	{
		title: "Know what worked",
		text: "Attendance rate, result against your target, revenue and turnout by source, with an AI summary and promotion drafts.",
	},
];

const steps = ["Create", "Promote", "Check in", "Analyse"];

export function Landing() {
	return (
		<>
			<section className="py-8 text-center">
				<h1>Welcome to Event Planner</h1>
				<p className="mx-auto max-w-2xl text-lg text-muted">
					Plan events and know what worked. Track attendees, check them in on
					the day, then get your figures and an AI summary of the results.
				</p>
				<Link
					to="/sign-in"
					className="inline-block rounded bg-primary px-6 py-2 font-semibold text-primary-fg no-underline hover:opacity-90"
				>
					Try as guest
				</Link>
			</section>

			<section aria-label="Features" className="my-8 grid gap-4 sm:grid-cols-3">
				{features.map((feature) => (
					<article
						key={feature.title}
						className="rounded border border-line bg-surface p-4"
					>
						<h2>{feature.title}</h2>
						<p className="mb-0 text-muted">{feature.text}</p>
					</article>
				))}
			</section>

			<section className="text-center">
				<h2>How it works</h2>
				<ol className="m-0 flex list-none flex-wrap justify-center gap-2 p-0">
					{steps.map((step, index) => (
						<li key={step} className="flex items-center gap-2">
							{index > 0 && <span aria-hidden="true">→</span>}
							<span className="rounded-full border border-line bg-surface px-3 py-1">
								{index + 1}. {step}
							</span>
						</li>
					))}
				</ol>
			</section>
		</>
	);
}
