import { Link, NavLink } from "react-router";

const navLinkClass =
	"inline-block rounded px-2 py-1 text-muted no-underline hover:text-fg aria-[current=page]:font-semibold aria-[current=page]:text-fg aria-[current=page]:shadow-[inset_0_-2px_0_var(--color-accent)]";

export function Header() {
	return (
		<header className="border-b border-line bg-surface">
			<div className="mx-auto flex w-full max-w-6xl flex-wrap items-center justify-between gap-2 px-4 py-4">
				<Link className="text-lg font-bold text-fg no-underline" to="/">
					Event Planner
				</Link>
				<nav>
					<ul className="m-0 flex list-none gap-2 p-0">
						<li>
							<NavLink end to="/" className={navLinkClass}>
								Home
							</NavLink>
						</li>
						<li>
							<NavLink to="/events" className={navLinkClass}>
								Events
							</NavLink>
						</li>
						<li>
							<NavLink to="/results" className={navLinkClass}>
								Results
							</NavLink>
						</li>
					</ul>
				</nav>
			</div>
		</header>
	);
}
