import { createBrowserRouter, RouterProvider } from "react-router";
import { routes } from "./routes";
import "./styles.css";

const router = createBrowserRouter(routes);

export function App() {
	return <RouterProvider router={router} />;
}
