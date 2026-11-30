import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// Al compilar, la interfaz va a wwwroot del servidor: lo sirve la propia app, sin CDN.
export default defineConfig({
  plugins: [react()],
  build: { outDir: "../SolarisBi.Web/wwwroot", emptyOutDir: true },
  server: { port: 5173, proxy: { "/api": "http://localhost:5180" } },
});
