import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { viteSingleFile } from 'vite-plugin-singlefile'
export default defineConfig({
  plugins: [react(), viteSingleFile()],
  build: { target: 'es2022', outDir: 'dist-single', assetsInlineLimit: 100000000, chunkSizeWarningLimit: 8192, rollupOptions: { output: { inlineDynamicImports: true } } },
  worker: { format: 'es' },
})
