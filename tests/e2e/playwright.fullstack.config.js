import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: ".",
  testMatch: "fullstack.spec.js",
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  reporter: "list",
  timeout: 120_000,
  use: {
    baseURL: process.env.MELIO_BASE_URL || "http://localhost:5500",
    browserName: "chromium",
    headless: true,
    trace: "retain-on-failure"
  }
});
