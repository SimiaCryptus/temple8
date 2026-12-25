import path from "node:path";
import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react";
import tailwind from "@tailwindcss/vite";
import { VitePWA } from "vite-plugin-pwa";
import { getAllDocAssets, getDocAsset } from "./scripts/docs-render.mjs";

function temple8DocsPlugin(): Plugin {
  return {
    name: "temple8-docs",
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const cleanUrl = (req.url ?? "").split("?")[0].replace(/^\/+/, "");
        const asset = getDocAsset(cleanUrl);
        if (asset) {
          res.statusCode = 200;
          res.setHeader("Content-Type", asset.contentType);
          res.end(asset.source);
          return;
        }
        next();
      });
    },
    generateBundle() {
      for (const asset of getAllDocAssets()) {
        this.emitFile({
          type: "asset",
          fileName: asset.fileName,
          source: asset.source,
        });
      }
    },
  };
}

export default defineConfig(({ mode }) => {
  const isServerMode =
    process.env.VITE_TEMPLE8_MODE === "server" || mode === "server";
  const base = process.env.VITE_BASE_PATH || "/";
  const outDir =
    process.env.VITE_OUT_DIR || (isServerMode ? "dist-server" : "dist");
  const apiOrigin = process.env.VITE_API_ORIGIN || "http://127.0.0.1:7890";

  return {
    base,
    define: {
      __APP_VERSION__: JSON.stringify("0.1.0"),
      ...(isServerMode
        ? { "import.meta.env.VITE_TEMPLE8_MODE": JSON.stringify("server") }
        : {}),
    },
    resolve: {
      alias: {
        ...(isServerMode
          ? {
              "virtual:pwa-register": path.resolve(
                import.meta.dirname,
                "src/pwa-noop.ts",
              ),
            }
          : {}),
      },
    },
    plugins: [
      react(),
      tailwind(),
      temple8DocsPlugin(),
      ...(!isServerMode
        ? [
            VitePWA({
              registerType: "autoUpdate",
              includeAssets: ["favicon.svg", "temple8.wasm", "vendor/markdown2.js"],
              manifest: {
                id: base,
                name: "Temple8 — Agentic Data Report Studio",
                short_name: "Temple8",
                description:
                  "Local-first data report studio: pluggable ingestion, schema inference, portable template IR (Jinja2/Handlebars/Liquid/Mustache), Transform DSL (t8x), optional AI co-author, and live Markdown2/HTML/data rendering.",
                start_url: base,
                scope: base,
                theme_color: "#0a0d14",
                background_color: "#0a0d14",
                display: "standalone",
                categories: ["developer tools", "productivity", "utilities"],
                icons: [
                  {
                    src: "favicon.svg",
                    sizes: "any",
                    type: "image/svg+xml",
                    purpose: "any",
                  },
                ],
              },
              workbox: {
                maximumFileSizeToCacheInBytes: 16 * 1024 * 1024,
                globPatterns: ["**/*.{js,css,html,svg,png,wasm,md}"],
                globIgnores: ["demos/**"],
                navigateFallbackDenylist: [/^\/demos\//, /^\/api\//, /\.md$/, /\.sh$/, /\.txt$/],
              },
            }),
          ]
        : []),
    ],
    optimizeDeps: {
      include: ["monaco-editor/esm/vs/editor/editor.worker"],
    },
    build: {
      outDir,
      chunkSizeWarningLimit: 4000,
    },
    server: {
      proxy: isServerMode
        ? {
            "/api": {
              target: apiOrigin,
              changeOrigin: true,
            },
          }
        : undefined,
    },
  };
});
