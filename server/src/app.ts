import { Hono } from "hono";
import { eventsRoute } from "./routes/events.js";
import { figuresRoute } from "./routes/figures.js";
import { healthRoute } from "./routes/health.js";
import { promoBriefRoute } from "./routes/promo-briefs.js";
import { promotionsRoute } from "./routes/promotions.js";
import { registrationsRoute } from "./routes/registrations.js";

// Each .route() call mounts a router. Keep chaining so AppType includes every route.
const app = new Hono()
	.route("/api/health", healthRoute)
	.route("/api/events", eventsRoute)
	.route("/api/events/:eventId/registrations", registrationsRoute)
	.route("/api/events/:eventId/figures", figuresRoute)
	.route("/api/events/:eventId/promo-brief", promoBriefRoute)
	.route("/api/events/:eventId/promotions", promotionsRoute);

export type AppType = typeof app;
export default app;
