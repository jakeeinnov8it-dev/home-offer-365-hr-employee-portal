import { defineConfig } from "@playwright/test";
import base from "./playwright.config";

// Run after npm run build to check actual production routing/cache behavior.
export default defineConfig({
  ...base,
  use: { ...base.use, baseURL: "http://127.0.0.1:3100" },
  webServer: {
    command:
      "node node_modules/next/dist/bin/next start --hostname 127.0.0.1 --port 3100",
    url: "http://127.0.0.1:3100/sign-in",
    reuseExistingServer: false,
    timeout: 120000,
    env: { NEXT_TELEMETRY_DISABLED: "1", NODE_USE_SYSTEM_CA: "1" },
  },
});
