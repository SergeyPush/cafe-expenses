// Separate from vite.config.ts so tests don't load the dev API plugin / Tailwind
import { defineConfig } from "vitest/config";

// Fixed timezone so local-date tests (todayLocal) behave like in Kyiv; set before workers spawn
process.env.TZ = "Europe/Kyiv";

export default defineConfig({
  test: {
    include: ["tests/**/*.test.ts"],
    environment: "node",
    restoreMocks: true,
  },
});
