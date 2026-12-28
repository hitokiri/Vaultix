import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";

// Vite 8 no resuelve imports relativos fuera de la raíz del proyecto, así que
// docs/ (manuales de usuario) se importa vía el alias @docs con ruta absoluta.
const repoRoot = fileURLToPath(new URL("../..", import.meta.url));
const docsDir = fileURLToPath(new URL("../../docs", import.meta.url));

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: { "@docs": docsDir },
  },
  server: {
    port: 1420,
    strictPort: true,
    fs: {
      // la raíz del repo cubre la app, docs/ y node_modules hoisted del workspace
      allow: [repoRoot],
    },
  },
  test: {
    environment: "jsdom",
    setupFiles: ["./src/test/setup.ts"],
    globals: true,
    server: {
      deps: {
        // sin esto, vitest externaliza los .md?raw de docs/ y Node los resuelve contra el cwd
        inline: [/docs[\\/]MANUAL-USUARIO/],
      },
    },
    coverage: {
      provider: "v8",
      reporter: ["text", "lcov", "html"],
      include: ["src/**/*.{ts,tsx}"],
      exclude: ["src/**/*.test.{ts,tsx}", "src/test/**"],
    },
  },
});
