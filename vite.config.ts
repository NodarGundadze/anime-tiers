import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

export default defineConfig({
  // Keep production assets relative to the repository's GitHub Pages URL.
  base: './',
  plugins: [react(), tailwindcss()],
})
