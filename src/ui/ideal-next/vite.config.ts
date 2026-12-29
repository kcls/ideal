import { readFileSync } from "node:fs"
import path from "node:path"
import { defineConfig } from "vite"
import react from "@vitejs/plugin-react"
import tailwindcss from "@tailwindcss/vite"

const pkg = JSON.parse(readFileSync(new URL("./package.json", import.meta.url), "utf8")) as { version: string }

export default defineConfig(() => ({
  // The container image builds with a placeholder base and substitutes the
  // real one at startup (docker-entrypoint.d/40-base-path.sh), so one image
  // can serve at /ideal-next or at a host's root. The router reads it back as
  // import.meta.env.BASE_URL. The odo APIs stay at the host root either way.
  base: process.env.VITE_BASE_PATH || "/",
  // VITE_VERSION is the release tag (or branch) on image builds; see the Dockerfile.
  define: { __APP_VERSION__: JSON.stringify(process.env.VITE_VERSION || pkg.version) },
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: {
      "@": path.resolve(import.meta.dirname, "./src"),
    },
  },
  server: {
    // The dev cluster's gateway, where the odo APIs are routed.
    proxy: {
      "/api": {
        target: process.env.ODO_API_TARGET || "http://localhost:30080",
        changeOrigin: true,
        cookieDomainRewrite: "",
      },
    },
  },
}))
