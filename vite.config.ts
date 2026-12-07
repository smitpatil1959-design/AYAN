import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  cacheDir:
    process.env.AYAN_TEST_SERVER === "1"
      ? "node_modules/.vite-universalfit-tests"
      : undefined,
  build: {
    rollupOptions: {
      output: {
        manualChunks: (id) =>
          id.includes("/node_modules/@supabase/") ? "supabase" : undefined,
      },
    },
  },
  server: {
    host: "127.0.0.1",
    port: 5173,
    strictPort: true,
    proxy: {
      "/api": {
        target: "http://127.0.0.1:8788",
        configure(proxy) {
          proxy.on("error", (_error, _request, response) => {
            if (!("writeHead" in response) || response.headersSent || response.writableEnded) return;
            response.writeHead(503, {
              "Content-Type": "application/json",
              "Cache-Control": "no-store",
            });
            response.end(JSON.stringify({ error: {
              code: "API_UNAVAILABLE",
              message: "AYAN could not reach its API. Start both development servers with npm run dev, then try again.",
            } }));
          });
        },
      },
    },
  },
});
