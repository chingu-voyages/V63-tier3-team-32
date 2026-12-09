import { Link } from "react-router";

export function NotFound() {
	return (
		<section className="py-8 text-center">
			<h1>Page not found</h1>
			<p className="text-muted">This page does not exist or has moved.</p>
			<Link to="/">Return to Home</Link>
		</section>
	);
}
