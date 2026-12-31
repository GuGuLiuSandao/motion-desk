import { defineConfig } from "vite";

export default defineConfig({
  // A Rust build writes generated HTML into target. It must not trigger a
  // reload (and lose an in-progress review) in the dev workbench.
  server: {
    watch: {
      ignored: ["**/target/**", "**/test-results/**", "**/src-tauri/gen/**"],
    },
  },
  optimizeDeps: { entries: ["index.html"] },
  build: {
    rollupOptions: {
      output: {
        // Keep the stable scene/math and WebGL libraries independently
        // cacheable when only the review UI changes.
        manualChunks(id) {
          if (id.endsWith("/three/build/three.core.js")) return "scene";
          if (id.endsWith("/three/build/three.module.js")) return "webgl";
        },
      },
    },
  },
});
