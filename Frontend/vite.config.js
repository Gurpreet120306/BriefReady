import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { defineConfig, loadEnv } from "vite";

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, import.meta.dirname, "BRIEFREADY_");

  return {
    plugins: [react(), tailwindcss()],
    server: {
      proxy: {
        "/api": {
          target: env.BRIEFREADY_API_PROXY_TARGET || "https://briefready-f0nw.onrender.com",
          changeOrigin: true,
        },
      },
    },
  };
});
