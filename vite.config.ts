import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

export default defineConfig({
  plugins: [react()],
  // The Content-Security-Policy allows no data: URLs.
  build: { assetsInlineLimit: 0 },
});
