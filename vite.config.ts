import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { loadEnv } from "vite";
import { defineConfig } from "vitest/config";

export default defineConfig(({ mode }) => {
  // The Tauri CLI sets this address when the app runs on a phone.
  const { TAURI_DEV_HOST: devHost } = loadEnv(mode, ".", "TAURI_");

  return {
    plugins: [react(), tailwindcss()],
    resolve: { tsconfigPaths: true },
    clearScreen: false,
    server: {
      // Must match devUrl in src-tauri/tauri.conf.json.
      port: 1420,
      strictPort: true,
      host: devHost || "localhost",
      watch: { ignored: ["**/src-tauri/**"] },
    },
    test: { environment: "happy-dom" },
  };
});
