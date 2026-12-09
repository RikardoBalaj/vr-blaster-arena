import { defineConfig } from "vite";
import basicSsl from "@vitejs/plugin-basic-ssl";

export default defineConfig(({ mode }) => {
  const questBrowserMode = mode === "quest";

  return {
    plugins: questBrowserMode ? [basicSsl()] : [],
    server: {
      host: questBrowserMode ? "0.0.0.0" : "127.0.0.1",
      port: 5173,
      strictPort: false,
      https: questBrowserMode,
    },
    build: {
      // Babylon is large; keep it in its own chunks so game-code updates don't re-download the engine.
      chunkSizeWarningLimit: 3000,
      rollupOptions: {
        output: {
          manualChunks(id) {
            if (id.includes("@babylonjs/gui")) return "babylon-gui";
            if (id.includes("@babylonjs/loaders")) return "babylon-loaders";
          },
        },
      },
    },
    preview: {
      host: "127.0.0.1",
      port: 4173,
      strictPort: false,
    },
  };
});
