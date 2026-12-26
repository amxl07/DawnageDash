import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import path from "path";
import { pagePolicyPlugin } from "./scripts/page-policy";

export default defineConfig({
  plugins: [react(), pagePolicyPlugin()],
  resolve: {
    alias: {
      "@": path.resolve(import.meta.dirname, "client", "src"),
      "@shared": path.resolve(import.meta.dirname, "shared"),
      "@assets": path.resolve(import.meta.dirname, "client", "src", "assets"),
    },
  },
  root: path.resolve(import.meta.dirname, "client"),
  envDir: path.resolve(import.meta.dirname),
  build: {
    outDir: path.resolve(import.meta.dirname, "dist"),
    emptyOutDir: true,
    rollupOptions: {
      output: {
        manualChunks: {
          // clsx: every page uses it, and it would otherwise end up with the charts and bring them into the first load.
          "react-vendor": ["react", "react-dom", "clsx"],
          "query": ["@tanstack/react-query"],
          "charts": ["recharts"],
          "ui": ["@radix-ui/react-dialog", "@radix-ui/react-popover", "@radix-ui/react-select", "@radix-ui/react-tabs", "@radix-ui/react-dropdown-menu"],
          "supabase": ["@supabase/supabase-js"],
        },
      },
    },
  },
  server: {
    fs: {
      strict: true,
      deny: ["**/.*"],
    },
  },
});
