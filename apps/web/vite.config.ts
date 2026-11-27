import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  // Root base: BrowserRouter routes are absolute, so a relative base never supported sub-path hosting, and it made the
  // built index.html request ./assets/... from deep links such as /assignments/:id (blank page; SW registered at the wrong path).
  base: "/",
  build: { outDir: "dist", emptyOutDir: true, chunkSizeWarningLimit: 650 },
});
