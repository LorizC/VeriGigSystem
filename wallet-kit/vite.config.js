import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// Builds the Privy email wallet for VeriGig's server-rendered pages into ../public/privy/,
// served at /assets/privy/. The pages load privy/wallet.js as a module (dashboard.js).
export default defineConfig({
  base: "/assets/privy/",
  plugins: [react()],
  define: { global: "globalThis" },
  build: {
    outDir: "../public/privy",
    emptyOutDir: true,
    sourcemap: false,
    chunkSizeWarningLimit: 4000,
    rollupOptions: {
      input: "src/main.jsx",
      output: { entryFileNames: "wallet.js", chunkFileNames: "chunks/[name]-[hash].js", assetFileNames: "chunks/[name]-[hash][extname]" },
    },
  },
});
