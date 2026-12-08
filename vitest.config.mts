import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: { alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) } },
  test: {
    coverage: {
      provider: "v8",
      // Unit coverage of the logic: money, splits, settlement, itinerary, analytics and the AI guard
      // code. Firestore code (lib/data, demo seed, AI client) is covered by the emulator integration tests.
      include: ["src/lib/**/*.ts", "src/app/api/**/*.ts"],
      exclude: [
        "**/*.test.ts",
        "src/lib/db.ts",
        "src/lib/data/**",
        "src/lib/demo-seed.ts",
        "src/lib/ai-client.ts",
        "src/lib/firebase.ts",
        "src/lib/types.ts",
      ],
      reporter: ["text-summary", "text"],
    },
  },
});
