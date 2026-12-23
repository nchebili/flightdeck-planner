import { defineConfig, devices } from '@playwright/test'
export default defineConfig({
  testDir:'./e2e',
  fullyParallel:false,
  workers:1,
  timeout:30_000,
  use:{baseURL:'http://127.0.0.1:4173',trace:'retain-on-failure',...devices['Desktop Chrome'],launchOptions:process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{}},
  webServer:{command:'npm run dev -- --port 4173 --strictPort',url:'http://127.0.0.1:4173',reuseExistingServer:false,timeout:30_000},
})
