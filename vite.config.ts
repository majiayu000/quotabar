import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// @ts-expect-error process is a nodejs global
const host = process.env.TAURI_DEV_HOST;

// https://vite.dev/config/
export default defineConfig(async () => ({
  plugins: [react()],

  // Vite options tailored for Tauri development and only applied in `tauri dev` or `tauri build`
  //
  // 1. prevent Vite from obscuring rust errors
  clearScreen: false,
  build: {
    // Vite 8 raised its default to Safari 16.4 and then writes CSS breakpoints as
    // `(width<=850px)`, which older macOS web views drop. Keep the Vite 7 targets.
    target: ["chrome107", "edge107", "firefox104", "safari16"],
    // The new default minifier removes `backdrop-filter` when the rule also has
    // the -webkit- form, which turns the blur off on Windows and Linux.
    cssMinify: "esbuild",
  },
  // 2. tauri expects a fixed port, fail if that port is not available
  server: {
    port: 1420,
    strictPort: true,
    host: host || false,
    hmr: host
      ? {
          protocol: "ws",
          host,
          port: 1421,
        }
      : undefined,
    watch: {
      // 3. tell Vite to ignore watching `src-tauri`
      ignored: ["**/src-tauri/**"],
    },
  },
}));
