import { Outlet } from "react-router";
import { Footer } from "./Footer";
import { Header } from "./Header";
import { SessionActivityTracker } from "./SessionActivityTracker";

export function Layout() {
	return (
		<>
			<SessionActivityTracker />
			<Header />
			<main className="mx-auto w-full max-w-6xl flex-1 px-4 py-10">
				<Outlet />
			</main>
			<Footer />
		</>
	);
}
