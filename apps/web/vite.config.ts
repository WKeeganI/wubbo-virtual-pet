import { defineConfig } from "vite";

// In development the page comes from Vite (port 5173, with hot reload) and API calls are
// passed through to the Wubbo server (port 3000). In production the server serves both.
export default defineConfig({
  server: {
    proxy: {
      "/api": "http://127.0.0.1:3000",
    },
  },
});
