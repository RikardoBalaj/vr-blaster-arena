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
    preview: {
      host: "127.0.0.1",
      port: 4173,
      strictPort: false,
    },
  };
});
