// Separate from vite.config.ts so tests don't load the dev API plugin / Tailwind
import { defineConfig } from "vitest/config";

// Fixed timezone so local-date tests (todayLocal) behave like in Kyiv; set before workers spawn
process.env.TZ = "Europe/Kyiv";

export default defineConfig({
  // React 17+ JSX transform for component tests (no `import React` needed)
  esbuild: { jsx: "automatic" },
  test: {
    include: ["tests/**/*.test.{ts,tsx}"],
    environment: "node", // component tests switch to jsdom via file comment
    restoreMocks: true,
  },
});
