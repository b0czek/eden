import path from "node:path";
import solidPlugin from "vite-plugin-solid";
import { configDefaults, defineConfig } from "vitest/config";

export default defineConfig({
  plugins: [solidPlugin()],
  optimizeDeps: {
    exclude: ["solid-icons"],
  },
  base: "./",
  server: {
    port: 3004,
    strictPort: true,
  },
  build: {
    target: "esnext",
    outDir: "dist",
    emptyOutDir: true,
  },
  resolve: {
    conditions: ["development", "browser"],
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
  },
  test: {
    environment: "jsdom",
    exclude: [...configDefaults.exclude, "**/*.electron.spec.ts"],
    clearMocks: true,
    setupFiles: ["./src/test/setup.ts"],
    server: {
      deps: {
        inline: ["solid-icons"],
      },
    },
  },
});
