import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { VitePWA } from "vite-plugin-pwa";

const rawBase = (process.env.VITE_BASE_PATH || "/").trim();
const cleanBase = rawBase.replace(/^\/+|\/+$/g, "");
const base = cleanBase ? `/${cleanBase}/` : "/";

export default defineConfig({
  base,
  plugins: [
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
