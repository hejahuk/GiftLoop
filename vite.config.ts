import { checkPublicConfig } from './src/data/config.ts'
import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'
import tailwind from '@tailwindcss/vite'

export default defineConfig(({ mode }) => {
  checkPublicConfig(loadEnv(mode, process.cwd(), 'VITE_'))
  return {
    plugins: [react(), tailwind()],
    server: { host: process.env.TAURI_DEV_HOST || undefined, watch: { ignored: ['**/src-tauri/**'] } },
  }
})
