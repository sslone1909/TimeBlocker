// Serves the app for recordings: pages from Vite, /api from `vercel dev` on :3000.
// (Local `vercel dev` currently fails module requests sent with Sec-Fetch-Dest: script.)
import { defineConfig, mergeConfig } from 'vite'
import base from '../../vite.config'

export default mergeConfig(base, defineConfig({
  server: { port: 5174, strictPort: true, proxy: { '/api': 'http://localhost:3000' } },
}))
