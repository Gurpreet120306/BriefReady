import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { defineConfig, loadEnv } from "vite";

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, import.meta.dirname, "BRIEFREADY_");

  return {
    plugins: [react(), tailwindcss()],
    server: {
      proxy: {
        ...(env.BRIEFREADY_API_PROXY_TARGET && env.BRIEFREADY_PROJECTS_PROXY_TARGET
          ? {
            "^/api/v1/(briefs|workspace|feedback)(?:[/?]|$)": {
              target: env.BRIEFREADY_PROJECTS_PROXY_TARGET,
              changeOrigin: true,
            },
          }
          : {}),
        "/api": {
          target: env.BRIEFREADY_API_PROXY_TARGET || "https://briefready-f0nw.onrender.com",
          changeOrigin: true,
        },
      },
    },
  };
});
