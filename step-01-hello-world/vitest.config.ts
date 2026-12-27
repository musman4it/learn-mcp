import { cloudflareTest } from "@cloudflare/vitest-plugin";
import { defineConfig } from "vite-plus";

export default defineConfig({
	plugins: [cloudflareTest({ config: true })],
	test: {
		// The first test can wait a few seconds for the local Workers runtime to start.
		testTimeout: 20_000,
	},
});
