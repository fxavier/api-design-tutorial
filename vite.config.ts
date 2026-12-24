import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { viteSingleFile } from 'vite-plugin-singlefile'

// `--mode offline` inlines everything into one HTML file that opens by double click.
export default defineConfig(({ mode }) => ({
  base: './',
  plugins: [react(), tailwindcss(), ...(mode === 'offline' ? [viteSingleFile()] : [])],
  build: { outDir: mode === 'offline' ? 'offline' : 'dist', chunkSizeWarningLimit: 1500 },
}))
