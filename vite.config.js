/* global process */
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import guideBundle from './vite-plugins/guideBundle.js'

// https://vite.dev/config/
export default defineConfig({
  // guideBundle: GET /guide-bundle.json (dev) / dist/guide-bundle.json (build), the user guide for
  // the assistant service
  plugins: [react(), tailwindcss(), guideBundle()],
  server: {
    // keys match in insertion order: /api/helper must stay before /api
    proxy: {
      '/api/helper': {
        // VITE_ASSISTANT_TARGET: the sandbox assistant (e.g. http://localhost:8092); default the main one
        target: process.env.VITE_ASSISTANT_TARGET || 'http://localhost:8082',
        changeOrigin: true,
        secure: false
      },
      '/api': {
        // VITE_API_TARGET: the sandbox backend (e.g. http://localhost:8090); default the main one
        target: process.env.VITE_API_TARGET || 'http://localhost:8080',
        changeOrigin: true,
        secure: false
      }
    }
  }
})
