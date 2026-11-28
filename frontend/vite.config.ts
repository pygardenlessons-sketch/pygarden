import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  worker: {
    format: "es", // Worker із Pyodide — це ES-модуль
  },
  server: {
    // Локально запити /api пересилаються на бекенд (uvicorn або Docker на порту 8000).
    // Так сайт і API для браузера — одна адреса, і cookie входу працює без CORS.
    proxy: {
      "/api": "http://localhost:8000",
    },
  },
});
