import { cpSync, mkdirSync } from "node:fs";
import { resolve } from "node:path";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

function copyExtensionAssets() {
  return {
    name: "copy-extension-assets",
    closeBundle() {
      const outDir = resolve(import.meta.dirname, "dist-extension");
      mkdirSync(outDir, { recursive: true });
      cpSync(resolve(import.meta.dirname, "extension"), outDir, { recursive: true });
    },
  };
}

export default defineConfig({
  plugins: [react(), copyExtensionAssets()],
  define: {
    "process.env.NODE_ENV": JSON.stringify("production"),
    // The extension uses the live backend. To test with a local one, set
    // VITE_API_BASE_URL=http://localhost:8000 in the terminal before building.
    "import.meta.env.VITE_API_BASE_URL": JSON.stringify(
      process.env.VITE_API_BASE_URL || "https://lokvani-cipher-api.onrender.com"
    ),
  },
  build: {
    outDir: "dist-extension",
    emptyOutDir: true,
    lib: {
      entry: resolve(import.meta.dirname, "src/extension/content.tsx"),
      name: "LokVaniWidget",
      formats: ["iife"],
      fileName: () => "content.js",
    },
  },
});
