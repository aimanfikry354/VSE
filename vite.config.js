import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// Where the Express API runs (server/index.js). Override with VITE_API_TARGET, e.g. for a second test copy.
const apiTarget = process.env.VITE_API_TARGET || 'http://localhost:4000'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  server: {
    // Forward API calls and uploaded images to the Express API
    proxy: {
      '/api': apiTarget,
      '/uploads': apiTarget,
    },
  },
})
