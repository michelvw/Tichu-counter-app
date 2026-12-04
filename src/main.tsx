import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App";
import { isRunningInAndroidApk } from "./hooks/usePWAInstall";
import "./index.css";

if (typeof window !== "undefined" && "serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    if (isRunningInAndroidApk() || !import.meta.env.PROD) {
      const hadController = Boolean(navigator.serviceWorker.controller);
      void navigator.serviceWorker.getRegistrations().then(async (regs) => {
        if (regs.length === 0) return;
        await Promise.all(regs.map((reg) => reg.unregister()));
        if ("caches" in window) {
          const keys = await caches.keys();
          await Promise.all(keys.map((k) => caches.delete(k)));
        }
        if (hadController && !sessionStorage.getItem("tichu_sw_cleared")) {
          sessionStorage.setItem("tichu_sw_cleared", "1");
          window.location.reload();
        }
      });
      return;
    }

    if (import.meta.env.PROD) {
      const hadController = Boolean(navigator.serviceWorker.controller);
      let reloaded = false;
      if (hadController) {
        navigator.serviceWorker.addEventListener("controllerchange", () => {
          if (reloaded) return;
          reloaded = true;
          window.location.reload();
        });
      }
      void navigator.serviceWorker
        .register(`${import.meta.env.BASE_URL}sw.js`, {
          scope: import.meta.env.BASE_URL,
          updateViaCache: "none",
        })
        .then((reg) => reg.update())
        .catch(() => {
          // Ignore SW registration failures in restricted environments
        });
    }
  });
}

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
