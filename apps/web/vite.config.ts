import { defineConfig } from "vite";

// In development the page comes from Vite (port 5173, with hot reload) and API calls are
// passed through to the Wubbo server (port 3000). The server's dev script always uses 3000,
// whatever PORT the shell has, so the two can't end up on the same port. In production the
// server serves both.
export default defineConfig({
  server: {
    proxy: {
      "/api": "http://127.0.0.1:3000",
    },
  },
});
