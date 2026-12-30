import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

export default defineConfig({
	plugins: [react(), tailwindcss()],
	server: {
		proxy: { "/api": "http://localhost:3000" },
	},
	test: {
		environment: "happy-dom",
		globals: false,
		env: {
			VITE_HCAPTCHA_SITE_KEY: "10000000-ffff-ffff-ffff-000000000001",
		},
	},
});
