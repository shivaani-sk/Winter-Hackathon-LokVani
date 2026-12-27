import { cpSync, mkdirSync } from "node:fs";
import { resolve } from "node:path";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

function copyExtensionAssets() {
  return {
    name: "copy-extension-assets",
    closeBundle() {
      const outDir = resolve(__dirname, "dist-extension");
      mkdirSync(outDir, { recursive: true });
      cpSync(resolve(__dirname, "extension"), outDir, { recursive: true });
    },
  };
}

export default defineConfig({
  plugins: [react(), copyExtensionAssets()],
  define: {
    "process.env.NODE_ENV": JSON.stringify("production"),
  },
  build: {
    outDir: "dist-extension",
    emptyOutDir: true,
    lib: {
      entry: resolve(__dirname, "src/extension/content.tsx"),
      name: "LokVaniWidget",
      formats: ["iife"],
      fileName: () => "content.js",
    },
    rollupOptions: {
      output: {
        inlineDynamicImports: true,
      },
    },
  },
});
