import { defineConfig } from "vite";
import tailwind from "@tailwindcss/vite";
export default defineConfig({
  plugins: [tailwind()],
  build: {
    target: "chrome116",
    rollupOptions: {
      input: {
        panel: "index.html",
        background: "src/background.ts",
        twitter: "src/content/twitter.ts",
        creator: "src/content/creator.ts",
      },
      output: { entryFileNames: "[name].js" },
    },
  },
});
