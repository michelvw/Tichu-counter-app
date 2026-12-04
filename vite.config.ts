import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { VitePWA } from "vite-plugin-pwa";

const rawBase = (process.env.VITE_BASE_PATH || "/").trim();
const cleanBase = rawBase.replace(/^\/+|\/+$/g, "");
const base = cleanBase ? `/${cleanBase}/` : "/";

const DEV_SW_CLEANUP_SCRIPT = `
self.addEventListener("install", () => {
  self.skipWaiting();
});
self.addEventListener("activate", (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.map((k) => caches.delete(k)));
    await self.registration.unregister();
    const clients = await self.clients.matchAll({ type: "window" });
    for (const client of clients) {
      client.navigate(client.url);
    }
  })());
});
`.trim();

function devSwCleanupPlugin(): Plugin {
  return {
    name: "dev-sw-cleanup",
    apply: "serve",
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const reqPath = (req.url || "").split("?")[0];
        if (reqPath === `${base}sw.js` || reqPath === "/sw.js") {
          res.statusCode = 200;
          res.setHeader("Content-Type", "application/javascript; charset=utf-8");
          res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate");
          res.end(DEV_SW_CLEANUP_SCRIPT);
          return;
        }
        next();
      });
    },
  };
}

export default defineConfig({
  base,
  plugins: [
    devSwCleanupPlugin(),
    react(),
    tailwindcss(),
    VitePWA({
      registerType: "autoUpdate",
      injectRegister: false,
      includeAssets: [
        "dragon-icon.svg",
        "apple-touch-icon.png",
        "pwa-192x192.png",
        "pwa-512x512.png",
      ],
      manifest: {
        id: base,
        name: "Tichu Counter",
        short_name: "Tichu",
        description:
          "Tabletop scorekeeper for Tichu with Quick Game, 4/5/6-player Sessions, cumulative charts, and player stats.",
        theme_color: "#104832",
        background_color: "#F2F0E8",
        display: "standalone",
        start_url: base,
        scope: base,
        icons: [
          {
            src: `${base}pwa-192x192.png`,
            sizes: "192x192",
            type: "image/png",
            purpose: "any",
          },
          {
            src: `${base}pwa-512x512.png`,
            sizes: "512x512",
            type: "image/png",
            purpose: "any",
          },
        ],
      },
      workbox: {
        globPatterns: ["**/*.{js,css,html,ico,png,svg,ttf,woff,woff2}"],
        globIgnores: ["assets/aistudio/**"],
        maximumFileSizeToCacheInBytes: 3 * 1024 * 1024,
        skipWaiting: true,
        clientsClaim: true,
        cleanupOutdatedCaches: true,
      },
      devOptions: {
        enabled: false,
      },
    }),
  ],
  server: {
    host: "0.0.0.0",
    port: 3000,
    hmr: false,
  },
});
