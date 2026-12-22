import type { RouteObject } from "react-router";
import { Layout } from "./layout/Layout";
import { EditEventPage } from "./pages/EditEventPage";
import { EventPage } from "./pages/EventPage";
import { EventResultsPage } from "./pages/EventResultsPage";
import { EventsPage } from "./pages/EventsPage";
import { Landing } from "./pages/Landing";
import { NewEventPage } from "./pages/NewEventPage";
import { NotFound } from "./pages/NotFound";
import { PromotePage } from "./pages/PromotePage";
import { ResultsPage } from "./pages/ResultsPage";
import { SignInPage } from "./pages/SignInPage";

// Screen map from docs/wireframes.md. Every page renders inside <Layout />.
export const routes: RouteObject[] = [
	{
		element: <Layout />,
		children: [
			{ index: true, element: <Landing /> },
			{ path: "sign-in", element: <SignInPage /> },
			{ path: "events", element: <EventsPage /> },
			{ path: "events/new", element: <NewEventPage /> },
			{ path: "events/:eventId/edit", element: <EditEventPage /> },
			{ path: "events/:eventId", element: <EventPage /> },
			{ path: "events/:eventId/promote", element: <PromotePage /> },
			{ path: "events/:eventId/results", element: <EventResultsPage /> },
			{ path: "results", element: <ResultsPage /> },
			{ path: "*", element: <NotFound /> },
		],
	},
];
