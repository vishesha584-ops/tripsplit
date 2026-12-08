import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: { alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) } },
  test: {
    coverage: {
      provider: "v8",
      // The deterministic core: money, splits, settlement, itinerary, geo and the AI guard code.
      include: ["src/lib/**/*.ts", "src/app/api/**/*.ts"],
      exclude: ["**/*.test.ts", "src/lib/db.ts", "src/lib/demo-seed.ts", "src/lib/firebase.ts", "src/lib/types.ts"],
      reporter: ["text-summary", "text"],
    },
  },
});
