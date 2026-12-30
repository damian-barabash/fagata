import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { resolve } from "node:path";

export default defineConfig({
  plugins: [react()],
  build: {
    rollupOptions: {
      input: Object.fromEntries(
        [["main", "index.html"], ["admin", "admin-star/index.html"], ["privacy", "prywatnosc/index.html"]]
          .map(([name, file]) => [name, resolve(import.meta.dirname, file)]),
      ),
    },
  },
});
