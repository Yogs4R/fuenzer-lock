import { defineConfig } from "vite";

// The site lives at the root of its own domain. For the default GitHub Pages
// address, build with BASE_PATH=/fuenzer-lock/
export default defineConfig({
  base: process.env.BASE_PATH ?? "/",
  build: {
    target: "es2022",
    // GitHub Pages serves privacy.html at /privacy.
    rolldownOptions: { input: ["index.html", "privacy.html"] },
  },
});
