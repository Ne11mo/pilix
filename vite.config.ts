import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import autoprefixer from 'autoprefixer'
import tailwindcss from 'tailwindcss'
import { kompasImport } from './scripts/kompas'

export default defineConfig({
  base: './',
  plugins: [react(), kompasImport()],
  css: {
    postcss: {
      plugins: [tailwindcss({ content: ['./index.html', './src/**/*.{tsx,ts}'] }), autoprefixer()],
    },
  },
  worker: { format: 'iife' },
  build: { target: 'es2022' },
})
