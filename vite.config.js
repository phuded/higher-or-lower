import {defineConfig} from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import {readFileSync} from "node:fs";

// The version players see comes from package.json: only that string goes into the app
const {version} = JSON.parse(readFileSync(new URL("./package.json", import.meta.url), "utf8"));

export default defineConfig({
  plugins: [react(), tailwindcss()],
  define: {
    __APP_VERSION__: JSON.stringify(version)
  },
  publicDir: false,
  build: {
    outDir: "public/app",
    emptyOutDir: true,
    rollupOptions: {
      input: "client/src/main.jsx",
      output: {
        entryFileNames: "assets/app.js",
        chunkFileNames: "assets/[name].js",
        assetFileNames: "assets/[name][extname]"
      }
    }
  }
});
