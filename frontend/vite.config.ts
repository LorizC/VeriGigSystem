import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwind from '@tailwindcss/vite'

export default defineConfig({
  base: '/assets/verigig/',
  plugins: [react(), tailwind()],
  build: {
    outDir: '../public/verigig',
    rollupOptions: { output: {
      entryFileNames: 'app.js',
      assetFileNames: asset => asset.names.some(name => name.endsWith('.css')) ? 'app.css' : 'assets/[name]-[hash][extname]',
    } },
  },
})
