import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { defineConfig, loadEnv } from "vite";
import { receiveFeedback } from "./feedbackInbox.js";

const localFeedback = {
  name: "briefready-feedback-inbox",
  configureServer(server) {
    server.middlewares.use("/api/feedback", (request, response, next) => {
      if (request.url !== "/") return next();
      return receiveFeedback(request, response);
    });
  },
};

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, import.meta.dirname, "BRIEFREADY_");

  return {
    plugins: [react(), tailwindcss(), localFeedback],
    server: {
      proxy: {
        ...(env.BRIEFREADY_API_PROXY_TARGET && env.BRIEFREADY_PROJECTS_PROXY_TARGET
          ? {
            "^/api/v1/(briefs|workspace)(?:[/?]|$)": {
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
