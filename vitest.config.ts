import { defineConfig } from "vitest/config";

// biome-ignore lint/style/noDefaultExport: Vitest discovers this conventional default-exported config.
export default defineConfig({
	test: {
		globalSetup: ["./scripts/vitest-global-setup.mjs"],
		include: ["packages/**/*.test.ts", "plugins/**/*.test.ts", "tools/release/**/*.test.ts"],
		exclude: ["**/node_modules/**", "**/dist/**", "**/*.performance.test.ts", "# REFERENCE/**"],
		environment: "node",
		// Threads share one table of open files. On Windows a thread that opened the console (`terminalSize`) closes that
		// file number again when it ends, and by then another thread's file may have it: EBADF in an unrelated test.
		pool: process.platform === "win32" ? "forks" : "threads",
		maxWorkers: 4,
		isolate: true,
		passWithNoTests: false,
		// A loaded Windows runner runs hook and state tests several times slower; a test's own limit still wins.
		...(process.platform === "win32" ? { testTimeout: 60_000, hookTimeout: 60_000 } : {}),
	},
});
